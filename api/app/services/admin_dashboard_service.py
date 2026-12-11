"""Indicateurs du tableau de bord administrateur, calculés sur les VRAIES commandes.

Règles :
- une vente est une commande payée qui n'a été ni annulée ni remboursée : `paid`, `preparing`,
  `ready_for_pickup` ou `picked_up` (une commande `pending_payment` ou `expired` n'a rien rapporté);
- le montant d'une vente est son sous-total moins la remise, HORS TAXES (TPS et TVQ ne sont pas
  des revenus du magasin);
- les jours sont ceux du Québec (America/Toronto) : une commande de 23 h compte pour son jour local;
- la période se termine aujourd'hui (inclus); la période précédente a la même durée, juste avant.
"""

import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Order, OrderItem, OrderStatus, Product, Store

TIMEZONE = "America/Toronto"
_TZ = ZoneInfo(TIMEZONE)

SALE_STATUSES = (
    OrderStatus.PAID,
    OrderStatus.PREPARING,
    OrderStatus.READY_FOR_PICKUP,
    OrderStatus.PICKED_UP,
)
_NET = Order.subtotal_cents - Order.discount_cents


def _utc_midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, _TZ).astimezone(UTC)


def today_local() -> date:
    return datetime.now(_TZ).date()


def build(
    db: Session,
    *,
    days: int,
    store_ids: list[uuid.UUID] | None = None,
    top: int = 5,
    today: date | None = None,
) -> dict:
    today = today or today_local()
    start = today - timedelta(days=days - 1)
    previous_start = start - timedelta(days=days)
    end = today + timedelta(days=1)

    if not store_ids:
        store_ids = list(db.scalars(select(Store.id).order_by(Store.name)))
    scope = Order.store_id.in_(store_ids)
    current = (Order.created_at >= _utc_midnight(start), Order.created_at < _utc_midnight(end))

    # Ventes par jour local et par magasin, sur la période ET la période précédente.
    local_day = func.date(func.timezone(TIMEZONE, Order.created_at)).label("day")
    rows = db.execute(
        select(local_day, Order.store_id, func.sum(_NET), func.count())
        .where(
            scope,
            Order.status.in_(SALE_STATUSES),
            Order.created_at >= _utc_midnight(previous_start),
            Order.created_at < _utc_midnight(end),
        )
        .group_by(local_day, Order.store_id)
    ).all()

    by_day: dict[tuple[date, uuid.UUID], tuple[int, int]] = {}
    totals = {"sales": 0, "orders": 0, "previous_sales": 0, "previous_orders": 0}
    for day, store_id, cents, count in rows:
        cents, count = int(cents or 0), int(count)
        if day >= start:
            by_day[(day, store_id)] = (cents, count)
            totals["sales"] += cents
            totals["orders"] += count
        else:
            totals["previous_sales"] += cents
            totals["previous_orders"] += count

    sales = [
        {
            "date": start + timedelta(days=offset),
            "store_id": store_id,
            "sales_cents": by_day.get((start + timedelta(days=offset), store_id), (0, 0))[0],
            "orders": by_day.get((start + timedelta(days=offset), store_id), (0, 0))[1],
        }
        for offset in range(days)
        for store_id in store_ids
    ]

    # Commandes créées pendant la période, par statut (tous les statuts, y compris annulées).
    status_counts: dict[str, int] = defaultdict(int)
    for status, count in db.execute(
        select(Order.status, func.count()).where(scope, *current).group_by(Order.status)
    ):
        status_counts[OrderStatus(status).value] = int(count)

    # Meilleurs produits de la période, par montant vendu (prix figé au moment de la commande).
    line_total = func.sum(OrderItem.quantity * OrderItem.unit_price_cents)
    top_rows = db.execute(
        select(
            Product.id,
            Product.sku,
            Product.name_fr,
            Product.name_en,
            func.sum(OrderItem.quantity),
            line_total,
        )
        .join(OrderItem, OrderItem.product_id == Product.id)
        .join(Order, Order.id == OrderItem.order_id)
        .where(scope, *current, Order.status.in_(SALE_STATUSES))
        .group_by(Product.id)
        .order_by(line_total.desc(), Product.sku)
        .limit(top)
    ).all()

    def average(cents: int, orders: int) -> int:
        return round(cents / orders) if orders else 0

    return {
        "days": days,
        "start": start,
        "end": today,
        "timezone": TIMEZONE,
        "store_ids": store_ids,
        "sales": sales,
        "totals": {
            "sales_cents": totals["sales"],
            "orders": totals["orders"],
            "average_basket_cents": average(totals["sales"], totals["orders"]),
            "previous_sales_cents": totals["previous_sales"],
            "previous_orders": totals["previous_orders"],
            "previous_average_basket_cents": average(totals["previous_sales"], totals["previous_orders"]),
        },
        "status_counts": {status.value: status_counts.get(status.value, 0) for status in OrderStatus},
        "top_products": [
            {
                "product_id": product_id,
                "sku": sku,
                "name_fr": name_fr,
                "name_en": name_en,
                "units": int(units),
                "sales_cents": int(cents),
            }
            for product_id, sku, name_fr, name_en, units, cents in top_rows
        ],
    }
