"""Schémas du stock du personnel (A-INV-01, A-INV-02 ; contrat d'API §15.4).

- Les quantités en stock ne sont visibles QUE par le personnel autorisé du magasin (A-CAT-02 côté public).
- Les entrées refusent les champs inconnus (`extra="forbid"`) et n'acceptent que des entiers stricts.
"""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models import StockMovementType

MAX_RECEIPT_LINES = 100
MAX_RECEIPT_QUANTITY = 10_000

StockStatus = Literal["in_stock", "low_stock", "out_of_stock"]


class _Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------------------------------------------------------------------------
# Entrées
# ---------------------------------------------------------------------------
class InventoryReceiveLineIn(_Input):
    product_id: uuid.UUID
    quantity: int = Field(
        strict=True, ge=1, le=MAX_RECEIPT_QUANTITY, description="Quantité reçue (1 à 10 000)."
    )


class InventoryReceiveIn(_Input):
    """Corps de `POST /staff/inventory/receive` : un bordereau de livraison (A-INV-02)."""

    store_id: uuid.UUID = Field(description="Magasin qui reçoit la marchandise.")
    lines: list[InventoryReceiveLineIn] = Field(
        min_length=1, max_length=MAX_RECEIPT_LINES, description="De 1 à 100 lignes, un produit par ligne."
    )
    reference: str | None = Field(
        default=None,
        min_length=1,
        max_length=60,
        pattern=r"^[A-Za-z0-9][A-Za-z0-9 ._/-]*$",
        description="Numéro du bordereau (facultatif), reçu une seule fois par magasin.",
        examples=["BL-2026-0412"],
    )

    @model_validator(mode="after")
    def _one_line_per_product(self) -> "InventoryReceiveIn":
        ids = [line.product_id for line in self.lines]
        if len(ids) != len(set(ids)):
            raise ValueError("chaque produit ne peut apparaître qu'une fois dans une réception")
        return self


# ---------------------------------------------------------------------------
# Sorties
# ---------------------------------------------------------------------------
class InventoryItemOut(BaseModel):
    product_id: uuid.UUID
    store_id: uuid.UUID
    sku: str
    name_fr: str
    name_en: str
    on_hand: int = Field(description="Quantité physiquement en magasin.")
    reserved: int = Field(description="Quantité réservée par des commandes non encore cueillies.")
    available: int = Field(description="`on_hand − reserved` (RA-A-02).")
    reorder_threshold: int
    status: StockStatus
    updated_at: datetime


class StockMovementOut(BaseModel):
    """Une ligne du grand livre des stocks (piste d'audit, A-INV-01)."""

    id: uuid.UUID
    store_id: uuid.UUID
    product_id: uuid.UUID
    sku: str
    type: StockMovementType
    quantity_delta: int = Field(description="Variation signée : positive = entrée, négative = sortie.")
    reason: str | None
    actor_id: uuid.UUID | None = Field(
        description="Membre du personnel qui a fait le mouvement (`null` : système)."
    )
    order_id: uuid.UUID | None
    created_at: datetime


class StockMovementBatchOut(BaseModel):
    movements: list[StockMovementOut] = Field(description="Mouvements `receipt` créés, un par ligne reçue.")


class DiscrepancyOut(BaseModel):
    product_id: uuid.UUID
    on_hand: int
    ledger_total: int = Field(description="Somme des mouvements physiques du grand livre.")


class ReconciliationOut(BaseModel):
    """Requête de vérification d'A-INV-01 : le stock courant égale-t-il la somme des mouvements ?"""

    store_id: uuid.UUID
    consistent: bool = Field(description="`true` si aucune ligne ne s'écarte du grand livre.")
    discrepancies: list[DiscrepancyOut]
