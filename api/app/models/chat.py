"""Historique de l'agent « Conseiller Laurentien » (§7.1 étape 7 : historique par session, rétroaction).

Conception respectueuse de la vie privée (§7.1 étape 5, Loi 25) :
- une session est ANONYME : aucun lien avec un compte, une adresse IP ou un appareil;
- la question est enregistrée APRÈS masquage des courriels, téléphones et numéros de carte;
- l'échange sert à l'évaluation (rétroaction utile / pas utile, statut, sources, latence).
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

CHAT_STATUSES = ("answered", "insufficient", "refused", "safety", "redirect", "unavailable")


class ChatSession(Base):
    __tablename__ = "chat_sessions"
    __table_args__ = (CheckConstraint("language IN ('fr', 'en')", name="language"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    language: Mapped[str] = mapped_column(String(2))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ChatMessage(Base):
    """Un échange : question (masquée) et réponse de l'agent."""

    __tablename__ = "chat_messages"
    __table_args__ = (
        CheckConstraint("status IN ('" + "', '".join(CHAT_STATUSES) + "')", name="status"),
        CheckConstraint("latency_ms >= 0", name="latency_non_negative"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("chat_sessions.id", ondelete="CASCADE"), index=True
    )
    question_masked: Mapped[str] = mapped_column(Text)
    answer: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20))
    sources: Mapped[list] = mapped_column(JSONB, default=list)
    generator: Mapped[str] = mapped_column(String(100))
    prompt_version: Mapped[str] = mapped_column(String(30))
    latency_ms: Mapped[int] = mapped_column(Integer)
    feedback_helpful: Mapped[bool | None] = mapped_column(Boolean)
    feedback_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
