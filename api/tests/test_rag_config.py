"""Configuration du RAG (#94, ADR-011) : fournisseur d'embeddings, garde-fous de production, aucun secret."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.rag.embeddings import HashingEmbedder, OpenAIEmbedder, RagUnavailable, get_embedder

BASE = {
    "database_url": "postgresql+psycopg://x:y@localhost/z",
    "mfa_encryption_key": "k",
    "secret_key": "x" * 40,
}
PROD = {**BASE, "app_env": "production", "cors_origins": "https://exemple.test"}


def test_defaults_hashing_in_development_and_disabled_in_production():
    assert Settings(**BASE).effective_rag_embedding_backend == "hashing"
    assert Settings(**PROD).effective_rag_embedding_backend == "disabled"
    assert isinstance(get_embedder(Settings(**BASE)), HashingEmbedder)
    with pytest.raises(RagUnavailable):
        get_embedder(Settings(**PROD))


def test_hashing_is_forbidden_in_production():
    with pytest.raises(ValidationError, match="hashing interdit en production"):
        Settings(**PROD, rag_embedding_backend="hashing")


def test_openai_requires_a_key():
    with pytest.raises(ValidationError, match="OPENAI_API_KEY est obligatoire"):
        Settings(**BASE, rag_embedding_backend="openai")


@pytest.mark.parametrize("url", ["http://api.openai.com/v1", "https://api.openai.com/v1?x=1", "ftp://x"])
def test_openai_base_url_must_be_plain_https(url):
    with pytest.raises(ValidationError, match="OPENAI_BASE_URL"):
        Settings(**BASE, rag_embedding_backend="openai", openai_api_key="cle", openai_base_url=url)


def test_openai_configuration_builds_the_embedder():
    settings = Settings(
        **PROD,
        rag_embedding_backend="openai",
        openai_api_key="sk-fictive",
        openai_base_url="https://api.openai.com/v1/",
    )
    embedder = get_embedder(settings)
    assert isinstance(embedder, OpenAIEmbedder)
    assert embedder.model_name == "openai:text-embedding-3-small:1536"


def test_configuration_errors_never_echo_the_openai_key():
    with pytest.raises(ValidationError) as error:
        Settings(
            **BASE, rag_embedding_backend="openai", openai_api_key="sk-SECRET-zz9", openai_base_url="http://x"
        )
    assert "sk-SECRET-zz9" not in str(error.value)
    assert "input_value" not in str(error.value)


@pytest.mark.parametrize("k", [0, 21])
def test_top_k_is_bounded(k):
    with pytest.raises(ValidationError):
        Settings(**BASE, rag_top_k=k)
