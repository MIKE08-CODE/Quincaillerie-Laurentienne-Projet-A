"""Ingestion idempotente de la base de connaissances (§7.1, étape 2).

Pour chaque document de /rag/sources :
- même empreinte (contenu + métadonnées) et même modèle d'embeddings → **rien ne change**;
- nouveau document, contenu modifié ou modèle changé → fragments supprimés puis recalculés;
- document retiré du dossier → supprimé de la base (avec ses fragments).

Tout se fait dans UNE transaction : en cas d'erreur (document invalide, fournisseur injoignable),
la base reste exactement dans son état précédent.
"""

import logging
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.rag import DocumentChunk, RagDocument
from app.rag.chunking import split_into_chunks
from app.rag.embeddings import Embedder
from app.rag.sources import SourceDocument, load_directory

logger = logging.getLogger("app.rag")


@dataclass
class IngestReport:
    added: list[str] = field(default_factory=list)
    updated: list[str] = field(default_factory=list)
    unchanged: list[str] = field(default_factory=list)
    removed: list[str] = field(default_factory=list)
    chunks_written: int = 0

    @property
    def changed(self) -> bool:
        return bool(self.added or self.updated or self.removed)


def _embedding_input(document: SourceDocument, content: str) -> str:
    # Le titre accompagne chaque fragment : il aide la récupération quand le fragment ne le répète pas.
    return f"{document.title}\n\n{content}"


def ingest_documents(db: Session, documents: list[SourceDocument], embedder: Embedder) -> IngestReport:
    report = IngestReport()
    existing = {doc.source_path: doc for doc in db.scalars(select(RagDocument))}
    wanted = {doc.source_path for doc in documents}

    for document in documents:
        stored = existing.get(document.source_path)
        if (
            stored is not None
            and stored.content_hash == document.content_hash
            and stored.embedding_model == embedder.model_name
        ):
            report.unchanged.append(document.source_path)
            continue

        chunks = split_into_chunks(document.body)
        vectors = embedder.embed([_embedding_input(document, chunk.content) for chunk in chunks])
        if stored is None:
            stored = RagDocument(source_path=document.source_path)
            db.add(stored)
            report.added.append(document.source_path)
        else:
            db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == stored.id))
            report.updated.append(document.source_path)
        stored.title = document.title
        stored.language = document.language
        stored.category = document.category
        stored.version = document.version
        stored.document_date = document.document_date
        stored.content_hash = document.content_hash
        stored.embedding_model = embedder.model_name
        stored.chunk_count = len(chunks)
        db.flush()
        db.add_all(
            DocumentChunk(
                document_id=stored.id,
                chunk_index=chunk.index,
                content=chunk.content,
                token_count=chunk.token_count,
                embedding=vector,
            )
            for chunk, vector in zip(chunks, vectors, strict=True)
        )
        report.chunks_written += len(chunks)

    for source_path, stored in existing.items():
        if source_path not in wanted:
            db.delete(stored)  # fragments supprimés en cascade
            report.removed.append(source_path)

    db.commit()
    logger.info(
        "rag.ingest ajoutés=%d modifiés=%d inchangés=%d retirés=%d fragments=%d modèle=%s",
        len(report.added),
        len(report.updated),
        len(report.unchanged),
        len(report.removed),
        report.chunks_written,
        embedder.model_name,
    )
    return report


def ingest_directory(db: Session, root: Path, embedder: Embedder) -> IngestReport:
    """Lit /rag/sources puis ingère. Un document invalide arrête tout AVANT d'écrire quoi que ce soit."""
    documents = load_directory(root)
    try:
        return ingest_documents(db, documents, embedder)
    except Exception:
        db.rollback()
        raise
