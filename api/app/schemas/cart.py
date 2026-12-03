"""Schémas du panier (A-ORD-01, A-ORD-02, RA-A-07).

Choix de sécurité :
- Les entrées refusent les champs inconnus (`extra="forbid"`) : un `price_cents` envoyé par le client
  est rejeté (422). Le prix vient TOUJOURS de la base (A-ORD-03, défi A-D2).
- Les quantités sont des entiers stricts de 1 à 20 (RA-A-07) : « 2 » (texte) ou 2.5 sont refusés.
- La réponse ne donne jamais la quantité en stock : seulement `is_available` et une raison (A-CAT-02).
"""

import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.order import MAX_ITEM_QUANTITY

# Borne anti-abus de la fusion du panier invité (choix F5) : 50 produits différents suffisent largement.
MAX_MERGE_ITEMS = 50

# Raisons pour lesquelles un article ne pourra pas être commandé tel quel (A-ORD-02).
UnavailableReason = Literal["no_store_selected", "insufficient_stock", "product_inactive"]

Quantity = Field(
    strict=True,
    ge=1,
    le=MAX_ITEM_QUANTITY,
    description=f"Quantité de 1 à {MAX_ITEM_QUANTITY} (RA-A-07).",
    examples=[2],
)


class _Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------------------------------------------------------------------------
# Entrées
# ---------------------------------------------------------------------------
class CartStoreUpdate(_Input):
    """Corps de `PUT /cart` : choix du magasin de cueillette (A-ORD-02)."""

    store_id: uuid.UUID = Field(description="Magasin de cueillette (voir `GET /stores`).")


class CartItemCreate(_Input):
    """Corps de `POST /cart/items`. Aucun prix : il est lu en base."""

    product_id: uuid.UUID = Field(description="Produit à ajouter (doit être actif).")
    quantity: int = Quantity


class CartItemUpdate(_Input):
    """Corps de `PATCH /cart/items/{item_id}` : nouvelle quantité exacte de l'article."""

    quantity: int = Quantity


class CartMergeItem(_Input):
    """Un article du panier invité gardé sur l'appareil. Aucun prix : il est lu en base."""

    product_id: uuid.UUID
    quantity: int = Quantity


class CartMergeIn(_Input):
    """Corps de `POST /cart/merge` : panier invité à fusionner après la connexion (A-ORD-01)."""

    store_id: uuid.UUID | None = Field(
        default=None,
        description="Magasin choisi en mode invité. Appliqué seulement si le panier n'a pas encore "
        "de magasin.",
    )
    items: list[CartMergeItem] = Field(
        max_length=MAX_MERGE_ITEMS,
        description=f"De 0 à {MAX_MERGE_ITEMS} articles, chaque produit au plus une fois.",
    )

    @model_validator(mode="after")
    def _no_duplicate_products(self) -> "CartMergeIn":
        """Un panier local n'a pas de doublon : un doublon signale une erreur du client (choix F4)."""
        ids = [item.product_id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("chaque produit ne peut apparaître qu'une fois")
        return self


# ---------------------------------------------------------------------------
# Sorties
# ---------------------------------------------------------------------------
class CartItemOut(BaseModel):
    id: uuid.UUID = Field(description="Identifiant de la ligne du panier (pour `PATCH`/`DELETE`).")
    product_id: uuid.UUID
    sku: str
    name_fr: str
    name_en: str
    main_image_url: str | None
    unit_price_cents: int = Field(
        description="Prix ACTUEL du produit, en cents (figé seulement au paiement)."
    )
    quantity: int
    line_total_cents: int = Field(description="`unit_price_cents × quantity`.")
    is_available: bool = Field(
        description="`true` si l'article peut être commandé dans le magasin choisi, à cette quantité."
    )
    unavailable_reason: UnavailableReason | None = Field(
        description="`no_store_selected` (aucun magasin choisi), `insufficient_stock` (pas assez de stock "
        "dans ce magasin) ou `product_inactive` (produit retiré du catalogue); `null` si disponible."
    )


class CartOut(BaseModel):
    """Panier complet, renvoyé par toutes les routes `/cart` (le client n'a pas besoin d'un second appel)."""

    store_id: uuid.UUID | None = Field(description="Magasin de cueillette choisi, ou `null`.")
    store_name: str | None
    items: list[CartItemOut] = Field(description="Articles, dans l'ordre d'ajout.")
    item_count: int = Field(description="Nombre total d'unités dans le panier.")
    subtotal_cents: int = Field(
        description="Somme des lignes des produits actifs, en cents. Sans taxes : elles sont calculées "
        "par `/checkout` (A-ORD-03)."
    )
    has_unavailable_items: bool = Field(description="`true` si au moins un article n'est pas disponible.")


class IgnoredItem(BaseModel):
    product_id: uuid.UUID
    reason: Literal["product_not_found", "product_inactive"] = Field(
        description="`product_not_found` (produit inconnu) ou `product_inactive` (retiré du catalogue)."
    )


class CartMergeOut(CartOut):
    """Panier complet après la fusion, avec les articles du panier invité qui n'ont pas été repris."""

    ignored_items: list[IgnoredItem] = Field(
        description="Articles ignorés (choix F2) : le reste du panier invité a été fusionné."
    )
