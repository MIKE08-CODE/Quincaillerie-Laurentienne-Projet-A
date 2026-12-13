"""Regression tests for findings from the L3 OWASP ZAP scan."""

import pytest


@pytest.mark.parametrize("query", ["\x00", "marteau\x00", "\x00drill"])
def test_search_rejects_null_character(client, query):
    response = client.get(
        "/api/v1/search",
        params={"q": query, "page": 1, "size": 20},
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "validation_error"


@pytest.mark.parametrize("query", ["marteau", "drill", "perceuse", "electricit?"])
def test_valid_search_still_works(client, query):
    response = client.get(
        "/api/v1/search",
        params={"q": query, "page": 1, "size": 20},
    )

    assert response.status_code == 200


@pytest.mark.parametrize(
    "path",
    ["/health", "/openapi.json", "/api/v1/products"],
)
def test_cross_origin_resource_policy(client, path):
    response = client.get(path)

    assert response.status_code == 200
    assert response.headers["Cross-Origin-Resource-Policy"] == "same-origin"


def test_security_header_on_validation_error(client):
    response = client.get("/api/v1/search", params={"q": "\x00"})

    assert response.status_code == 422
    assert response.headers["Cross-Origin-Resource-Policy"] == "same-origin"


def test_security_header_on_not_found(client):
    response = client.get("/route-inexistante-owasp")

    assert response.status_code == 404
    assert response.headers["Cross-Origin-Resource-Policy"] == "same-origin"


def test_allowed_cors_origin_remains_supported(client):
    from app.core.config import get_settings

    origin = get_settings().cors_origin_list[0]
    response = client.get(
        "/api/v1/products",
        headers={"Origin": origin},
    )

    assert response.status_code == 200
    assert response.headers["Access-Control-Allow-Origin"] == origin
    assert response.headers["Cross-Origin-Resource-Policy"] == "same-origin"
