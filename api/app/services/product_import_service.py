"""Importation de produits par CSV (A-ADM-06), avec rapport de validation.

- Colonnes : `sku`, `name_fr`, `name_en`, `price` (dollars, « 12,99 » ou « 12.99 »), puis facultatives
  `brand` (slug), `category` (slug), `description_fr`, `description_en`, `active` (oui/non, true/false, 1/0).
- Séparateur `;` ou `,` détecté; UTF-8 avec ou sans BOM; 2 000 lignes au plus.
- Chaque ligne est validée par le MÊME schéma que la création unitaire (`ProductCreate`).
- **Tout ou rien** : une seule erreur et rien n'est écrit; `dry_run` produit le rapport sans écrire.
- Un SKU existant est mis à jour (nom, prix, marque, catégorie, descriptions, activation), sinon créé.
"""

import csv
import io
from decimal import Decimal, InvalidOperation

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ValidationFailed
from app.models import Brand, Category, Product
from app.schemas.catalog import ProductCreate

MAX_ROWS = 2000
REQUIRED = ("sku", "name_fr", "name_en", "price")
OPTIONAL = ("brand", "category", "description_fr", "description_en", "active")
_TRUE = {"1", "true", "oui", "yes", "o", "y"}
_FALSE = {"0", "false", "non", "no", "n"}


def _decode(data: bytes) -> str:
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ValidationFailed("csv_encoding", "Le fichier doit être encodé en UTF-8.") from None


def _price(raw: str) -> int:
    text = raw.strip().replace("$", "").replace(" ", "").replace(" ", "").replace(",", ".")
    try:
        value = Decimal(text)
    except InvalidOperation:
        raise ValueError("prix invalide") from None
    if not value.is_finite() or value < 0 or value != value.quantize(Decimal("0.01")):
        raise ValueError("prix invalide (au plus 2 décimales, positif)")
    return int(value * 100)


def import_products(db: Session, data: bytes, *, dry_run: bool) -> dict:
    text = _decode(data)
    sample = text[:2048]
    delimiter = ";" if sample.count(";") >= sample.count(",") else ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    headers = [h.strip().lower() for h in (reader.fieldnames or [])]
    missing = [h for h in REQUIRED if h not in headers]
    if missing:
        raise ValidationFailed("csv_columns", f"Colonnes obligatoires absentes : {', '.join(missing)}.")
    unknown = [h for h in headers if h not in REQUIRED + OPTIONAL]
    if unknown:
        raise ValidationFailed("csv_columns", f"Colonnes inconnues : {', '.join(unknown)}.")

    brands = dict(db.execute(select(Brand.slug, Brand.id)).all())
    categories = dict(db.execute(select(Category.slug, Category.id)).all())
    errors: list[dict] = []
    rows: list[tuple[int, ProductCreate]] = []
    seen: set[str] = set()

    for number, raw in enumerate(reader, start=2):  # ligne 1 : en-têtes
        if number - 1 > MAX_ROWS:
            raise ValidationFailed("csv_too_large", f"Au plus {MAX_ROWS} produits par importation.")
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in raw.items()}

        def fail(field: str, message: str, line: int = number) -> None:
            errors.append({"line": line, "field": field, "message": message})

        values: dict = {"sku": row["sku"], "name_fr": row["name_fr"], "name_en": row["name_en"]}
        try:
            values["price_cents"] = _price(row["price"])
        except (ValueError, InvalidOperation, OverflowError):
            fail("price", "Prix invalide : montant positif, au plus deux decimales.")
            continue
        for column, table, key in (("brand", brands, "brand_id"), ("category", categories, "category_id")):
            slug = row.get(column, "")
            if slug:
                if slug not in table:
                    fail(column, f"« {slug} » introuvable")
                    continue
                values[key] = table[slug]
        for column in ("description_fr", "description_en"):
            if row.get(column):
                values[column] = row[column]
        active = row.get("active", "").lower()
        if active:
            if active not in _TRUE | _FALSE:
                fail("active", "valeur attendue : oui ou non")
                continue
            values["is_active"] = active in _TRUE
        try:
            product = ProductCreate(**values)
        except ValidationError as error:
            for item in error.errors():
                field = str(item["loc"][0]) if item["loc"] else "ligne"
                fail(field, "Valeur invalide pour ce champ.")
            continue
        if product.sku in seen:
            fail("sku", "SKU en double dans le fichier")
            continue
        seen.add(product.sku)
        rows.append((number, product))

    existing = {
        p.sku: p for p in db.scalars(select(Product).where(Product.sku.in_([r.sku for _, r in rows])))
    }
    created = sum(1 for _, r in rows if r.sku not in existing)
    report = {
        "dry_run": dry_run,
        "valid": not errors,
        "rows": len(rows) + len({e["line"] for e in errors}),
        "created": created,
        "updated": len(rows) - created,
        "errors": errors[:200],
    }
    if errors or dry_run:
        return report

    try:
        for _, product in rows:
            values = product.model_dump()
            current = existing.get(product.sku)
            if current is None:
                db.add(Product(**values))
            else:
                values.pop("specs")  # les caractéristiques ne sont pas gérées par le CSV : conservées
                for field, value in values.items():
                    if (
                        field in ("description_fr", "description_en", "brand_id", "category_id")
                        and value is None
                    ):
                        continue  # colonne vide : valeur actuelle conservée
                    setattr(current, field, value)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return report
