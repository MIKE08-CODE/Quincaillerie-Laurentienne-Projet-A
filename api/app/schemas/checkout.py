"""Réponse de POST /checkout (contrat d'API §15.2; #73)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class CheckoutOut(BaseModel):
    order_id: uuid.UUID
    number: str
    store_id: uuid.UUID
    store_name: str
    subtotal_cents: int
    discount_cents: int
    gst_cents: int = Field(description="TPS 5 %, arrondie au cent (RA-A-03).")
    qst_cents: int = Field(description="TVQ 9,975 %, arrondie au cent (RA-A-03).")
    total_cents: int
    client_secret: str = Field(
        description="Secret du PaymentIntent, à passer à Stripe.js ou à la PaymentSheet."
    )
    publishable_key: str = Field(description="Clé publique Stripe de TEST (pk_test_…).")
    expires_at: datetime = Field(description="Fin de la réservation du stock (15 minutes).")
