"""Commande d'ingestion de la base de connaissances (§7.1, étape 2).

Usage (depuis le dossier `api/`) :

    python -m app.rag.ingest                       # lit ../rag/sources
    python -m app.rag.ingest --sources CHEMIN
    python -m app.rag.ingest --check               # valide les documents, sans rien écrire
    python -m app.rag.ingest --allow-production    # obligatoire si APP_ENV=production

Relancer la commande sur les mêmes documents ne change rien (idempotence par empreinte).
"""

import argparse
import sys
from pathlib import Path

from app.core.config import get_settings
from app.rag.embeddings import EmbeddingError, RagUnavailable, get_embedder
from app.rag.sources import SourceError, load_directory

DEFAULT_SOURCES = Path(__file__).resolve().parents[3] / "rag" / "sources"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Ingestion de la base de connaissances du RAG.")
    parser.add_argument(
        "--sources", type=Path, default=DEFAULT_SOURCES, help="Dossier des documents Markdown."
    )
    parser.add_argument("--check", action="store_true", help="Valider les documents sans rien écrire.")
    parser.add_argument("--allow-production", action="store_true", help="Autoriser l'écriture en production.")
    args = parser.parse_args(argv)

    try:
        documents = load_directory(args.sources)
    except SourceError as error:
        print(f"Refusé : {error}", file=sys.stderr)
        return 2
    words = sum(doc.word_count for doc in documents)
    languages = sorted({doc.language for doc in documents})
    print(f"{len(documents)} document(s), {words} mot(s), langue(s) : {', '.join(languages) or '-'}")
    if args.check:
        return 0

    settings = get_settings()
    if settings.effective_rag_embedding_backend in ("gemini", "openai"):
        # Fournisseur externe : seuls des documents validés et sans donnée sensible peuvent partir.
        from app.rag.corpus_audit import audit

        unvalidated, findings = audit(args.sources)
        if unvalidated or findings:
            print(
                f"Refusé : {len(unvalidated)} document(s) non validé(s) et {len(findings)} constat(s) "
                "sensible(s). Voir `python -m app.rag.corpus_audit`.",
                file=sys.stderr,
            )
            return 2
    if settings.is_production and not args.allow_production:
        print(
            "Refusé : APP_ENV=production. Relancer avec --allow-production si c'est voulu.", file=sys.stderr
        )
        return 2
    try:
        embedder = get_embedder(settings)
        # Traitement hors ligne : réessais bornés sur 429 (quota gratuit), jamais de bascule.
        embedder = getattr(embedder, "for_ingestion", lambda: embedder)()
    except RagUnavailable as error:
        print(f"Refusé : {error}", file=sys.stderr)
        return 2

    from app.db.session import SessionLocal  # import tardif : --check n'exige pas de base de données
    from app.rag.ingestion import ingest_documents

    with SessionLocal() as db:
        try:
            report = ingest_documents(db, documents, embedder)
        except EmbeddingError as error:
            db.rollback()
            print(f"Échec : {error} Aucune modification enregistrée.", file=sys.stderr)
            return 1
    print(
        f"Ajoutés : {len(report.added)} · modifiés : {len(report.updated)} · inchangés : "
        f"{len(report.unchanged)} · retirés : {len(report.removed)} · "
        f"fragments écrits : {report.chunks_written} "
        f"· modèle : {embedder.model_name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
