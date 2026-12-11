"""Schémas des commandes, du code QR et de la cueillette (contrat d'API §15.3; #74)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models import OrderStatus


class OrderItemOut(BaseModel):
    product_id: uuid.UUID
    name: str = Field(description="Nom au moment de l'achat (instantané).")
    quantity: int
    unit_price_cents: int = Field(description="Prix figé au paiement (RA-A-09).")
    line_total_cents: int


class OrderSummaryOut(BaseModel):
    id: uuid.UUID
    number: str
    status: OrderStatus
    store_id: uuid.UUID
    store_name: str
    total_cents: int
    created_at: datetime


class OrderStatusEventOut(BaseModel):
    status: OrderStatus
    at: datetime


class OrderDetailOut(OrderSummaryOut):
    subtotal_cents: int
    discount_cents: int
    gst_cents: int
    qst_cents: int
    items: list[OrderItemOut]
    history: list[OrderStatusEventOut] = Field(
        description="Chronologie des statuts (sans l'identité du personnel)."
    )


class PickupQrOut(BaseModel):
    order_id: uuid.UUID
    token: str = Field(description="Jeton signé, identique à chaque appel; ne pas journaliser.")
    qr_payload: str = Field(description="Contenu à encoder dans le code QR (le jeton).")
    expires_at: datetime


class StaffOrderOut(BaseModel):
    id: uuid.UUID
    number: str
    status: OrderStatus
    store_id: uuid.UUID
    customer: str = Field(description="Prénom et initiale du nom (minimisation).")
    created_at: datetime
    items: list[OrderItemOut]


class StaleOrderOut(BaseModel):
    """Commande prête et non récupérée depuis plus de 7 jours (A-PCK-04)."""

    id: uuid.UUID
    number: str
    customer: str = Field(description="Prénom et initiale du nom (minimisation).")
    total_cents: int
    ready_at: datetime
    days_waiting: int
    items: list[OrderItemOut]


class PickupValidationIn(BaseModel):
    """Soit le jeton du code QR, soit le numéro de commande ET le nom de famille (A-PCK-02)."""

    model_config = ConfigDict(extra="forbid")

    store_id: uuid.UUID = Field(description="Magasin du comptoir de cueillette.")
    token: str | None = Field(default=None, min_length=10, max_length=512)
    order_number: str | None = Field(default=None, min_length=3, max_length=20)
    last_name: str | None = Field(default=None, min_length=1, max_length=100)

    @model_validator(mode="after")
    def _one_method(self) -> "PickupValidationIn":
        if self.token and (self.order_number or self.last_name):
            raise ValueError("fournir le code QR OU le numéro et le nom, pas les deux")
        if not self.token and not (self.order_number and self.last_name):
            raise ValueError("fournir le code QR, ou le numéro de commande et le nom de famille")
        return self


class PickupValidationOut(BaseModel):
    order_id: uuid.UUID
    number: str
    status: OrderStatus
    picked_up_at: datetime
    staff_user_id: uuid.UUID
    items: list[OrderItemOut]
