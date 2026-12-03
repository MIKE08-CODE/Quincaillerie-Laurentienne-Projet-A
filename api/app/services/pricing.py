"""Calcul des montants d'une commande côté serveur (A-ORD-03, RA-A-03, RA-A-04, défis A-D2 et A-D6).

Règles :
- montants en CENTS entiers, jamais en virgule flottante (RA-A-04); calculs intermédiaires en `Decimal`;
- les prix unitaires viennent TOUJOURS de la base : cette fonction ne reçoit jamais un prix du client (A-D2);
- base taxable = sous-total − rabais;
- TPS 5 % et TVQ 9,975 % calculées CHACUNE sur la base taxable (la TVQ ne s'applique pas sur la TPS
  depuis 2013), puis arrondies au cent le plus proche, la demie arrondie vers le haut (ROUND_HALF_UP);
- total = sous-total − rabais + TPS + TVQ, identique à la contrainte SQL `total_consistent` de `orders`.
Les taux sont figés dans la commande au moment du paiement (RA-A-09).
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from app.models.order import MAX_ITEM_QUANTITY

GST_RATE = Decimal("0.05")
QST_RATE = Decimal("0.09975")


@dataclass(frozen=True)
class Totals:
    subtotal_cents: int
    discount_cents: int
    gst_cents: int
    qst_cents: int
    total_cents: int


def _tax(base_cents: int, rate: Decimal) -> int:
    return int((Decimal(base_cents) * rate).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def compute_totals(lines: list[tuple[int, int]], discount_cents: int = 0) -> Totals:
    """`lines` : (prix unitaire en cents lu en base, quantité). Lève ValueError sur une donnée invalide."""
    if not lines:
        raise ValueError("Une commande contient au moins un article.")
    subtotal = 0
    for unit_price_cents, quantity in lines:
        if (
            not isinstance(unit_price_cents, int)
            or isinstance(unit_price_cents, bool)
            or unit_price_cents < 0
        ):
            raise ValueError("Le prix unitaire doit être un entier de cents positif ou nul.")
        if (
            not isinstance(quantity, int)
            or isinstance(quantity, bool)
            or not 1 <= quantity <= MAX_ITEM_QUANTITY
        ):
            raise ValueError("La quantité doit être un entier de 1 à 20 (RA-A-07).")
        subtotal += unit_price_cents * quantity
    if not isinstance(discount_cents, int) or not 0 <= discount_cents <= subtotal:
        raise ValueError("Le rabais doit être compris entre 0 et le sous-total.")
    taxable = subtotal - discount_cents
    gst, qst = _tax(taxable, GST_RATE), _tax(taxable, QST_RATE)
    return Totals(subtotal, discount_cents, gst, qst, taxable + gst + qst)
