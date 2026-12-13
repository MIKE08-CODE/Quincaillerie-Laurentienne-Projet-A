"""A-ADM-06 (#198) : importation de produits par CSV avec rapport de validation, tout ou rien."""

from sqlalchemy import select

from app.models import Product, UserRole
from tests.conftest import auth_header, error_code

URL = "/api/v1/admin/products/import"


def post(client, headers, text: str, dry_run: bool = False):
    return client.post(
        URL,
        params={"dry_run": str(dry_run).lower()},
        content=("﻿" + text).encode("utf-8"),
        headers={**headers, "Content-Type": "text/csv"},
    )


def test_dry_run_reports_then_import_creates_and_updates(client, db, admin_headers, make_brand, make_product):
    make_brand("DeWalt", "dewalt")
    make_product("VIS-100", price_cents=499)
    csv_text = (
        "sku;name_fr;name_en;price;brand;active\n"
        "perc-18v;Perceuse 18 V;18 V drill;129,99;dewalt;oui\n"
        "VIS-100;Vis à bois;Wood screws;5.49;;non\n"
    )
    essai = post(client, admin_headers, csv_text, dry_run=True)
    assert essai.status_code == 200
    assert essai.json() == {
        "dry_run": True,
        "valid": True,
        "rows": 2,
        "created": 1,
        "updated": 1,
        "errors": [],
    }
    assert db.scalar(select(Product).where(Product.sku == "PERC-18V")) is None  # rien d'écrit

    assert post(client, admin_headers, csv_text).json()["valid"] is True
    db.expire_all()
    drill = db.scalar(select(Product).where(Product.sku == "PERC-18V"))
    screws = db.scalar(select(Product).where(Product.sku == "VIS-100"))
    assert drill.price_cents == 12999 and drill.brand_id is not None
    assert (screws.price_cents, screws.name_fr, screws.is_active) == (549, "Vis à bois", False)


def test_any_error_writes_nothing_and_reports_each_line(client, db, admin_headers):
    csv_text = (
        "sku,name_fr,name_en,price,category\n"
        "OK-1,Bon,Good,10\n"
        "OK-2,Prix,Price,dix\n"
        "OK-3,Cat,Cat,1,inexistante\n"
        ",Sans SKU,No SKU,1\n"
        "OK-1,Double,Duplicate,2\n"
    )
    report = post(client, admin_headers, csv_text).json()
    assert report["valid"] is False and report["dry_run"] is False
    assert {(e["line"], e["field"]) for e in report["errors"]} >= {(3, "price"), (4, "category"), (6, "sku")}
    assert any(e["line"] == 5 for e in report["errors"])
    assert db.scalar(select(Product).where(Product.sku == "OK-1")) is None


def test_columns_size_and_role_are_checked(client, admin_headers, make_user):
    missing = post(client, admin_headers, "sku;name_fr\nA;B\n")
    assert missing.status_code == 422 and error_code(missing) == "csv_columns"
    unknown = post(client, admin_headers, "sku;name_fr;name_en;price;stock\nA;B;C;1;5\n")
    assert error_code(unknown) == "csv_columns"
    big = post(client, admin_headers, "x" * (1024 * 1024 + 1))
    assert big.status_code == 413
    manager = auth_header(make_user(UserRole.MANAGER))
    assert post(client, manager, "sku;name_fr;name_en;price\nA;B;C;1\n").status_code == 403


def test_special_prices_are_rejected(client, db, admin_headers):
    csv_text = (
        "sku;name_fr;name_en;price\n"
        "SAFE-CSV-1;Produit;Product;10.00\n"
        "BAD-CSV-1;Produit;Product;NaN\n"
        "BAD-CSV-2;Produit;Product;Infinity\n"
        "BAD-CSV-3;Produit;Product;-Infinity\n"
        "BAD-CSV-4;Produit;Product;1E999999\n"
        "BAD-CSV-5;Produit;Product;-1\n"
        "BAD-CSV-6;Produit;Product;1.001\n"
    )
    response = post(client, admin_headers, csv_text)
    assert response.status_code == 200
    report = response.json()
    assert report["valid"] is False
    assert report["dry_run"] is False
    assert {(e["line"], e["field"]) for e in report["errors"]} == {(line, "price") for line in range(3, 9)}
    assert all(
        e["message"] == "Prix invalide : montant positif, au plus deux decimales." for e in report["errors"]
    )
    assert db.scalar(select(Product).where(Product.sku == "SAFE-CSV-1")) is None
