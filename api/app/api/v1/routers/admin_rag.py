"""Routes /admin/rag/documents (A-ADM-05) : documents de l'assistant, administrateur avec MFA.

- Liste : titre, chemin, langue, catégorie, version, date, modèle d'embeddings, nombre de fragments.
- Ajout ou remplacement d'UN document Markdown (en-tête `---` obligatoire), vectorisé immédiatement.
  Avec un fournisseur externe (Gemini, OpenAI), le document doit être `status: valide` et l'audit des
  données sensibles conforme : sinon 422, sans aucun appel au fournisseur (ADR-015, Loi 25).
- Retrait : le document et ses fragments; l'assistant ne le cite plus.
Chaque action est inscrite au journal d'application (sans le contenu).
"""

import logging
import re
import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.api.v1.routers.chat import rag_embedder
from app.core.config import get_settings
from app.core.errors import NotFound, ServiceUnavailable, ValidationFailed
from app.db.session import get_db
from app.models import User, UserRole
from app.models.rag import RagDocument
from app.rag.corpus_audit import VALIDATED, load_allowlist, scan_text
from app.rag.embeddings import Embedder, EmbeddingError
from app.rag.ingestion import upsert_document
from app.rag.sources import SourceError, parse_document
from app.schemas.auth import ErrorResponse

logger = logging.getLogger("app.rag")
admin = require_roles(UserRole.ADMIN)
router = APIRouter(
    prefix="/admin/rag",
    tags=["administration — documents de l'assistant"],
    dependencies=[Depends(admin)],
    responses={
        401: {"model": ErrorResponse, "description": "Jeton absent ou invalide."},
        403: {"model": ErrorResponse, "description": "Rôle administrateur et MFA requis."},
        404: {"model": ErrorResponse, "description": "Document introuvable."},
        422: {"model": ErrorResponse, "description": "Document invalide, non validé ou sensible."},
        503: {"model": ErrorResponse, "description": "Assistant désactivé ou fournisseur indisponible."},
    },
)
_PATH = re.compile(r"^[a-z0-9-]+/[a-z0-9][a-z0-9-]{0,120}-(fr|en)\.md$")


class RagDocumentOut(BaseModel):
    id: uuid.UUID
    source_path: str
    title: str
    language: str
    category: str
    version: str
    document_date: date
    embedding_model: str
    chunk_count: int
    ingested_at: datetime


class RagDocumentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_path: str = Field(
        pattern=_PATH.pattern, max_length=150, examples=["politiques/retours-echanges-fr.md"]
    )
    markdown: str = Field(min_length=50, max_length=200_000, description="En-tête `---` puis le texte.")


class RagUpsertOut(BaseModel):
    outcome: str = Field(description="added, updated ou unchanged.")
    document: RagDocumentOut


@router.get("/documents", response_model=list[RagDocumentOut], summary="Documents de l'assistant")
def list_documents(db: Session = Depends(get_db)) -> list[RagDocument]:
    return list(db.scalars(select(RagDocument).order_by(RagDocument.category, RagDocument.source_path)))


@router.put("/documents", response_model=RagUpsertOut, summary="Ajouter ou remplacer un document")
def upsert(
    body: RagDocumentIn,
    user: User = Depends(admin),
    db: Session = Depends(get_db),
    embedder: Embedder = Depends(rag_embedder),
) -> dict:
    try:
        document = parse_document(body.markdown, body.source_path)
    except SourceError as error:
        raise ValidationFailed("rag_document_invalid", str(error)) from None
    if f"-{document.language}.md" not in body.source_path:
        raise ValidationFailed("rag_document_invalid", "La langue du chemin et de l'en-tête diffère.")
    if get_settings().effective_rag_embedding_backend in ("gemini", "openai"):
        if document.status != VALIDATED:
            raise ValidationFailed(
                "rag_document_not_validated", "Le document doit être relu puis marqué `status: valide`."
            )
        findings = scan_text(body.source_path, f"{document.title}\n{document.body}", load_allowlist())
        if findings:
            details = ", ".join(sorted({f"ligne {f.line} : {f.rule}" for f in findings})[:10])
            raise ValidationFailed("rag_document_sensitive", f"Données sensibles détectées ({details}).")
    try:
        outcome = upsert_document(db, document, embedder)
        db.commit()
    except EmbeddingError:
        db.rollback()
        raise ServiceUnavailable("rag_provider_unavailable", "Vectorisation impossible; réessayez.") from None
    stored = db.scalar(select(RagDocument).where(RagDocument.source_path == body.source_path))
    logger.info("rag.admin document %s (%s) par %s", stored.id, outcome, user.id)
    return {"outcome": outcome, "document": stored}


@router.delete(
    "/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Retirer un document"
)
def remove(document_id: uuid.UUID, user: User = Depends(admin), db: Session = Depends(get_db)) -> Response:
    document = db.get(RagDocument, document_id)
    if document is None:
        raise NotFound("rag_document_not_found", "Document introuvable.")
    db.delete(document)  # fragments supprimés en cascade
    db.commit()
    safe_document_id = str(document_id).replace("\r", "").replace("\n", "")
    logger.info("rag.admin document %s removed by %s", safe_document_id, user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
