"""Schémas des opérations de stock L3 : ajustements, transferts et retours (A-INV-03, 06, 07)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models import AdjustmentReason, OperationStatus

MAX_ADJUSTMENT = 10_000
MAX_RETURN_LINES = 50


class _Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AdjustmentIn(_Input):
    store_id: uuid.UUID
    product_id: uuid.UUID
    quantity: int = Field(
        strict=True,
        ge=-MAX_ADJUSTMENT,
        le=MAX_ADJUSTMENT,
        description="Écart signé : négatif pour une perte ou un bris, positif pour une hausse.",
    )
    reason: AdjustmentReason
    note: str = Field(min_length=3, max_length=500, description="Justification obligatoire (A-INV-03).")

    @model_validator(mode="after")
    def _non_zero(self) -> "AdjustmentIn":
        if self.quantity == 0:
            raise ValueError("la quantité d'un ajustement ne peut pas être nulle")
        if not self.note.strip():
            raise ValueError("le motif est obligatoire")
        return self


class AdjustmentOut(BaseModel):
    id: uuid.UUID
    store_id: uuid.UUID
    product_id: uuid.UUID
    sku: str
    quantity: int
    reason: AdjustmentReason
    note: str
    status: OperationStatus
    requires_approval: bool = Field(description="Vrai si l'ajustement dépasse le seuil (20 unités ou 500 $).")
    requested_by: uuid.UUID
    decided_by: uuid.UUID | None
    decided_at: datetime | None
    created_at: datetime


class TransferIn(_Input):
    from_store_id: uuid.UUID = Field(description="Magasin qui expédie.")
    to_store_id: uuid.UUID = Field(description="Magasin qui demande (le vôtre).")
    product_id: uuid.UUID
    quantity: int = Field(strict=True, ge=1, le=MAX_ADJUSTMENT)
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _distinct(self) -> "TransferIn":
        if self.from_store_id == self.to_store_id:
            raise ValueError("les magasins d'origine et de destination doivent être différents")
        return self


class TransferOut(BaseModel):
    id: uuid.UUID
    from_store_id: uuid.UUID
    to_store_id: uuid.UUID
    product_id: uuid.UUID
    sku: str
    quantity: int
    note: str | None
    status: OperationStatus
    requested_by: uuid.UUID
    decided_by: uuid.UUID | None
    decided_at: datetime | None
    created_at: datetime


class ReturnLineIn(_Input):
    product_id: uuid.UUID
    quantity: int = Field(strict=True, ge=1, le=20)
    resellable: bool = Field(description="Remis en stock seulement si l'article est revendable.")


class ReturnIn(_Input):
    store_id: uuid.UUID
    order_number: str = Field(
        min_length=4, max_length=20, description="Numéro de la commande : la preuve d'achat (A-INV-06)."
    )
    lines: list[ReturnLineIn] = Field(min_length=1, max_length=MAX_RETURN_LINES)
    reason: str = Field(min_length=3, max_length=500)

    @model_validator(mode="after")
    def _one_line_per_product(self) -> "ReturnIn":
        ids = [line.product_id for line in self.lines]
        if len(ids) != len(set(ids)):
            raise ValueError("chaque produit ne peut apparaître qu'une fois dans un retour")
        return self


class ReturnLineOut(BaseModel):
    product_id: uuid.UUID
    name: str
    quantity: int
    resellable: bool
    refund_cents: int


class ReturnOut(BaseModel):
    id: uuid.UUID
    order_id: uuid.UUID
    order_number: str
    store_id: uuid.UUID
    reason: str
    refund_cents: int
    refunded: bool = Field(description="Vrai si un remboursement Stripe a été émis.")
    lines: list[ReturnLineOut]
    created_at: datetime
