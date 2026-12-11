"""Vectorisation des fragments et des questions (§7.1, étapes 2 et 3; ADR-011).

- `OpenAIEmbedder` : API `/embeddings` d'OpenAI (clé fournie, §4.1). Seul choix sémantique : obligatoire
  en production. La clé n'apparaît jamais dans une erreur ni dans un journal.
- `HashingEmbedder` : vectoriseur LOCAL et déterministe (mots normalisés, hachés dans 1536 dimensions).
  Sans réseau ni coût : sert au développement et aux tests. Il ne capte que les mots en commun, pas le
  sens : la configuration l'interdit en production.

Tous les vecteurs ont `EMBEDDING_DIMENSIONS` composantes et sont normalisés (norme 1).
"""

import hashlib
import json
import logging
import math
import re
import unicodedata
import urllib.error
import urllib.request
from typing import Protocol

from app.core.config import Settings, get_settings
from app.models.rag import EMBEDDING_DIMENSIONS

logger = logging.getLogger("app.rag")

_WORD = re.compile(r"[a-z0-9]+")
BATCH_SIZE = 64  # textes par appel à l'API
TIMEOUT_SECONDS = 30


class RagUnavailable(RuntimeError):
    """Le RAG n'est pas activé (aucun fournisseur d'embeddings configuré)."""


class EmbeddingError(RuntimeError):
    """Échec du fournisseur d'embeddings (réseau, quota, réponse invalide). Sans secret dans le message."""


class Embedder(Protocol):
    @property
    def model_name(self) -> str: ...

    def embed(self, texts: list[str]) -> list[list[float]]: ...


def _normalize(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(x * x for x in vector))
    return [x / norm for x in vector] if norm else vector


def _words(text: str) -> list[str]:
    ascii_text = unicodedata.normalize("NFKD", text.lower()).encode("ascii", "ignore").decode()
    return [w for w in _WORD.findall(ascii_text) if len(w) > 1]


class HashingEmbedder:
    """Sac de mots haché (« feature hashing ») : déterministe, local, non sémantique."""

    model_name = f"hashing-v1-{EMBEDDING_DIMENSIONS}"

    def embed(self, texts: list[str]) -> list[list[float]]:
        vectors = []
        for text in texts:
            vector = [0.0] * EMBEDDING_DIMENSIONS
            for word in _words(text):
                digest = hashlib.sha256(word.encode()).digest()
                bucket = int.from_bytes(digest[:4], "big") % EMBEDDING_DIMENSIONS
                vector[bucket] += 1.0 if digest[4] % 2 == 0 else -1.0
            if not any(vector):
                vector[0] = 1.0  # texte sans mot : vecteur valide (la distance cosinus exige une norme > 0)
            vectors.append(_normalize(vector))
        return vectors


class OpenAIEmbedder:
    def __init__(self, api_key: str, base_url: str, model: str) -> None:
        self._api_key = api_key
        self._url = f"{base_url}/embeddings"
        self._model = model

    @property
    def model_name(self) -> str:
        return f"openai:{self._model}:{EMBEDDING_DIMENSIONS}"

    def embed(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), BATCH_SIZE):
            vectors.extend(self._call(texts[start : start + BATCH_SIZE]))
        return vectors

    def _call(self, batch: list[str]) -> list[list[float]]:
        body = json.dumps({"model": self._model, "input": batch, "dimensions": EMBEDDING_DIMENSIONS}).encode()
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
            logger.warning("rag.embeddings échec HTTP %s", error.code)
            raise EmbeddingError(f"Le fournisseur d'embeddings a répondu {error.code}.") from None
        except (urllib.error.URLError, TimeoutError, OSError):
            logger.warning("rag.embeddings fournisseur injoignable")
            raise EmbeddingError("Le fournisseur d'embeddings est injoignable.") from None
        try:
            # Certains fournisseurs compatibles (Gemini) omettent `index` quand il vaut 0 :
            # la position dans la réponse sert alors d'index.
            items = list(enumerate(payload["data"]))
            data = [item for _, item in sorted(items, key=lambda pair: int(pair[1].get("index", pair[0])))]
            vectors = [[float(x) for x in item["embedding"]] for item in data]
        except (KeyError, TypeError, ValueError):
            raise EmbeddingError("Réponse du fournisseur d'embeddings invalide.") from None
        if len(vectors) != len(batch) or any(len(v) != EMBEDDING_DIMENSIONS for v in vectors):
            raise EmbeddingError("Réponse du fournisseur d'embeddings invalide (nombre ou dimension).")
        return [_normalize(v) for v in vectors]


def embed_query(embedder: Embedder, text: str) -> list[float]:
    """Vecteur d'une QUESTION : type de tâche dédié quand le fournisseur le distingue (Gemini)."""
    query = getattr(embedder, "embed_query", None)
    return query(text) if callable(query) else embedder.embed([text])[0]


def get_embedder(settings: Settings | None = None) -> Embedder:
    settings = settings or get_settings()
    backend = settings.effective_rag_embedding_backend
    if backend == "hashing":
        return HashingEmbedder()
    if backend == "gemini":
        from app.rag.gemini import GeminiEmbedder

        if settings.gemini_api_key is None:  # impossible : la configuration l'exige déjà
            raise RagUnavailable("GEMINI_API_KEY absente.")
        return GeminiEmbedder(settings.gemini_api_key.get_secret_value(), settings.gemini_embedding_model)
    if backend == "openai":
        if settings.openai_api_key is None:  # impossible : la configuration l'exige déjà
            raise RagUnavailable("OPENAI_API_KEY absente.")
        return OpenAIEmbedder(
            settings.openai_api_key.get_secret_value(),
            settings.openai_base_url,
            settings.openai_embedding_model,
        )
    raise RagUnavailable("Le RAG n'est pas activé (RAG_EMBEDDING_BACKEND).")
