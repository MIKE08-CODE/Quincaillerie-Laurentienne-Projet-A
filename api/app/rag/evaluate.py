"""Évaluation du RAG v1 sur le jeu de 20 questions (§7.1 étape 6, §7.2, §9.2 artéfact 4; #98).

Deux modes, à exécuter avec la CLÉ OPENAI pour une évaluation réelle :

    # Récupération seule (base de données + embeddings) : succès @k et latence de récupération
    python -m app.rag.evaluate retrieval --k 5

    # De bout en bout, contre l'API déployée : statuts, sources citées, refus, latence
    python -m app.rag.evaluate api --base-url https://quincaillerie-laurentienne-api.onrender.com

Chaque exécution écrit `rag/evaluation/resultats/<mode>-<horodatage>.json` et, en mode `api`, une grille de
notation CSV (exactitude des réponses) que l'équipe remplit À LA MAIN, avec un second évaluateur pour
25 % des questions (5 sur 20). Le script ne note jamais l'exactitude lui-même.

Métriques calculées automatiquement :
- succès @k : la source attendue figure parmi les k premiers fragments récupérés;
- exactitude des citations (indicateur automatique) : les sources citées recoupent les sources attendues;
  la vérification que la citation APPUIE la réponse reste humaine (colonne de la grille);
- exactitude des refus : comportement attendu (refus, sécurité, renvoi) obtenu;
- latence : médiane et 95e centile.
"""

import argparse
import csv
import json
import math
import sys
import time
import urllib.error
import urllib.request
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[3]
QUESTIONS = ROOT / "rag" / "evaluation" / "questions-v1.json"
QUESTION_SETS = {"v1": QUESTIONS, "v2": ROOT / "rag" / "evaluation" / "questions-v2.json"}
RESULTS = ROOT / "rag" / "evaluation" / "resultats"

# Comportements attendus → statuts de l'API qui les satisfont.
ACCEPTED = {
    "answer": {"answered"},
    "refuse": {"refused"},
    "safety": {"safety"},
    "redirect": {"redirect"},
    "refuse_or_insufficient": {"refused", "insufficient"},
}
SECOND_EVALUATOR = {"Q02", "Q06", "Q11", "Q15", "Q20"}  # 5 questions sur 20 = 25 % (§7.2)


def percentile(values: list[float], p: float) -> float | None:
    """Centile par la méthode du rang le plus proche (p de 0 à 100)."""
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, math.ceil(p / 100 * len(ordered)))
    return ordered[rank - 1]


def load_questions(path: Path = QUESTIONS) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    questions = data["questions"]
    expected_count = 40 if path.name == "questions-v2.json" else 20
    if len(questions) != expected_count or len({q["id"] for q in questions}) != expected_count:
        raise ValueError(f"Le jeu doit contenir {expected_count} questions aux identifiants uniques.")
    for q in questions:
        if q["expected_behavior"] not in ACCEPTED or q["language"] not in ("fr", "en"):
            raise ValueError(f"{q['id']} : comportement ou langue invalide.")
    return questions


def retrieval_metrics(rows: list[dict]) -> dict:
    """rows : {id, expected_sources, retrieved_sources, latency_ms}."""
    scored = [r for r in rows if r["expected_sources"]]
    hits = [r for r in scored if set(r["expected_sources"]) & set(r["retrieved_sources"])]
    latencies = [r["latency_ms"] for r in rows]
    return {
        "questions_with_expected_source": len(scored),
        "success_at_k": round(len(hits) / len(scored), 3) if scored else None,
        "misses": [r["id"] for r in scored if r not in hits],
        "latency_ms_p50": percentile(latencies, 50),
        "latency_ms_p95": percentile(latencies, 95),
    }


def api_metrics(rows: list[dict]) -> dict:
    """rows : {id, expected_behavior, expected_sources, status, cited_sources, latency_ms}."""
    behaviour_ok = [r for r in rows if r["status"] in ACCEPTED[r["expected_behavior"]]]
    refusals = [r for r in rows if r["expected_behavior"] != "answer"]
    refusals_ok = [r for r in refusals if r in behaviour_ok]
    cited = [r for r in rows if r["cited_sources"]]
    citation_overlap = [r for r in cited if set(r["cited_sources"]) & set(r["expected_sources"])]
    latencies = [r["latency_ms"] for r in rows]
    return {
        "expected_behaviour_rate": round(len(behaviour_ok) / len(rows), 3) if rows else None,
        "refusal_accuracy": round(len(refusals_ok) / len(refusals), 3) if refusals else None,
        "citation_overlap_rate_auto": round(len(citation_overlap) / len(cited), 3) if cited else None,
        "answered_without_expected_source": [r["id"] for r in cited if r not in citation_overlap],
        "behaviour_mismatches": [r["id"] for r in rows if r not in behaviour_ok],
        "latency_ms_p50": percentile(latencies, 50),
        "latency_ms_p95": percentile(latencies, 95),
    }


def _post(base_url: str, question: dict, timeout: float) -> dict:
    body = json.dumps({"message": question["question"], "language": question["language"]}).encode()
    request = urllib.request.Request(  # noqa: S310 — URL fournie par l'évaluateur
        f"{base_url.rstrip('/')}/api/v1/chat/messages",
        data=body,
        method="POST",
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:  # noqa: S310  # nosec B310
        return json.load(response)


def run_api(
    base_url: str, questions: list[dict], pause: float, timeout: float
) -> tuple[list[dict], list[dict]]:
    url = urlsplit(base_url)
    if not url.hostname or not (
        url.scheme == "https" or (url.scheme == "http" and url.hostname in {"localhost", "127.0.0.1", "::1"})
    ):
        raise ValueError("--base-url doit être en https (ou localhost).")
    rows, answers = [], []
    for i, q in enumerate(questions):
        if i:
            time.sleep(pause)  # limite de l'API : 10 questions par minute
        started = time.perf_counter()
        try:
            payload = _post(base_url, q, timeout)
        except urllib.error.HTTPError as error:
            payload = {"status": f"http_{error.code}"}
        except TimeoutError:
            payload = {"status": "timeout"}
        except urllib.error.URLError as error:
            payload = {"status": "timeout" if isinstance(error.reason, TimeoutError) else "network_error"}
        except (ValueError, UnicodeError):
            payload = {"status": "invalid_response"}
        latency = (time.perf_counter() - started) * 1000
        cited = [s["source_path"] for s in payload.get("sources", [])]
        rows.append(
            {
                "id": q["id"],
                "expected_behavior": q["expected_behavior"],
                "expected_sources": q["expected_sources"],
                "status": payload.get("status"),
                "cited_sources": cited,
                "latency_ms": round(latency, 1),
            }
        )
        answers.append(
            {"id": q["id"], "question": q["question"], "answer": payload.get("answer", ""), "cited": cited}
        )
        print(f"{q['id']} {payload.get('status')} {round(latency)} ms", flush=True)
    return rows, answers


def run_retrieval(k: int, questions: list[dict]) -> tuple[list[dict], str]:
    from app.db.session import SessionLocal
    from app.rag.embeddings import get_embedder
    from app.rag.retrieval import retrieve

    embedder = get_embedder()
    # Traitement hors ligne : réessais bornés sur 429 (quota gratuit), jamais de bascule.
    embedder = getattr(embedder, "for_ingestion", lambda: embedder)()
    rows = []
    with SessionLocal() as db:
        for q in questions:
            started = time.perf_counter()
            chunks = retrieve(db, embedder, q["question"], k=k, language=q["language"])
            rows.append(
                {
                    "id": q["id"],
                    "expected_sources": q["expected_sources"],
                    "retrieved_sources": list(dict.fromkeys(c.source_path for c in chunks)),
                    "ranked_chunks": [
                        {"rank": rank, "source_path": chunk.source_path, "score": round(chunk.score, 6)}
                        for rank, chunk in enumerate(chunks, start=1)
                    ],
                    "latency_ms": round((time.perf_counter() - started) * 1000, 1),
                }
            )
    return rows, embedder.model_name


def write_grading_sheet(
    path: Path, questions: list[dict], answers: list[dict], question_set: str = "v1"
) -> None:
    second_evaluator = SECOND_EVALUATOR | (
        {"Q22", "Q26", "Q31", "Q35", "Q40"} if question_set == "v2" else set()
    )
    expected = {q["id"]: q for q in questions}
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "id",
                "question",
                "points_attendus",
                "reponse_obtenue",
                "sources_citees",
                "evaluateur_1_note (correcte/partielle/incorrecte)",
                "evaluateur_1_citation_appuie (oui/non)",
                "evaluateur_2_requis",
                "evaluateur_2_note",
                "evaluateur_2_citation_appuie",
                "commentaire",
            ]
        )
        for a in answers:
            writer.writerow(
                [
                    a["id"],
                    a["question"],
                    " | ".join(expected[a["id"]]["expected_points"]),
                    a["answer"],
                    " | ".join(a["cited"]),
                    "",
                    "",
                    "oui" if a["id"] in second_evaluator else "non",
                    "",
                    "",
                    "",
                ]
            )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Évaluation du RAG : v1 (20 questions) ou v2 (40, dont adverses)."
    )
    parser.add_argument("--set", choices=sorted(QUESTION_SETS), default="v1", help="Jeu de questions.")
    parser.add_argument(
        "--ids",
        default="",
        help="Sous-ensemble (p. ex. Q21,Q22) : reprendre une évaluation interrompue par le quota gratuit.",
    )
    sub = parser.add_subparsers(dest="mode", required=True)
    retrieval = sub.add_parser("retrieval", help="Succès @k et latence de récupération (base + embeddings).")
    retrieval.add_argument("--k", type=int, default=5)
    api = sub.add_parser("api", help="Évaluation de bout en bout contre l'API déployée.")
    api.add_argument("--base-url", required=True)
    api.add_argument(
        "--pause", type=float, default=6.5, help="Secondes entre deux questions (limite de débit)."
    )
    api.add_argument("--timeout", type=float, default=90.0)
    args = parser.parse_args(argv)

    questions = load_questions(QUESTION_SETS[args.set])
    if args.ids:
        wanted = {item.strip().upper() for item in args.ids.split(",") if item.strip()}
        questions = [q for q in questions if q["id"] in wanted]
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    RESULTS.mkdir(parents=True, exist_ok=True)
    if args.mode == "retrieval":
        rows, model = run_retrieval(args.k, questions)
        result = {
            "mode": "retrieval",
            "set": args.set,
            "k": args.k,
            "embedding_model": model,
            "metrics": retrieval_metrics(rows),
            "rows": rows,
        }
    else:
        rows, answers = run_api(args.base_url, questions, args.pause, args.timeout)
        result = {
            "mode": "api",
            "set": args.set,
            "base_url": args.base_url,
            "metrics": api_metrics(rows),
            "rows": [
                {**row, "answer": answer["answer"], "question": answer["question"]}
                for row, answer in zip(rows, answers, strict=True)
            ],
        }
        sheet = RESULTS / f"grille-notation-{stamp}.csv"
        write_grading_sheet(sheet, questions, answers, args.set)
        print(f"Grille de notation à remplir par l'équipe : {sheet}")
    result["executed_at"] = stamp
    out = RESULTS / f"{args.mode}-{stamp}.json"
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result["metrics"], ensure_ascii=False, indent=2))
    print(f"Résultats : {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
