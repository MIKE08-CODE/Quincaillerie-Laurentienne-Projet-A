"""A-ORD-07 — Machine à états des commandes.

CA : tests unitaires pour TOUTES les transitions valides et invalides; transitions invalides refusées;
chaque transition est horodatée avec son auteur. Règles liées : RA-A-05 (le client annule seulement à
`paid`, ensuite le gérant), A-PCK-03 (cueillette enregistrée avec le commis), A-PCK-04.
"""

import itertools
import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

from app.core.errors import Conflict, Forbidden, NotFound
from app.db.session import SessionLocal
from app.models import Order, OrderStatus, OrderStatusHistory, UserRole
from app.repositories import order_repository
from app.services import order_state
from app.services.order_state import SYSTEM, TRANSITIONS

S = OrderStatus
ALL_PAIRS = list(itertools.product(S, S))  # 8 × 8 = 64 paires
VALID_PAIRS = sorted(TRANSITIONS, key=lambda pair: (pair[0].value, pair[1].value))
INVALID_PAIRS = [pair for pair in ALL_PAIRS if pair not in TRANSITIONS]

# Ce que chaque type d'acteur « est » pour la table des transitions.
ACTOR_KINDS = {
    "system": {"system"},
    "owner": {"owner"},
    "clerk": {"staff"},
    "manager": {"staff", "manager"},
    "admin": {"staff", "manager"},
}


@pytest.fixture
def people(make_user):
    """Un client propriétaire, un autre client et un membre de chaque rôle du personnel."""
    return {
        "owner": make_user(UserRole.CLIENT),
        "other_client": make_user(UserRole.CLIENT),
        "clerk": make_user(UserRole.CLERK),
        "manager": make_user(UserRole.MANAGER),
        "admin": make_user(UserRole.ADMIN),
    }


@pytest.fixture
def make_order(db, make_store, people):
    store = make_store()

    def _make(status: OrderStatus = S.PENDING_PAYMENT) -> Order:
        order = Order(
            number=f"QL-{uuid.uuid4().hex[:8].upper()}",
            user_id=people["owner"].id,
            store_id=store.id,
            status=status,
            subtotal_cents=1000,
            gst_cents=50,
            qst_cents=100,
            total_cents=1150,  # contrainte SQL : sous-total − remise + TPS + TVQ
        )
        db.add(order)
        db.commit()
        return order

    return _make


def actor_for(kind: str, people):
    return SYSTEM if kind == "system" else people[kind]


def allowed_actor(pair, people):
    """Un acteur qui a le droit de faire cette transition."""
    who = TRANSITIONS[pair]
    for kind in ("system", "owner", "clerk", "manager"):
        if ACTOR_KINDS[kind] & who:
            return actor_for(kind, people)
    raise AssertionError(pair)


def history(db, order) -> list[OrderStatusHistory]:
    """Chronologie lue par le dépôt, comme le fera le suivi des commandes (#74)."""
    db.expire_all()
    return order_repository.list_history(db, order.id)


# ---------------------------------------------------------------------------
# La table elle-même
# ---------------------------------------------------------------------------
def test_table_has_10_valid_transitions_out_of_64():
    assert len(ALL_PAIRS) == 64
    assert len(VALID_PAIRS) == 10
    assert len(INVALID_PAIRS) == 54


def test_final_statuses():
    assert order_state.FINAL_STATUSES == {S.PICKED_UP, S.REFUNDED, S.EXPIRED}


def test_main_path_is_allowed():
    path = [S.PENDING_PAYMENT, S.PAID, S.PREPARING, S.READY_FOR_PICKUP, S.PICKED_UP]
    assert all(order_state.can_transition(a, b) for a, b in itertools.pairwise(path))


# ---------------------------------------------------------------------------
# Toutes les paires (CA d'A-ORD-07)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("pair", VALID_PAIRS, ids=lambda p: f"{p[0]}->{p[1]}")
def test_every_valid_transition_succeeds_and_is_recorded(db, make_order, people, pair):
    from_status, to_status = pair
    order = make_order(from_status)
    actor = allowed_actor(pair, people)

    order_state.transition(db, order.id, to_status, actor)
    db.commit()

    db.refresh(order)
    assert order.status == to_status
    [entry] = history(db, order)
    assert (entry.from_status, entry.to_status) == (from_status, to_status)
    assert entry.actor_id == (None if actor is SYSTEM else actor.id)
    assert entry.created_at is not None


@pytest.mark.parametrize("pair", INVALID_PAIRS, ids=lambda p: f"{p[0]}->{p[1]}")
def test_every_invalid_transition_is_refused_without_change(db, make_order, people, pair):
    from_status, to_status = pair
    order = make_order(from_status)

    with pytest.raises(Conflict) as error:
        order_state.transition(db, order.id, to_status, people["admin"])
    assert error.value.code == "invalid_order_transition"
    assert error.value.status_code == 409

    db.rollback()
    db.refresh(order)
    assert order.status == from_status
    assert history(db, order) == []


# ---------------------------------------------------------------------------
# Qui peut faire quoi (RA-A-05, choix E5)
# ---------------------------------------------------------------------------
ACTOR_CASES = [(pair, kind) for pair in VALID_PAIRS for kind in (*ACTOR_KINDS, "other_client")]


@pytest.mark.parametrize(
    "pair,kind", ACTOR_CASES, ids=lambda v: f"{v[0]}->{v[1]}" if isinstance(v, tuple) else v
)
def test_actor_rules(db, make_order, people, pair, kind):
    from_status, to_status = pair
    order = make_order(from_status)
    actor = actor_for(kind, people)

    if kind == "other_client":
        expected = NotFound  # la commande d'un autre client n'existe pas pour lui (IDOR, A-D4)
    elif ACTOR_KINDS[kind] & TRANSITIONS[pair]:
        expected = None
    else:
        expected = Forbidden

    if expected is None:
        assert order_state.transition(db, order.id, to_status, actor).status == to_status
    else:
        with pytest.raises(expected):
            order_state.transition(db, order.id, to_status, actor)
    db.rollback()


def test_client_can_cancel_only_before_preparation(db, make_order, people):
    """RA-A-05 : à `paid` le client annule; à `preparing`, seul le gérant peut annuler."""
    paid = make_order(S.PAID)
    order_state.transition(db, paid.id, S.CANCELLED, people["owner"])

    preparing = make_order(S.PREPARING)
    with pytest.raises(Forbidden) as error:
        order_state.transition(db, preparing.id, S.CANCELLED, people["owner"])
    assert error.value.code == "transition_not_allowed"
    order_state.transition(db, preparing.id, S.CANCELLED, people["manager"])


def test_only_the_system_confirms_a_payment(db, make_order, people):
    """Défi A-D3 : seul le webhook vérifié (système) passe une commande à `paid`, jamais un utilisateur."""
    order = make_order(S.PENDING_PAYMENT)
    for kind in ("owner", "clerk", "manager", "admin"):
        with pytest.raises(Forbidden):
            order_state.transition(db, order.id, S.PAID, people[kind])
    order_state.transition(db, order.id, S.PAID, SYSTEM)


def test_unknown_order_is_404(db):
    with pytest.raises(NotFound) as error:
        order_state.transition(db, uuid.uuid4(), S.PAID, SYSTEM)
    assert error.value.code == "order_not_found"


# ---------------------------------------------------------------------------
# Historique, transaction et concurrence
# ---------------------------------------------------------------------------
def test_full_path_builds_an_ordered_timeline_with_authors(db, make_order, people):
    """Chronologie affichée par le suivi mobile (A.8.2) : 4 transitions, dans l'ordre, avec l'auteur."""
    order = make_order(S.PENDING_PAYMENT)
    steps = [
        (S.PAID, SYSTEM),
        (S.PREPARING, people["clerk"]),
        (S.READY_FOR_PICKUP, people["clerk"]),
        (S.PICKED_UP, people["manager"]),
    ]
    for to_status, actor in steps:  # dans UNE transaction : l'heure doit quand même croître
        order_state.transition(db, order.id, to_status, actor)
    db.commit()

    timeline = history(db, order)
    assert [(e.from_status, e.to_status) for e in timeline] == [
        (S.PENDING_PAYMENT, S.PAID),
        (S.PAID, S.PREPARING),
        (S.PREPARING, S.READY_FOR_PICKUP),
        (S.READY_FOR_PICKUP, S.PICKED_UP),
    ]
    assert [e.actor_id for e in timeline] == [
        None,
        people["clerk"].id,
        people["clerk"].id,
        people["manager"].id,
    ]
    assert all(a.created_at < b.created_at for a, b in itertools.pairwise(timeline))


def test_transition_does_not_commit(db, make_order):
    """Sans le commit de l'appelant, rien n'est enregistré (tout ou rien avec webhook et stock)."""
    order = make_order(S.PENDING_PAYMENT)
    order_state.transition(db, order.id, S.PAID, SYSTEM)
    db.rollback()

    db.refresh(order)
    assert order.status == S.PENDING_PAYMENT
    assert history(db, order) == []


def test_concurrent_transitions_only_one_succeeds(db, make_order, people):
    """Deux commis préparent la même commande en même temps : une seule transition réussit."""
    order = make_order(S.PAID)
    clerk_id = people["clerk"].id
    start = Barrier(2)

    def prepare(_):
        with SessionLocal() as session:
            from app.models import User

            clerk = session.get(User, clerk_id)
            start.wait()
            try:
                order_state.transition(session, order.id, S.PREPARING, clerk)
                session.commit()
                return "ok"
            except Conflict:
                session.rollback()
                return "conflict"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = sorted(pool.map(prepare, range(2)))

    assert results == ["conflict", "ok"]
    assert len(history(db, order)) == 1
