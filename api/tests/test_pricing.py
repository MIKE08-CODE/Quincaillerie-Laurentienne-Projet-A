"""A-ORD-03, RA-A-03, RA-A-04 et défis A-D2 (prix calculés par le serveur) et A-D6 (arrondi) — #73."""

import uuid

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import Order, UserRole
from app.services.pricing import compute_totals


def test_taxes_are_computed_on_the_subtotal_after_discount():
    totals = compute_totals([(12999, 2), (450, 3)], discount_cents=1000)
    assert totals.subtotal_cents == 27348
    taxable = 27348 - 1000
    assert totals.gst_cents == round(taxable * 0.05)  # 1317,40 → 1317
    assert totals.qst_cents == 2628  # 26 348 × 9,975 % = 2628,213 → 2628
    assert totals.total_cents == taxable + totals.gst_cents + totals.qst_cents


@pytest.mark.parametrize(
    ("base", "gst", "qst"),
    [
        (10, 1, 1),  # 0,50 → 1 ; 0,9975 → 1 : la demie s'arrondit vers le haut
        (30, 2, 3),  # 1,50 → 2 ; 2,9925 → 3
        (100, 5, 10),  # 9,975 → 10
        (1, 0, 0),  # 0,05 et 0,09975 → 0
        (0, 0, 0),
    ],
)
def test_rounding_to_the_cent_half_up(base, gst, qst):
    totals = compute_totals([(base, 1)])
    assert (totals.gst_cents, totals.qst_cents) == (gst, qst)
    assert totals.total_cents == base + gst + qst


def test_quebec_example_100_dollars():
    totals = compute_totals([(10000, 1)])
    assert (totals.gst_cents, totals.qst_cents, totals.total_cents) == (500, 998, 11498)


@pytest.mark.parametrize(
    ("lines", "discount"),
    [
        ([], 0),
        ([(100, 0)], 0),
        ([(100, 21)], 0),
        ([(-1, 1)], 0),
        ([(1.5, 1)], 0),
        ([(100, True)], 0),
        ([(100, 1)], 101),
    ],
)
def test_invalid_inputs_are_rejected(lines, discount):
    with pytest.raises(ValueError):
        compute_totals(lines, discount_cents=discount)


def test_a_d2_client_price_has_no_input_in_the_calculation():
    """A-D2 : la fonction ne reçoit que les prix lus en base; un prix « falsifié » ne peut pas y entrer.
    La preuve de bout en bout (requête forgée sur /checkout) viendra avec la route de paiement (#73)."""
    import inspect

    from app.services import pricing

    assert list(inspect.signature(pricing.compute_totals).parameters) == ["lines", "discount_cents"]


def test_totals_satisfy_the_order_table_constraint(db, make_user, make_store):
    """Les montants calculés respectent `total_consistent` de la table orders (aucun écart d'arrondi)."""
    owner, store = make_user(UserRole.CLIENT), make_store()
    for lines, discount in [([(12999, 3)], 0), ([(333, 7), (1, 1)], 250), ([(19999, 20)], 5000)]:
        totals = compute_totals(lines, discount_cents=discount)
        db.add(
            Order(
                number=f"QL-{uuid.uuid4().hex[:10].upper()}",
                user_id=owner.id,
                store_id=store.id,
                subtotal_cents=totals.subtotal_cents,
                discount_cents=totals.discount_cents,
                gst_cents=totals.gst_cents,
                qst_cents=totals.qst_cents,
                total_cents=totals.total_cents,
            )
        )
        db.commit()
    db.add(
        Order(
            number="QL-INCOHERENT",
            user_id=owner.id,
            store_id=store.id,
            subtotal_cents=1000,
            gst_cents=50,
            qst_cents=100,
            total_cents=1,
        )
    )
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()
