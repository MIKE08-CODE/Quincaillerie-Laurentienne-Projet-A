"""Schémas de l'agent conversationnel (contrat d'API §17.1 : `POST /chat/messages`, `POST /chat/feedback`)."""

import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

MAX_QUESTION_LENGTH = 1000


class _Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ChatMessageIn(_Input):
    message: str = Field(
        min_length=1, max_length=MAX_QUESTION_LENGTH, description="Question de l'utilisateur."
    )
    session_id: uuid.UUID | None = Field(default=None, description="Session renvoyée par un appel précédent.")
    language: Literal["fr", "en"] = Field(default="fr", description="Langue de la réponse et des documents.")


class ChatSourceOut(BaseModel):
    title: str = Field(description="Titre du document cité.")
    source_path: str
    category: str


class ChatMessageOut(BaseModel):
    session_id: uuid.UUID
    message_id: uuid.UUID = Field(description="À renvoyer à `/chat/feedback`.")
    answer: str
    status: Literal["answered", "insufficient", "refused", "safety", "redirect", "unavailable"] = Field(
        description="`answered` (réponse citée), `insufficient` (« je ne sais pas »), "
        "`refused` (hors portée ou tentative de détournement), `safety` (professionnel recommandé), "
        "`redirect` (prix ou stock : voir la fiche)."
    )
    sources: list[ChatSourceOut] = Field(description="Documents cités par la réponse.")
    grounded: bool = Field(description="`true` si la réponse s'appuie sur des documents cités.")


class ChatFeedbackIn(_Input):
    message_id: uuid.UUID
    helpful: bool = Field(description="`true` : utile; `false` : pas utile.")
