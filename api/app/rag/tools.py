"""Outil de l'agent (RAG v2, §7) : `get_availability(sku, store)`.

Appel de fonction DÉTERMINISTE, sans modèle de langage : quand une question demande la disponibilité d'un
produit identifié par son SKU, l'agent lit le statut calculé à partir du stock réel (A-CAT-02) au lieu de
rediriger. Il ne donne jamais de prix ni de quantité exacte (garde-fou A.10) : seulement « en stock »,
« stock faible » ou « rupture », par magasin.
"""

import re
import unicodedata
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Product
from app.services import catalog_service

_SKU = re.compile(r"\b[A-Z]{2,8}-[A-Z0-9]{2,10}(?:-[A-Z0-9]{1,6})?\b")
_STATUS = {
    "fr": {"in_stock": "en stock", "low_stock": "stock faible", "out_of_stock": "en rupture"},
    "en": {"in_stock": "in stock", "low_stock": "low stock", "out_of_stock": "out of stock"},
}


@dataclass(frozen=True)
class ToolResult:
    answer: str
    source: dict


def _plain(text: str) -> str:
    return unicodedata.normalize("NFKD", text.lower()).encode("ascii", "ignore").decode()


def _short(name: str) -> str:
    """« Quincaillerie Laurentienne — Saint-Jérôme » → « Saint-Jérôme »."""
    return re.split(r"\s+[—–-]\s+", name)[-1].strip()


def get_availability(db: Session, sku: str, store: str | None, language: str) -> ToolResult | None:
    """Statut du produit `sku` dans `store` (ou dans chaque magasin). None si le SKU est inconnu."""
    product = db.scalar(
        select(Product).where(func.upper(Product.sku) == sku.upper(), Product.is_active.is_(True))
    )
    if product is None:
        return None
    rows = catalog_service.availability(db, product.id)
    if store:
        wanted = _plain(store)
        rows = [r for r in rows if _plain(_short(r["store_name"])) == wanted] or rows
    labels = _STATUS[language]
    name = product.name_en if language == "en" and product.name_en else product.name_fr
    lines = [f"- {_short(r['store_name'])} : {labels[r['status']]}" for r in rows]
    intro = (
        f"Disponibilité actuelle de « {name} » ({product.sku}) :"
        if language == "fr"
        else f'Current availability of "{name}" ({product.sku}):'
    )
    outro = (
        "Le prix courant figure sur la fiche du produit."
        if language == "fr"
        else "The current price is on the product page."
    )
    return ToolResult(
        answer="\n".join([intro, *lines, outro]),
        source={
            "title": "Disponibilité en temps réel" if language == "fr" else "Real-time availability",
            "source_path": f"outil:get_availability/{product.sku}",
            "category": "outil",
        },
    )


def availability_from_question(db: Session, question: str, language: str) -> ToolResult | None:
    """Repère un SKU et, s'il y a lieu, un magasin nommé dans la question, puis appelle l'outil."""
    match = _SKU.search(question.upper())
    if match is None:
        return None
    plain = _plain(question)
    store = next(
        (_short(s.name) for s in catalog_service.list_stores(db) if _plain(_short(s.name)) in plain),
        None,
    )
    return get_availability(db, match.group(0), store, language)
