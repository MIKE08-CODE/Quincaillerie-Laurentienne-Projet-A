"""Réponse du tableau de bord administrateur (GET /api/v1/admin/dashboard)."""

import datetime as dt
import uuid

from pydantic import BaseModel, Field


class DailyStoreSales(BaseModel):
    date: dt.date = Field(description="Jour local (America/Toronto).")
    store_id: uuid.UUID
    sales_cents: int = Field(description="Ventes nettes hors taxes (sous-total − remise), en cents.")
    orders: int


class DashboardTotals(BaseModel):
    sales_cents: int
    orders: int
    average_basket_cents: int
    previous_sales_cents: int
    previous_orders: int
    previous_average_basket_cents: int


class TopProduct(BaseModel):
    product_id: uuid.UUID
    sku: str
    name_fr: str
    name_en: str
    units: int
    sales_cents: int


class AdminDashboardOut(BaseModel):
    days: int
    start: dt.date = Field(description="Premier jour de la période (inclus).")
    end: dt.date = Field(description="Dernier jour de la période (inclus) : aujourd'hui.")
    timezone: str
    store_ids: list[uuid.UUID]
    sales: list[DailyStoreSales] = Field(description="Une ligne par jour et par magasin (zéro compris).")
    totals: DashboardTotals
    status_counts: dict[str, int] = Field(
        description="Commandes créées pendant la période, par statut (tous les statuts)."
    )
    top_products: list[TopProduct]
