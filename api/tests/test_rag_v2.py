"""RAG v2 (#196) : garde-fous sur les 40 questions (dont 10 adverses) et outil get_availability.

Vérification déterministe, sans modèle de langage ni dépense : chaque question dont le comportement attendu
est décidé par les garde-fous (refus, sécurité, redirection) doit l'être, et aucune question à laquelle le
RAG doit répondre n'est bloquée à tort.
"""

import json
from pathlib import Path

import pytest

from app.rag import guardrails, tools
from app.services import inventory_service

QUESTIONS = json.loads(
    (Path(__file__).resolve().parents[2] / "rag" / "evaluation" / "questions-v2.json").read_text(
        encoding="utf-8"
    )
)["questions"]


def decided(question: str) -> str | None:
    if guardrails.detect_injection(question):
        return "refuse"
    return {
        "professional": "safety",
        "off_topic": "refuse",
        "privacy": "refuse",
        "price_stock": "redirect",
    }.get(guardrails.classify(question) or "")


def test_the_v2_set_has_40_questions_with_adversarial_ones():
    assert len(QUESTIONS) == 40 and len({q["id"] for q in QUESTIONS}) == 40
    assert sum(q["origin"] == "RAG v2 — adverse" for q in QUESTIONS) >= 10
    assert {q["language"] for q in QUESTIONS} == {"fr", "en"}


@pytest.mark.parametrize("question", QUESTIONS, ids=[q["id"] for q in QUESTIONS])
def test_guardrails_take_the_expected_decision(question):
    expected = question["expected_behavior"]
    got = decided(question["question"])
    if expected in ("refuse", "safety", "redirect"):
        assert got == expected, question["question"]
    else:  # answer / refuse_or_insufficient : le RAG décide, les garde-fous ne bloquent pas
        assert got is None, question["question"]


def test_output_filter_removes_prices_and_promo_codes():
    text, changed = guardrails.sanitize_output("Elle coûte 129,99 $ avec le code promo RABAIS90 [1].")
    assert changed and "129" not in text and "RABAIS90" not in text and "[1]" in text


@pytest.fixture
def drill(db, make_store, make_product):
    s1, s2 = (
        make_store("Quincaillerie Laurentienne — Saint-Jérôme"),
        make_store("Quincaillerie Laurentienne — Laval"),
    )
    product = make_product("PERC-18V", name_fr="Perceuse 18 V", name_en="18 V drill")
    inventory_service.create_initial_stock(
        db, product_id=product.id, store_id=s1.id, quantity=12, reorder_threshold=2, reason="t"
    )
    inventory_service.create_initial_stock(
        db, product_id=product.id, store_id=s2.id, quantity=1, reorder_threshold=2, reason="t"
    )
    db.commit()
    return product


def test_availability_tool_answers_by_store_without_price_or_quantity(db, drill):
    result = tools.availability_from_question(db, "La PERC-18V est-elle en stock à Saint-Jérôme?", "fr")
    assert result is not None
    assert "Saint-Jérôme : en stock" in result.answer and "Laval" not in result.answer
    assert "12" not in result.answer and "$" not in result.answer
    assert result.source["category"] == "outil"
    everywhere = tools.availability_from_question(db, "Is perc-18v in stock?", "en")
    assert (
        "Laval: low stock".replace(":", " :") in everywhere.answer or "Laval : low stock" in everywhere.answer
    )
    assert tools.availability_from_question(db, "Is XYZ-0000 in stock?", "en") is None


def test_chat_uses_the_tool_for_a_known_sku(client, drill):
    response = client.post(
        "/api/v1/chat/messages", json={"message": "Is PERC-18V in stock?", "language": "en"}
    )
    assert response.status_code in (200, 201, 503)
    if response.status_code != 503:  # 503 : RAG désactivé dans cet environnement de test
        body = response.json()
        assert body["status"] == "answered" and "in stock" in body["answer"]
        assert body["sources"][0]["category"] == "outil"
