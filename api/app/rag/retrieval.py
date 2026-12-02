"""Récupération des fragments les plus proches d'une question (§7.1, étape 3).

Recherche par similarité cosinus (opérateur pgvector `<=>`, index HNSW), top-k configurable de 1 à 20,
filtres facultatifs de langue et de catégorie. La durée est journalisée, mais jamais le texte de la
question (il peut contenir des renseignements personnels, §7.1, étape 5).
"""

import logging
import time
import uuid
from dataclasses import dataclass

from sqlalchemy import Float, bindparam, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.rag import DocumentChunk, RagDocument, Vector
from app.rag.embeddings import Embedder

logger = logging.getLogger("app.rag")

MAX_TOP_K = 20


@dataclass(frozen=True)
class RetrievedChunk:
    document_id: uuid.UUID
    source_path: str
    title: str
    language: str
    category: str
    chunk_index: int
    content: str
    score: float  # similarité cosinus, de -1 à 1 (1 = identique)


def retrieve(
    db: Session,
    embedder: Embedder,
    question: str,
    *,
    k: int | None = None,
    language: str | None = None,
    category: str | None = None,
) -> list[RetrievedChunk]:
    k = k if k is not None else get_settings().rag_top_k
    if not 1 <= k <= MAX_TOP_K:
        raise ValueError(f"k doit être compris entre 1 et {MAX_TOP_K}.")
    if not question.strip():
        return []

    started = time.perf_counter()
    query_vector = embedder.embed([question])[0]
    embedded = time.perf_counter()

    query_param = bindparam("query_vector", value=query_vector, type_=Vector(len(query_vector)))
    distance = DocumentChunk.embedding.op("<=>", return_type=Float)(query_param).label("distance")
    stmt = (
        select(DocumentChunk, RagDocument, distance)
        .join(RagDocument, RagDocument.id == DocumentChunk.document_id)
        .where(RagDocument.embedding_model == embedder.model_name)
        .order_by(distance, DocumentChunk.id)
        .limit(k)
    )
    if language:
        stmt = stmt.where(RagDocument.language == language)
    if category:
        stmt = stmt.where(RagDocument.category == category)
    rows = db.execute(stmt).all()
    finished = time.perf_counter()

    logger.info(
        "rag.retrieve k=%d résultats=%d langue=%s catégorie=%s vectorisation_ms=%.1f recherche_ms=%.1f",
        k,
        len(rows),
        language or "-",
        category or "-",
        (embedded - started) * 1000,
        (finished - embedded) * 1000,
    )
    return [
        RetrievedChunk(
            document_id=document.id,
            source_path=document.source_path,
            title=document.title,
            language=document.language,
            category=document.category,
            chunk_index=chunk.chunk_index,
            content=chunk.content,
            score=1.0 - float(distance_value),
        )
        for chunk, document, distance_value in rows
    ]
