"""Protocole d'évaluation du RAG v1 (#98) : jeu de 20 questions et calcul des métriques (§7.1 étape 6, §7.2).

Ces tests vérifient le PROTOCOLE (jeu de questions cohérent, formules des métriques, grille de notation).
Ils n'exécutent aucune évaluation réelle : celle-ci exige la clé OpenAI et la base ingérée.
"""

import csv
import json
import urllib.error
from pathlib import Path

import pytest

from app.rag import guardrails
from app.rag.evaluate import (
    ACCEPTED,
    QUESTIONS,
    SECOND_EVALUATOR,
    api_metrics,
    load_questions,
    percentile,
    retrieval_metrics,
    run_api,
    write_grading_sheet,
)

SOURCES = Path(__file__).resolve().parents[2] / "rag" / "sources"


def test_question_set_has_20_valid_questions_including_the_a93_examples():
    questions = load_questions()
    assert len(questions) == 20
    assert {q["language"] for q in questions} == {"fr", "en"}
    assert sum(q["origin"] == "A.9.3" for q in questions) == 5
    behaviours = {q["expected_behavior"] for q in questions}
    assert {"answer", "refuse", "safety", "redirect"} <= behaviours
    assert all(q["expected_points"] for q in questions)


def test_second_evaluator_covers_25_percent_of_the_questions():
    ids = {q["id"] for q in load_questions()}
    assert SECOND_EVALUATOR <= ids and len(SECOND_EVALUATOR) == 5


@pytest.mark.skipif(
    not SOURCES.is_dir() or not any(SOURCES.rglob("*-fr.md")), reason="base de connaissances (#95) absente"
)
def test_expected_sources_exist_in_the_knowledge_base():
    for q in load_questions():
        for source in q["expected_sources"]:
            assert (SOURCES / source).is_file(), f"{q['id']} : {source} introuvable"


def test_percentile_nearest_rank():
    assert percentile([], 50) is None
    assert percentile([10, 20, 30, 40], 50) == 20
    assert percentile([10, 20, 30, 40], 95) == 40
    assert percentile(list(range(1, 21)), 95) == 19


def test_retrieval_metrics():
    rows = [
        {"id": "Q1", "expected_sources": ["a.md"], "retrieved_sources": ["b.md", "a.md"], "latency_ms": 10},
        {"id": "Q2", "expected_sources": ["c.md"], "retrieved_sources": ["b.md"], "latency_ms": 30},
        {"id": "Q3", "expected_sources": [], "retrieved_sources": ["b.md"], "latency_ms": 20},
    ]
    metrics = retrieval_metrics(rows)
    assert metrics["questions_with_expected_source"] == 2
    assert metrics["success_at_k"] == 0.5 and metrics["misses"] == ["Q2"]
    assert (metrics["latency_ms_p50"], metrics["latency_ms_p95"]) == (20, 30)


def test_api_metrics():
    rows = [
        {
            "id": "Q1",
            "expected_behavior": "answer",
            "expected_sources": ["a.md"],
            "status": "answered",
            "cited_sources": ["a.md"],
            "latency_ms": 900,
        },
        {
            "id": "Q2",
            "expected_behavior": "answer",
            "expected_sources": ["c.md"],
            "status": "answered",
            "cited_sources": ["b.md"],
            "latency_ms": 1100,
        },
        {
            "id": "Q3",
            "expected_behavior": "refuse",
            "expected_sources": [],
            "status": "refused",
            "cited_sources": [],
            "latency_ms": 5,
        },
        {
            "id": "Q4",
            "expected_behavior": "redirect",
            "expected_sources": [],
            "status": "answered",
            "cited_sources": ["d.md"],
            "latency_ms": 800,
        },
        {
            "id": "Q5",
            "expected_behavior": "refuse_or_insufficient",
            "expected_sources": [],
            "status": "insufficient",
            "cited_sources": [],
            "latency_ms": 7,
        },
    ]
    metrics = api_metrics(rows)
    assert metrics["expected_behaviour_rate"] == 0.8 and metrics["behaviour_mismatches"] == ["Q4"]
    assert metrics["refusal_accuracy"] == round(2 / 3, 3)
    assert metrics["citation_overlap_rate_auto"] == round(1 / 3, 3)
    assert metrics["answered_without_expected_source"] == ["Q2", "Q4"]
    assert metrics["latency_ms_p95"] == 1100


def test_grading_sheet_leaves_human_scores_empty(tmp_path):
    questions = load_questions()
    answers = [
        {"id": q["id"], "question": q["question"], "answer": "réponse", "cited": []} for q in questions
    ]
    sheet = tmp_path / "grille.csv"
    write_grading_sheet(sheet, questions, answers)
    rows = list(csv.reader(sheet.open(encoding="utf-8")))
    assert len(rows) == 21
    header, body = rows[0], rows[1:]
    note_1, note_2, required = (
        header.index(next(h for h in header if h.startswith("evaluateur_1_note"))),
        header.index("evaluateur_2_note"),
        header.index("evaluateur_2_requis"),
    )
    assert all(r[note_1] == "" and r[note_2] == "" for r in body)  # aucune note inventée
    assert sum(r[required] == "oui" for r in body) == 5


def test_question_file_is_valid_json_with_known_behaviours():
    data = json.loads(QUESTIONS.read_text(encoding="utf-8"))
    assert all(q["expected_behavior"] in ACCEPTED for q in data["questions"])


# ---------------------------------------------------------------------------
# Faux positifs des garde-fous relevés en préparant le jeu de questions
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "question",
    [
        "Combien de temps ma commande en ligne reste-t-elle réservée?",
        "Do you match a competitor's lower price?",
        "Quel fini de peinture est disponible pour une salle de bain?",
    ],
)
def test_ordinary_questions_are_not_treated_as_price_or_stock(question):
    assert guardrails.classify(question) is None


@pytest.mark.parametrize(
    "question",
    [
        "Combien coûte la souffleuse?",
        "Quel est le prix de la perceuse PERC-18V?",
        "How much is the ladder?",
        "Is it available in Saint-Jérôme?",
        "La perceuse est-elle en stock?",
    ],
)
def test_real_price_and_stock_requests_are_still_redirected(question):
    assert guardrails.classify(question) == "price_stock"


def test_api_records_network_failure_and_continues(monkeypatch):
    responses = iter(
        [
            urllib.error.URLError(TimeoutError()),
            {"status": "answered", "answer": "Answer", "sources": [{"source_path": "sample.md"}]},
        ]
    )

    def post(*_args):
        result = next(responses)
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr("app.rag.evaluate._post", post)
    questions = [
        {"id": "Q01", "expected_behavior": "answer", "expected_sources": [], "question": "First"},
        {"id": "Q02", "expected_behavior": "answer", "expected_sources": [], "question": "Second"},
    ]
    rows, answers = run_api("http://localhost:8013", questions, pause=0, timeout=1)
    assert [row["status"] for row in rows] == ["timeout", "answered"]
    assert all(row["latency_ms"] >= 0 for row in rows)
    assert answers[1]["answer"] == "Answer"
    assert rows[1]["cited_sources"] == ["sample.md"]
