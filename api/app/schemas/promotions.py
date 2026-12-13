"""Schémas des promotions automatiques et des codes promotionnels (A-ORD-10)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class _Discount(BaseModel):
    model_config = ConfigDict(extra="forbid")

    percent_bps: int | None = Field(default=None, strict=True, ge=1, le=10_000, description="1 = 0,01 %.")
    discount_cents: int | None = Field(default=None, strict=True, ge=1, le=10_000_000)
    starts_at: datetime
    ends_at: datetime

    @model_validator(mode="after")
    def _check(self):
        if (self.percent_bps is None) == (self.discount_cents is None):
            raise ValueError("indiquer soit un pourcentage (percent_bps), soit un montant (discount_cents)")
        if self.ends_at <= self.starts_at:
            raise ValueError("la fin doit suivre le début")
        if self.starts_at.tzinfo is None or self.ends_at.tzinfo is None:
            raise ValueError("les dates doivent préciser le fuseau horaire")
        return self


class PromotionIn(_Discount):
    product_id: uuid.UUID | None = None
    category_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _target(self):
        if (self.product_id is None) == (self.category_id is None):
            raise ValueError("cibler soit un produit, soit une catégorie")
        return self


class PromotionOut(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID | None
    category_id: uuid.UUID | None
    percent_bps: int | None
    discount_cents: int | None
    starts_at: datetime
    ends_at: datetime


class PromoCodeIn(_Discount):
    code: str = Field(min_length=3, max_length=30, pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{2,29}$")
    max_uses: int | None = Field(default=None, strict=True, ge=1, le=1_000_000)


class PromoCodeOut(BaseModel):
    id: uuid.UUID
    code: str
    percent_bps: int | None
    discount_cents: int | None
    starts_at: datetime
    ends_at: datetime
    max_uses: int | None
    used_count: int
    is_active: bool
