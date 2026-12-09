"""Photos des produits de démonstration : `python -m app.seed.product_images <dossier>`.

Envoie vers Cloudinary (ADR-009) une photo par produit amorcé, nommée `<sku en minuscules>.jpg`, puis
fait pointer l'image principale du produit vers l'URL https renvoyée.

- Les photos viennent de banques libres (CC0, domaine public, CC BY, CC BY-SA); auteur, licence et
  source de chacune sont listés dans `docs/credits-images-produits.md`. Une photo sans crédit n'est
  pas ajoutée.
- Idempotent : l'identifiant Cloudinary est déterministe (`<dossier>/products/<sku>`) et l'envoi
  n'écrase jamais un fichier existant. Seule une image encore à l'adresse fictive de l'amorçage
  est remplacée : une image choisie ensuite par un administrateur est conservée.
- Exige IMAGE_STORAGE_BACKEND=cloudinary et ses trois identifiants; aucun secret n'est affiché.
"""

import argparse
import sys
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Product, ProductImage
from app.seed.seed_l1 import IMAGE_BASE_URL, _products
from app.services.image_storage import CloudinaryStorage, ImageStorage, get_image_storage


def image_key(sku: str) -> str:
    """Clé du fichier chez le fournisseur : stable pour un même SKU (aucun doublon à la relance)."""
    return f"products/{sku.lower()}.jpg"


@dataclass
class UploadReport:
    updated: list[str] = field(default_factory=list)
    kept: list[str] = field(default_factory=list)  # image déjà changée par un administrateur
    missing: list[str] = field(default_factory=list)  # aucune photo dans le dossier


def run(db: Session, storage: ImageStorage, directory: Path) -> UploadReport:
    report = UploadReport()
    for data in _products():
        sku = data["sku"]
        path = directory / f"{sku.lower()}.jpg"
        if not path.is_file():
            report.missing.append(sku)
            continue
        image = db.scalars(
            select(ProductImage)
            .join(Product, Product.id == ProductImage.product_id)
            .where(Product.sku == sku, ProductImage.position == 0)
        ).first()
        if image is None:
            report.missing.append(sku)
            continue
        if not image.url.startswith(IMAGE_BASE_URL + "/"):
            report.kept.append(sku)
            continue
        image.url = storage.save(image_key(sku), path.read_bytes(), "image/jpeg")
        db.commit()  # produit par produit : une coupure réseau ne perd pas les envois déjà faits
        report.updated.append(sku)
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Envoi des photos des produits de démonstration.")
    parser.add_argument("directory", type=Path, help="Dossier des photos <sku>.jpg (1200 × 900).")
    args = parser.parse_args(argv)
    settings = get_settings()
    storage = get_image_storage()
    if not isinstance(storage, CloudinaryStorage):
        print("Refusé : IMAGE_STORAGE_BACKEND=cloudinary et ses identifiants sont requis.", file=sys.stderr)
        return 2
    if not args.directory.is_dir():
        print(f"Dossier introuvable : {args.directory}", file=sys.stderr)
        return 2
    target = make_url(settings.database_url.get_secret_value())
    print(f"Base visée : {target.host}:{target.port}/{target.database} · Cloudinary : {storage.cloud_name}")

    from app.db.session import SessionLocal  # import tardif : la connexion n'est ouverte qu'ici

    with SessionLocal() as db:
        report = run(db, storage, args.directory)
    print(f"  images envoyées   : {len(report.updated)}")
    print(f"  images conservées : {len(report.kept)} (déjà modifiées par un administrateur)")
    if report.missing:
        print(f"  sans photo        : {len(report.missing)} ({', '.join(report.missing[:10])}…)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
