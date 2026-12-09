from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Product, ProductImage
from app.seed import product_images
from app.seed.seed_l1 import IMAGE_BASE_URL
from app.services.image_storage import MemoryStorage


def _image(db: Session, sku: str) -> ProductImage:
    return db.scalars(
        select(ProductImage).join(Product, Product.id == ProductImage.product_id).where(Product.sku == sku)
    ).one()


def test_photos_replace_only_seed_placeholders(db: Session, seeded, tmp_path: Path):
    (tmp_path / "perc-18v.jpg").write_bytes(b"jpeg-1")
    (tmp_path / "mart-16.jpg").write_bytes(b"jpeg-2")
    admin = _image(db, "MART-16")
    admin.url = "https://exemple.test/choisie-par-un-admin.jpg"
    db.commit()
    storage = MemoryStorage()

    report = product_images.run(db, storage, tmp_path)

    assert report.updated == ["PERC-18V"]
    assert report.kept == ["MART-16"]  # le choix de l'administrateur est conservé
    assert "PEIN-MAT" in report.missing  # aucune photo fournie : rien n'est changé
    assert _image(db, "PERC-18V").url == MemoryStorage.BASE_URL + "products/perc-18v.jpg"
    assert storage.objects["products/perc-18v.jpg"] == (b"jpeg-1", "image/jpeg")
    assert _image(db, "PEIN-MAT").url == f"{IMAGE_BASE_URL}/pein-mat.jpg"

    second = product_images.run(db, storage, tmp_path)  # relance : rien de plus
    assert second.updated == []


def test_upload_refuses_without_cloudinary(capsys, tmp_path: Path):
    assert product_images.main([str(tmp_path)]) == 2
    assert "cloudinary" in capsys.readouterr().err
