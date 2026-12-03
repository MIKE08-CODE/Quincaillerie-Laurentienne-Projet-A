"""Base de connaissances de l'agent « Conseiller Laurentien » (§7.1, A.9) : documents et fragments vectorisés.

- `rag_documents` : un document source de `/rag/sources` (titre, langue, catégorie, version, date) et
  l'empreinte de son contenu ; une réingestion du même contenu ne fait rien (§7.1, étape 2).
- `document_chunks` : fragments du document avec leur vecteur (`vector(1536)`, extension pgvector) ;
  index HNSW en distance cosinus pour la recherche top-k (§7.1, étape 3).

Règle §7.2 : la base ne contient AUCUN renseignement personnel de client ; seulement des documents de
politique, des guides et des fiches techniques publics ou internes.
"""

import uuid
from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy import cast as sql_cast
from sqlalchemy.dialects.postgresql.base import ischema_names
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import UserDefinedType

from app.db.base import Base

# Dimension des vecteurs : celle de `text-embedding-3-small` (OpenAI), le modèle par défaut (ADR-011).
EMBEDDING_DIMENSIONS = 1536


class Vector(UserDefinedType):
    """Type pgvector `vector(n)`, sans dépendance supplémentaire.

    En Python, un vecteur est une liste de `float`. Il est transmis à PostgreSQL sous forme de texte
    `[x1,x2,…]` puis converti explicitement (`CAST(… AS vector(n))`).
    """

    cache_ok = True

    def __init__(self, dimensions: int | None = None) -> None:
        self.dimensions = dimensions

    def get_col_spec(self, **kw) -> str:
        return f"vector({self.dimensions})" if self.dimensions else "vector"

    def bind_expression(self, bindvalue):
        return sql_cast(bindvalue, self)

    def bind_processor(self, dialect):
        def process(value):
            if value is None:
                return None
            return "[" + ",".join(repr(float(x)) for x in value) + "]"

        return process

    def result_processor(self, dialect, coltype):
        def process(value):
            if value is None:
                return None
            if isinstance(value, str):
                inner = value.strip()[1:-1]
                return [float(x) for x in inner.split(",")] if inner else []
            return [float(x) for x in value]

        return process


# Fait reconnaître le type `vector` lors de la réflexion du schéma (alembic check), sans avertissement.
ischema_names.setdefault("vector", Vector)


class RagDocument(Base):
    __tablename__ = "rag_documents"
    __table_args__ = (
        CheckConstraint("language IN ('fr', 'en')", name="language"),
        CheckConstraint("chunk_count >= 0", name="chunk_count_non_negative"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    # Chemin relatif à /rag/sources (p. ex. `politiques/retours-fr.md`) : identifie le document.
    source_path: Mapped[str] = mapped_column(String(300), unique=True)
    title: Mapped[str] = mapped_column(String(300))
    language: Mapped[str] = mapped_column(String(2))
    category: Mapped[str] = mapped_column(String(50), index=True)
    version: Mapped[str] = mapped_column(String(20))
    document_date: Mapped[date] = mapped_column(Date)
    # Empreinte SHA-256 du contenu ET du modèle d'embeddings : un changement de l'un ou de l'autre
    # provoque la réingestion; sinon le document est laissé tel quel (idempotence).
    content_hash: Mapped[str] = mapped_column(String(64))
    embedding_model: Mapped[str] = mapped_column(String(100))
    chunk_count: Mapped[int] = mapped_column(Integer, default=0)
    ingested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DocumentChunk(Base):
    __tablename__ = "document_chunks"
    __table_args__ = (
        UniqueConstraint("document_id", "chunk_index"),
        CheckConstraint("chunk_index >= 0", name="chunk_index_non_negative"),
        CheckConstraint("token_count > 0", name="token_count_positive"),
        # Index HNSW en distance cosinus (opérateur `<=>`) : recherche top-k rapide (§7.1, étape 3).
        Index(
            "ix_document_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("rag_documents.id", ondelete="CASCADE"), index=True
    )
    chunk_index: Mapped[int] = mapped_column(Integer)
    content: Mapped[str] = mapped_column(Text)
    token_count: Mapped[int] = mapped_column(Integer)
    embedding: Mapped[list[float]] = mapped_column(Vector(EMBEDDING_DIMENSIONS))
