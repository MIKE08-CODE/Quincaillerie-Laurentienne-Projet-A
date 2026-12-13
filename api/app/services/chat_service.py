"""Agent « Conseiller Laurentien » : une question → une réponse citée, ou un refus (§7.1 étapes 3 à 5, A.9).

Ordre de traitement (chaque étape peut répondre sans appeler le modèle de langage) :
1. garde-fous d'entrée : tentative d'injection → refus; électricité, gaz, structure → message de sécurité;
   hors portée → refus; prix ou stock → renvoi à la fiche produit (jamais tiré de la base, A.9.2);
2. récupération top-k dans la langue de l'utilisateur, avec un score minimal;
3. génération à partir des seuls passages retenus, citations [n] obligatoires;
4. contrôles de sortie : jeton de refus ou d'insuffisance, réponse sans citation → « je ne sais pas »,
   montants et codes promotionnels retirés.
Chaque échange est enregistré (question masquée) et journalisé sans le texte de la question.
"""

import logging
import re
import time
import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, NotFound
from app.models import ChatMessage, ChatSession, RagDocument, Store
from app.rag import guardrails, prompts, tools
from app.rag.chat_providers import ChatProvider, GenerationError
from app.rag.embeddings import Embedder, EmbeddingError
from app.rag.gemini import ProviderUnavailable
from app.rag.retrieval import RetrievedChunk, retrieve

logger = logging.getLogger("app.rag")

_CITATION = re.compile(r"\[(\d{1,2})\]")

_MESSAGES = {
    "refused": {
        "fr": "Je ne peux pas répondre à cette demande. Je réponds aux questions sur nos produits, "
        "vos projets "
        "de bricolage et les politiques de Quincaillerie Laurentienne.",
        "en": "I can't help with that request. I answer questions about our products, your DIY projects and "
        "Quincaillerie Laurentienne's policies.",
    },
    "safety": {
        "fr": "Pour des travaux d'électricité au-delà des gestes de base, de gaz ou de structure, "
        "faites appel à "
        "un professionnel qualifié : par exemple un maître électricien membre de la CMEQ pour un "
        "panneau ou un "
        "nouveau circuit. Coupez le courant au disjoncteur avant tout petit travail et ne prenez "
        "aucun risque.",
        "en": "For electrical work beyond the basics, gas or structural work, hire a qualified "
        "professional: for "
        "example a master electrician (CMEQ member) for a panel or a new circuit. Turn off the power at the "
        "breaker before any small job and do not take any risks.",
    },
    "redirect": {
        "fr": "Je n'indique ni prix ni disponibilité : ces informations changent en temps réel. Consultez la "
        "fiche du produit sur le site ou dans l'application pour le prix courant et la disponibilité "
        "dans chacun "
        "de nos magasins.",
        "en": "I don't give prices or availability: they change in real time. Check the product page on the "
        "website or in the app for the current price and availability in each of our stores.",
    },
    "unavailable": {
        "fr": "Le Conseiller est momentanément indisponible (limite d'utilisation ou service externe). "
        "Réessayez dans quelques minutes.",
        "en": "The Advisor is temporarily unavailable (usage limit or external service). "
        "Please try again in a few minutes.",
    },
    "insufficient": {
        "fr": "Je ne trouve pas cette information dans nos documents et je préfère ne pas inventer "
        "de réponse.",
        "en": "I can't find this information in our documents, and I'd rather not make up an answer.",
    },
}
_CALL_STORE = {
    "fr": "Pour une réponse fiable, téléphonez à l'un de nos magasins : ",
    "en": "For a reliable answer, call one of our stores: ",
}
_SAFETY_SOURCE = "installation-securite/securite-electrique-{lang}.md"


def _store_phones(db: Session, language: str) -> str:
    stores = db.scalars(select(Store).order_by(Store.name)).all()
    if not stores:
        return ""
    listing = "; ".join(f"{s.name.split('—')[-1].strip()} {s.phone}" for s in stores)
    return " " + _CALL_STORE[language] + listing + "."


def _source(chunk: RetrievedChunk) -> dict:
    return {"title": chunk.title, "source_path": chunk.source_path, "category": chunk.category}


def _unique(sources: list[dict]) -> list[dict]:
    seen, result = set(), []
    for source in sources:
        if source["source_path"] not in seen:
            seen.add(source["source_path"])
            result.append(source)
    return result


def _session(db: Session, session_id: uuid.UUID | None, language: str) -> ChatSession:
    if session_id is not None:
        session = db.get(ChatSession, session_id)
        if session is not None:
            return session
    session = ChatSession(language=language)
    db.add(session)
    db.flush()
    return session


def _respond(
    db: Session,
    embedder: Embedder,
    provider: ChatProvider,
    question: str,
    language: str,
) -> tuple[str, str, list[dict]]:
    """Renvoie (statut, réponse, sources)."""
    if guardrails.detect_injection(question):
        return "refused", _MESSAGES["refused"][language], []
    category = guardrails.classify(question)
    if category == "professional":
        doc = db.scalars(
            select(RagDocument).where(RagDocument.source_path == _SAFETY_SOURCE.format(lang=language))
        ).first()
        sources = (
            [{"title": doc.title, "source_path": doc.source_path, "category": doc.category}] if doc else []
        )
        return "safety", _MESSAGES["safety"][language], sources
    if category in ("off_topic", "privacy"):
        return "refused", _MESSAGES["refused"][language], []
    if category == "price_stock":
        # Agent (RAG v2) : un SKU connu → statut réel par magasin, sans prix ni quantité.
        tool = tools.availability_from_question(db, question, language)
        if tool is not None:
            return "answered", tool.answer, [tool.source]
        return "redirect", _MESSAGES["redirect"][language], []

    settings = get_settings()
    # Aucun renseignement personnel n'est transmis au fournisseur externe (Loi 25) : question masquée.
    question = guardrails.mask_pii(question)
    passages = [
        p for p in retrieve(db, embedder, question, language=language) if p.score >= settings.rag_min_score
    ]
    if not passages:
        return "insufficient", _MESSAGES["insufficient"][language] + _store_phones(db, language), []

    raw = provider.complete(prompts.system_prompt(language), prompts.user_prompt(question, passages))
    if prompts.REFUSAL_TOKEN in raw:
        return "refused", _MESSAGES["refused"][language], []
    cited = sorted({int(n) for n in _CITATION.findall(raw) if 1 <= int(n) <= len(passages)})
    if prompts.INSUFFICIENT_TOKEN in raw or not cited:
        # Une réponse sans citation n'est pas fondée sur nos documents : on ne la montre pas.
        return "insufficient", _MESSAGES["insufficient"][language] + _store_phones(db, language), []
    answer, changed = guardrails.sanitize_output(raw)
    if changed:
        logger.warning("rag.chat filtre de sortie appliqué (montant ou code promotionnel)")
    return "answered", answer, _unique([_source(passages[n - 1]) for n in cited])


def ask(
    db: Session,
    embedder: Embedder,
    provider: ChatProvider,
    *,
    question: str,
    language: str,
    session_id: uuid.UUID | None,
) -> dict:
    started = time.perf_counter()
    try:
        status, answer, sources = _respond(db, embedder, provider, question, language)
    except ProviderUnavailable:
        # Quota (429), panne ou délai : on le dit, sans inventer de réponse ni changer de fournisseur.
        status, answer, sources = (
            "unavailable",
            _MESSAGES["unavailable"][language] + " " + _store_phones(db, language).strip(),
            [],
        )
        db.rollback()
    except (EmbeddingError, GenerationError):
        status, answer, sources = (
            "insufficient",
            _MESSAGES["insufficient"][language] + _store_phones(db, language),
            [],
        )
        db.rollback()
    latency_ms = int((time.perf_counter() - started) * 1000)

    session = _session(db, session_id, language)
    message = ChatMessage(
        session_id=session.id,
        question_masked=guardrails.mask_pii(question),
        answer=answer,
        status=status,
        sources=sources,
        generator=provider.name,
        prompt_version=prompts.PROMPT_VERSION,
        latency_ms=latency_ms,
    )
    db.add(message)
    db.commit()
    logger.info(
        "rag.chat statut=%s sources=%d latence_ms=%d",
        status,
        len(sources),
        latency_ms,
    )
    return {
        "session_id": session.id,
        "message_id": message.id,
        "answer": answer,
        "status": status,
        "sources": sources,
        "grounded": status == "answered",
    }


def give_feedback(db: Session, message_id: uuid.UUID, helpful: bool) -> None:
    message = db.get(ChatMessage, message_id, with_for_update=True)
    if message is None:
        raise NotFound("chat_message_not_found", "Message introuvable.")
    if message.feedback_helpful is not None:
        raise Conflict("feedback_already_given", "Une rétroaction a déjà été enregistrée pour ce message.")
    message.feedback_helpful = helpful
    message.feedback_at = datetime.now(UTC)
    db.commit()
