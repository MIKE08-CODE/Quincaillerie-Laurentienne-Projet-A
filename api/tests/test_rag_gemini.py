"""ADR-015 : fournisseur Gemini (offre gratuite) — aucun appel réel, serveur simulé.

Vérifie : 1536 dimensions et types de tâche, clé dans l'en-tête seulement, 429 / 5xx / délais traités
comme « indisponible » sans invention ni bascule, réessais bornés hors ligne, renseignements personnels
masqués avant l'envoi, refus du fournisseur respecté, configuration exigeant la clé.
"""

import json
import logging
import urllib.error
from io import BytesIO

import pytest
from pydantic import ValidationError

from app.api.v1.routers.chat import rag_embedder, rag_provider
from app.core.config import Settings
from app.main import app
from app.models.rag import EMBEDDING_DIMENSIONS
from app.rag import gemini
from app.rag.chat_providers import get_chat_provider
from app.rag.embeddings import HashingEmbedder, embed_query, get_embedder
from app.rag.prompts import REFUSAL_TOKEN
from tests.test_chat import knowledge  # noqa: F401 — fixture partagée

KEY = "AIza-cle-de-test-qq7"


class FakeResponse(BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def vector(i: int = 0) -> list[float]:
    values = [0.0] * EMBEDDING_DIMENSIONS
    values[i] = 3.0  # non normalisé : le client doit normaliser
    return values


def test_embedder_sends_task_types_dimensions_and_key_in_header(monkeypatch):
    seen = []

    def fake(request, timeout):
        seen.append((request.full_url, request.get_header("X-goog-api-key"), json.loads(request.data)))
        n = len(json.loads(request.data)["requests"])
        return FakeResponse(json.dumps({"embeddings": [{"values": vector(i)} for i in range(n)]}).encode())

    monkeypatch.setattr(gemini.urllib.request, "urlopen", fake)
    embedder = gemini.GeminiEmbedder(KEY, "gemini-embedding-001")
    docs = embedder.embed(["a", "b"])
    query = embed_query(embedder, "question")
    url, header, body = seen[0]
    assert url.endswith("/models/gemini-embedding-001:batchEmbedContents") and KEY not in url
    assert header == KEY
    assert body["requests"][0]["taskType"] == "RETRIEVAL_DOCUMENT"
    assert body["requests"][0]["outputDimensionality"] == EMBEDDING_DIMENSIONS == 1536
    assert seen[1][2]["requests"][0]["taskType"] == "RETRIEVAL_QUERY"
    assert docs[1][1] == pytest.approx(1.0) and query[0] == pytest.approx(1.0)  # normalisés
    assert embedder.model_name == "gemini:gemini-embedding-001:1536"


def test_wrong_dimension_is_rejected(monkeypatch):
    monkeypatch.setattr(
        gemini.urllib.request,
        "urlopen",
        lambda r, timeout: FakeResponse(json.dumps({"embeddings": [{"values": [1.0, 0.0]}]}).encode()),
    )
    with pytest.raises(gemini.EmbeddingError, match="dimension"):
        gemini.GeminiEmbedder(KEY, "m").embed(["a"])


@pytest.mark.parametrize("failure", [429, 500, 503, "timeout"])
def test_quota_and_outages_raise_unavailable_without_leaking_the_key(monkeypatch, caplog, failure):
    def fail(request, timeout):
        if failure == "timeout":
            raise TimeoutError()
        raise urllib.error.HTTPError(request.full_url, failure, "x", {}, BytesIO(b"{}"))

    monkeypatch.setattr(gemini.urllib.request, "urlopen", fail)
    with (
        caplog.at_level(logging.WARNING, logger="app.rag"),
        pytest.raises(gemini.ProviderUnavailable) as error,
    ):
        gemini.GeminiChatProvider(KEY, "gemini-3.6-flash").complete("s", "u")
    assert KEY not in str(error.value) and KEY not in caplog.text


def test_offline_ingestion_retries_429_a_bounded_number_of_times(monkeypatch):
    calls, waits = [], []

    def fail(request, timeout):
        calls.append(1)
        body = json.dumps({"error": {"details": [{"retryDelay": "7s"}]}}).encode()
        raise urllib.error.HTTPError(request.full_url, 429, "quota", {}, BytesIO(body))

    monkeypatch.setattr(gemini.urllib.request, "urlopen", fail)
    monkeypatch.setattr(gemini.time, "sleep", waits.append)
    with pytest.raises(gemini.ProviderUnavailable):
        gemini.GeminiEmbedder(KEY, "m").for_ingestion().embed(["a"])
    assert len(calls) == gemini.MAX_RETRIES + 1 and waits == [7.0] * gemini.MAX_RETRIES
    calls.clear()
    with pytest.raises(gemini.ProviderUnavailable):
        gemini.GeminiEmbedder(KEY, "m").embed(["a"])  # en ligne : aucun réessai
    assert len(calls) == 1


def test_generation_ignores_thoughts_and_respects_provider_refusals(monkeypatch):
    replies = iter(
        [
            {
                "candidates": [
                    {"content": {"parts": [{"text": "raisonnement", "thought": True}, {"text": "Oui [1]"}]}}
                ]
            },
            {"promptFeedback": {"blockReason": "SAFETY"}},
            {"candidates": [{"finishReason": "SAFETY", "content": {"parts": []}}]},
        ]
    )
    seen = []

    def fake(request, timeout):
        seen.append(json.loads(request.data))
        return FakeResponse(json.dumps(next(replies)).encode())

    monkeypatch.setattr(gemini.urllib.request, "urlopen", fake)
    provider = gemini.GeminiChatProvider(KEY, "gemini-3.6-flash")
    assert provider.complete("consigne", "question") == "Oui [1]"
    assert seen[0]["systemInstruction"]["parts"][0]["text"] == "consigne"
    assert provider.complete("s", "u") == REFUSAL_TOKEN
    assert provider.complete("s", "u") == REFUSAL_TOKEN


class RecordingProvider:
    name = "enregistreur"

    def __init__(self):
        self.prompts = []

    def complete(self, system, user):
        self.prompts.append(user)
        return "Retour accepté 30 jours [1]"


class BusyProvider:
    name = "gemini:occupe"

    def complete(self, system, user):
        raise gemini.ProviderUnavailable("Gemini indisponible (429).")


@pytest.fixture
def chat_with(request):
    def _use(provider):
        app.dependency_overrides[rag_embedder] = HashingEmbedder
        app.dependency_overrides[rag_provider] = lambda: provider
        return provider

    yield _use
    app.dependency_overrides.pop(rag_embedder, None)
    app.dependency_overrides.pop(rag_provider, None)


def test_personal_data_is_masked_before_reaching_the_provider(client, knowledge, chat_with):  # noqa: F811
    provider = chat_with(RecordingProvider())
    question = "Je suis marie@example.com, 450-555-0199 : puis-je retourner une perceuse ouverte?"
    response = client.post("/api/v1/chat/messages", json={"message": question, "language": "fr"})
    assert response.status_code == 200 and response.json()["status"] == "answered"
    sent = provider.prompts[0]
    assert "marie@example.com" not in sent and "450-555-0199" not in sent


def test_quota_exhaustion_is_reported_honestly(client, knowledge, chat_with):  # noqa: F811
    chat_with(BusyProvider())
    response = client.post(
        "/api/v1/chat/messages", json={"message": "Can I return an opened drill?", "language": "en"}
    )
    body = response.json()
    assert response.status_code == 200
    assert body["status"] == "unavailable" and body["sources"] == []
    assert "temporarily unavailable" in body["answer"]


def test_configuration_requires_the_key_and_never_falls_back_to_openai():
    base = {"app_env": "production", "secret_key": "x" * 64, "mfa_encryption_key": "y" * 44}
    with pytest.raises(ValidationError, match="GEMINI_API_KEY"):
        Settings(**base, rag_embedding_backend="gemini")
    settings = Settings(**base, rag_embedding_backend="gemini", gemini_api_key=KEY)
    assert get_chat_provider(settings).name == "gemini:gemini-3.6-flash"
    assert get_embedder(settings).model_name.startswith("gemini:")
    assert Settings(**base).effective_rag_embedding_backend == "disabled"  # rien d'actif par défaut
