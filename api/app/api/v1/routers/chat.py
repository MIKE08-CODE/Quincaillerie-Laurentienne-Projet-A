"""Routes /api/v1/chat/* : agent « Conseiller Laurentien » (§7.1, A.9).

Publiques (A.3 : le visiteur peut utiliser l'agent), à débit limité. Aucune logique métier ici (ENF-11).
"""

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.core import rate_limit
from app.core.errors import ServiceUnavailable
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.rag.chat_providers import ChatProvider, get_chat_provider
from app.rag.embeddings import Embedder, RagUnavailable, get_embedder
from app.schemas.auth import ErrorResponse
from app.schemas.chat import ChatFeedbackIn, ChatMessageIn, ChatMessageOut
from app.services import chat_service

router = APIRouter(
    prefix="/chat",
    tags=["agent conversationnel"],
    responses={
        422: {"model": ErrorResponse, "description": "Données invalides (question vide ou trop longue…)."},
        429: {"model": ErrorResponse, "description": "Trop de requêtes."},
    },
)


def rag_embedder() -> Embedder:
    try:
        return get_embedder()
    except RagUnavailable:
        raise ServiceUnavailable(
            "rag_unavailable", "L'agent conversationnel n'est pas encore activé."
        ) from None


def rag_provider() -> ChatProvider:
    try:
        return get_chat_provider()
    except RagUnavailable:
        raise ServiceUnavailable(
            "rag_unavailable", "L'agent conversationnel n'est pas encore activé."
        ) from None


@router.post(
    "/messages",
    response_model=ChatMessageOut,
    summary="Poser une question à l'agent",
    responses={503: {"model": ErrorResponse, "description": "Agent non activé (`rag_unavailable`)."}},
)
@limiter.limit(rate_limit.CHAT_LIMIT)
def post_message(
    request: Request,
    body: ChatMessageIn,
    db: Session = Depends(get_db),
    embedder: Embedder = Depends(rag_embedder),
    provider: ChatProvider = Depends(rag_provider),
) -> dict:
    """Répond à partir de la base de connaissances, avec les documents cités (`sources`).

    - Langue : `fr` ou `en` (réponse et documents dans cette langue).
    - Refuse les sujets hors portée et les tentatives de détournement; recommande un professionnel pour
      l'électricité, le gaz et la structure; ne donne jamais de prix ni de stock (voir la fiche produit).
    - « Je ne sais pas » plutôt qu'une invention lorsque les documents ne suffisent pas.
    - N'écrivez aucun renseignement personnel : la question est enregistrée après masquage.
    """
    return chat_service.ask(
        db, embedder, provider, question=body.message, language=body.language, session_id=body.session_id
    )


@router.post(
    "/feedback",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Rétroaction sur une réponse (utile / pas utile)",
    responses={
        404: {"model": ErrorResponse, "description": "Message inconnu (`chat_message_not_found`)."},
        409: {"model": ErrorResponse, "description": "Rétroaction déjà donnée (`feedback_already_given`)."},
    },
)
@limiter.limit(rate_limit.CHAT_FEEDBACK_LIMIT)
def post_feedback(request: Request, body: ChatFeedbackIn, db: Session = Depends(get_db)) -> Response:
    chat_service.give_feedback(db, body.message_id, body.helpful)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
