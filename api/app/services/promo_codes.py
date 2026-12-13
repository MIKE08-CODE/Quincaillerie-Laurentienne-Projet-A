"""Codes promotionnels (A-ORD-10).

- La remise du code s'applique à la commande APRÈS les promotions automatiques (pourcentage du montant
  restant, ou montant fixe plafonné), jamais au-delà du sous-total.
- L'usage est réservé au paiement par un `UPDATE … WHERE used_count < max_uses` atomique : même avec des
  paiements simultanés, un code limité à 100 usages ne peut pas servir une 101e fois (la contrainte
  CHECK de la table le garantit aussi).
- Une commande qui expire ou est abandonnée avant paiement rend son usage (`release_for_order`).
"""

import re
import uuid
from datetime import datetime

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.core.errors import ValidationFailed
from app.models import PromoCode, PromoCodeRedemption

CODE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{2,29}$")


def normalize(code: str) -> str:
    value = code.strip().upper()
    if not CODE.fullmatch(value):
        raise ValidationFailed("promo_code_invalid", "Code promotionnel invalide.")
    return value


def _amount(promo: PromoCode, base_cents: int) -> int:
    if promo.percent_bps is not None:
        return min(base_cents, (base_cents * promo.percent_bps + 5_000) // 10_000)
    return min(base_cents, promo.discount_cents or 0)


def reserve(db: Session, raw_code: str, base_cents: int, *, now: datetime) -> tuple[PromoCode, int]:
    """Réserve un usage du code et renvoie (code, remise). Ne valide pas la transaction."""
    code = normalize(raw_code)
    promo = db.scalar(select(PromoCode).where(PromoCode.code == code))
    if promo is None or not promo.is_active or not (promo.starts_at <= now < promo.ends_at):
        raise ValidationFailed("promo_code_invalid", "Ce code promotionnel n'est pas valide.")
    reserved = db.execute(
        update(PromoCode)
        .where(
            PromoCode.id == promo.id,
            (PromoCode.max_uses.is_(None)) | (PromoCode.used_count < PromoCode.max_uses),
        )
        .values(used_count=PromoCode.used_count + 1)
        .returning(PromoCode.id)
    ).first()
    if reserved is None:
        raise ValidationFailed(
            "promo_code_exhausted", "Ce code promotionnel a atteint sa limite d'utilisation."
        )
    return promo, _amount(promo, base_cents)


def record(db: Session, order_id: uuid.UUID, promo: PromoCode, discount_cents: int) -> None:
    db.add(PromoCodeRedemption(order_id=order_id, promo_code_id=promo.id, discount_cents=discount_cents))


def release_for_order(db: Session, order_id: uuid.UUID) -> None:
    """Rend l'usage d'une commande non payée (expirée ou remplacée). Sans usage : ne fait rien."""
    redemption = db.execute(
        delete(PromoCodeRedemption)
        .where(PromoCodeRedemption.order_id == order_id)
        .returning(PromoCodeRedemption.promo_code_id)
    ).first()
    if redemption is not None:
        db.execute(
            update(PromoCode)
            .where(PromoCode.id == redemption.promo_code_id, PromoCode.used_count > 0)
            .values(used_count=PromoCode.used_count - 1)
        )
