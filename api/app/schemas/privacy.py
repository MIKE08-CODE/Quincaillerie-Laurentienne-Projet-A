"""Schémas de la vie privée du client (A-PRV-02, A-PRV-03, Loi 25)."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ExportedProfile(BaseModel):
    id: str
    email: str
    first_name: str
    last_name: str
    language: str
    role: str
    created_at: str | None
    email_verified_at: str | None
    last_login_at: str | None
    mfa_enabled: bool


class ExportedConsent(BaseModel):
    type: str = Field(description="`privacy` ou `marketing`.")
    version: str
    granted_at: str | None
    revoked_at: str | None


class ExportedCartItem(BaseModel):
    sku: str
    name: str
    quantity: int


class ExportedCart(BaseModel):
    store_id: str | None
    items: list[ExportedCartItem]


class ExportedOrderItem(BaseModel):
    name: str
    quantity: int
    unit_price_cents: int


class ExportedStatus(BaseModel):
    status: str
    at: str | None


class ExportedOrder(BaseModel):
    number: str
    status: str
    store: str | None
    created_at: str | None
    subtotal_cents: int
    discount_cents: int
    gst_cents: int
    qst_cents: int
    total_cents: int
    items: list[ExportedOrderItem]
    history: list[ExportedStatus]


class PersonalDataExport(BaseModel):
    """Renseignements personnels conservés (A-PRV-02). Aucun secret : ni empreinte ni jeton."""

    exported_at: str
    profile: ExportedProfile
    consents: list[ExportedConsent]
    cart: ExportedCart | None
    orders: list[ExportedOrder]


class DeleteAccountRequest(BaseModel):
    """Confirmation de la suppression : mot de passe actuel et case de confirmation explicite."""

    model_config = ConfigDict(extra="forbid")

    password: str = Field(min_length=1, max_length=128, description="Mot de passe actuel.")
    confirm: Literal[True] = Field(description="Doit valoir `true` : la suppression est définitive.")
