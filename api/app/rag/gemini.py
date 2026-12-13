"""Fournisseur Google Gemini (offre gratuite de l'API Gemini Developer) pour le RAG — ADR-015.

- `GeminiEmbedder` : `gemini-embedding-001` par `batchEmbedContents`, 1536 dimensions (colonne
  `vector(1536)` et index HNSW inchangés), normalisées ici (le modèle ne normalise que la sortie 3072).
  Type de tâche distinct pour les documents (`RETRIEVAL_DOCUMENT`) et les questions (`RETRIEVAL_QUERY`).
- `GeminiChatProvider` : `generateContent` avec consigne système séparée, température basse.

Robustesse et budget nul (§6.3) :
- la clé n'est envoyée que dans l'en-tête `x-goog-api-key`, jamais dans l'URL ni les journaux;
- 429 (quota), 5xx et délais → `ProviderUnavailable` : le chat répond « indisponible », sans inventer;
- seule l'ingestion (hors ligne) réessaie un 429, au plus `MAX_RETRIES` fois et en respectant le délai
  demandé, plafonné; aucune bascule vers un autre fournisseur, payant ou non.
"""

import json
import logging
import time
import urllib.error
import urllib.request

from app.models.rag import EMBEDDING_DIMENSIONS
from app.rag.chat_providers import GenerationError
from app.rag.embeddings import EmbeddingError, _normalize

logger = logging.getLogger("app.rag")
BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
TIMEOUT_SECONDS = 30
BATCH_SIZE = 100  # maximum de batchEmbedContents
MAX_RETRIES = 3
MAX_WAIT_SECONDS = 60


class ProviderUnavailable(EmbeddingError, GenerationError):
    """Quota atteint (429), service indisponible (5xx) ou délai dépassé : réessayer plus tard."""


def _retry_delay(error: urllib.error.HTTPError) -> float:
    header = error.headers.get("Retry-After") if error.headers else None
    if header and header.strip().isdigit():
        return float(header)
    try:
        for detail in json.loads(error.read() or b"{}").get("error", {}).get("details", []):
            delay = str(detail.get("retryDelay", ""))
            if delay.endswith("s"):
                return float(delay[:-1])
    except (ValueError, AttributeError):
        pass
    return 10.0


def _post(api_key: str, path: str, body: dict, *, retries: int) -> dict:
    data = json.dumps(body).encode()
    for attempt in range(retries + 1):
        request = urllib.request.Request(  # noqa: S310 — hôte https fixe de Google
            f"{BASE_URL}/{path}",
            data=data,
            method="POST",
            headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310  # nosec B310
                return json.load(response)
        except urllib.error.HTTPError as error:
            logger.warning("rag.gemini échec HTTP %s (%s)", error.code, path.split(":")[-1])
            if error.code == 429 and attempt < retries:
                time.sleep(min(_retry_delay(error), MAX_WAIT_SECONDS))
                continue
            if error.code == 429 or error.code >= 500:
                raise ProviderUnavailable(f"Gemini indisponible ({error.code}).") from None
            raise ProviderUnavailable(f"Gemini a refusé la requête ({error.code}).") from None
        except (urllib.error.URLError, TimeoutError, OSError):
            logger.warning("rag.gemini injoignable")
            raise ProviderUnavailable("Gemini est injoignable.") from None
    raise ProviderUnavailable("Gemini indisponible.")  # pragma: no cover — boucle épuisée


class GeminiEmbedder:
    def __init__(self, api_key: str, model: str, *, retries: int = 0) -> None:
        self._api_key = api_key
        self._model = model
        self._retries = retries

    @property
    def model_name(self) -> str:
        return f"gemini:{self._model}:{EMBEDDING_DIMENSIONS}"

    def for_ingestion(self) -> "GeminiEmbedder":
        """Même modèle, avec réessais bornés sur 429 (traitement hors ligne)."""
        return GeminiEmbedder(self._api_key, self._model, retries=MAX_RETRIES)

    def embed(self, texts: list[str], task: str = "RETRIEVAL_DOCUMENT") -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), BATCH_SIZE):
            vectors.extend(self._call(texts[start : start + BATCH_SIZE], task))
        return vectors

    def embed_query(self, text: str) -> list[float]:
        return self.embed([text], task="RETRIEVAL_QUERY")[0]

    def _call(self, batch: list[str], task: str) -> list[list[float]]:
        body = {
            "requests": [
                {
                    "model": f"models/{self._model}",
                    "content": {"parts": [{"text": text}]},
                    "taskType": task,
                    "outputDimensionality": EMBEDDING_DIMENSIONS,
                }
                for text in batch
            ]
        }
        payload = _post(
            self._api_key, f"models/{self._model}:batchEmbedContents", body, retries=self._retries
        )
        try:
            vectors = [[float(x) for x in item["values"]] for item in payload["embeddings"]]
        except (KeyError, TypeError, ValueError):
            raise EmbeddingError("Réponse de Gemini invalide (embeddings).") from None
        if len(vectors) != len(batch) or any(len(v) != EMBEDDING_DIMENSIONS for v in vectors):
            raise EmbeddingError("Réponse de Gemini invalide (nombre ou dimension).")
        return [_normalize(v) for v in vectors]


class GeminiChatProvider:
    def __init__(self, api_key: str, model: str) -> None:
        self._api_key = api_key
        self._model = model

    @property
    def name(self) -> str:
        return f"gemini:{self._model}"

    def complete(self, system: str, user: str) -> str:
        from app.rag.prompts import REFUSAL_TOKEN

        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {"temperature": 0.1, "maxOutputTokens": 1024},
        }
        payload = _post(self._api_key, f"models/{self._model}:generateContent", body, retries=0)
        if (payload.get("promptFeedback") or {}).get("blockReason"):
            return (
                REFUSAL_TOKEN  # bloqué par les filtres de sécurité du fournisseur : refus, jamais d'invention
            )
        try:
            candidate = payload["candidates"][0]
            parts = candidate.get("content", {}).get("parts", [])
        except (KeyError, IndexError, TypeError):
            raise GenerationError("Réponse de Gemini invalide.") from None
        if candidate.get("finishReason") in ("SAFETY", "RECITATION", "PROHIBITED_CONTENT", "BLOCKLIST"):
            return REFUSAL_TOKEN
        # Modèles « à réflexion » : les parties de raisonnement ne font pas partie de la réponse.
        text = "".join(str(p.get("text", "")) for p in parts if not p.get("thought"))
        if not text.strip():
            raise GenerationError("Réponse de Gemini vide.")
        return text.strip()
