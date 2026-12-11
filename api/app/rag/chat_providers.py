"""Générateurs de réponses (§7.1 étape 4; ADR-011).

- `GeminiChatProvider` (app/rag/gemini.py) : offre gratuite de Gemini, générateur retenu (ADR-015).
- `OpenAIChatProvider` : API `/chat/completions` d'OpenAI, facultatif, jamais activé par défaut.
- `ExtractiveProvider` : générateur LOCAL de développement, sans modèle de langage : il recopie le début
  du passage le plus pertinent avec sa citation. Il sert à faire fonctionner le widget sans clé; ce n'est
  PAS une génération et il ne doit jamais servir à évaluer la qualité du RAG.
"""

import json
import logging
import re
import urllib.error
import urllib.request
from typing import Protocol

from app.core.config import Settings, get_settings
from app.rag.embeddings import RagUnavailable

logger = logging.getLogger("app.rag")
TIMEOUT_SECONDS = 30


class GenerationError(RuntimeError):
    """Échec du générateur (réseau, quota, réponse invalide). Sans secret dans le message."""


class ChatProvider(Protocol):
    @property
    def name(self) -> str: ...

    def complete(self, system: str, user: str) -> str: ...


class OpenAIChatProvider:
    def __init__(self, api_key: str, base_url: str, model: str) -> None:
        self._api_key = api_key
        self._url = f"{base_url}/chat/completions"
        self._model = model

    @property
    def name(self) -> str:
        return f"openai:{self._model}"

    def complete(self, system: str, user: str) -> str:
        body = json.dumps(
            {
                "model": self._model,
                "temperature": 0.1,
                "max_tokens": 400,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            }
        ).encode()
        request = urllib.request.Request(  # noqa: S310 — URL https validée par la configuration
            self._url,
            data=body,
            method="POST",
            headers={"Authorization": f"Bearer {self._api_key}", "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310  # nosec B310
                payload = json.load(response)
        except urllib.error.HTTPError as error:
            logger.warning("rag.generation échec HTTP %s", error.code)
            raise GenerationError(f"Le générateur a répondu {error.code}.") from None
        except (urllib.error.URLError, TimeoutError, OSError):
            logger.warning("rag.generation fournisseur injoignable")
            raise GenerationError("Le générateur est injoignable.") from None
        try:
            return str(payload["choices"][0]["message"]["content"]).strip()
        except (KeyError, IndexError, TypeError):
            raise GenerationError("Réponse du générateur invalide.") from None


class ExtractiveProvider:
    """Développement seulement : début du passage [1], avec sa citation. Aucun modèle de langage."""

    name = "extractif-local"

    def complete(self, system: str, user: str) -> str:
        match = re.search(r'<passage id="1"[^>]*>\n(.*?)\n</passage>', user, re.S)
        if match is None:
            return "[INSUFFISANT]"
        text = re.sub(r"^#.*$", "", match.group(1), flags=re.M)
        sentences = re.split(r"(?<=[.!?])\s+", " ".join(text.split()))
        return " ".join(sentences[:2]).strip() + " [1]"


def get_chat_provider(settings: Settings | None = None) -> ChatProvider:
    settings = settings or get_settings()
    backend = settings.effective_rag_embedding_backend
    if backend == "gemini":
        from app.rag.gemini import GeminiChatProvider

        if settings.gemini_api_key is None:  # impossible : la configuration l'exige déjà
            raise RagUnavailable("GEMINI_API_KEY absente.")
        return GeminiChatProvider(settings.gemini_api_key.get_secret_value(), settings.gemini_chat_model)
    if backend == "openai":
        if settings.openai_api_key is None:  # impossible : la configuration l'exige déjà
            raise RagUnavailable("OPENAI_API_KEY absente.")
        return OpenAIChatProvider(
            settings.openai_api_key.get_secret_value(), settings.openai_base_url, settings.openai_chat_model
        )
    if backend == "hashing":
        return ExtractiveProvider()
    raise RagUnavailable("Le RAG n'est pas activé (RAG_EMBEDDING_BACKEND).")
