"""A-ADM-05 (#204) : administration des documents de l'assistant."""

import pytest

from app.api.v1.routers.chat import rag_embedder
from app.main import app
from app.rag.embeddings import HashingEmbedder
from tests.conftest import auth_header, error_code

URL = "/api/v1/admin/rag/documents"


def markdown(status="valide", body="Les retours sont acceptés pendant 30 jours avec la preuve d'achat. " * 5):
    return (
        "---\ntitle: Retours\nlanguage: fr\ncategory: politiques\nversion: 1.1\ndate: 2026-12-11\n"
        f"status: {status}\n---\n# Retours\n\n{body}\n"
    )


@pytest.fixture
def hashing():
    app.dependency_overrides[rag_embedder] = HashingEmbedder
    yield
    app.dependency_overrides.pop(rag_embedder, None)


def put(client, headers, text, path="politiques/retours-fr.md"):
    return client.put(URL, headers=headers, json={"source_path": path, "markdown": text})


def test_admin_adds_updates_lists_and_removes_a_document(client, admin_headers, hashing):
    created = put(client, admin_headers, markdown())
    assert created.status_code == 200 and created.json()["outcome"] == "added"
    assert created.json()["document"]["chunk_count"] >= 1
    assert put(client, admin_headers, markdown()).json()["outcome"] == "unchanged"
    assert (
        put(client, admin_headers, markdown(body="Nouveau délai de retour : 30 jours. " * 8)).json()[
            "outcome"
        ]
        == "updated"
    )
    listed = client.get(URL, headers=admin_headers).json()
    assert [d["source_path"] for d in listed] == ["politiques/retours-fr.md"]
    assert client.delete(f"{URL}/{listed[0]['id']}", headers=admin_headers).status_code == 204
    assert client.get(URL, headers=admin_headers).json() == []


def test_invalid_documents_and_roles_are_refused(client, admin_headers, make_user, hashing):
    assert error_code(put(client, admin_headers, "pas d'en-tête " * 10)) == "rag_document_invalid"
    assert put(client, admin_headers, markdown(), path="../secret.md").status_code == 422
    assert error_code(put(client, admin_headers, markdown(), path="politiques/retours-en.md")) == (
        "rag_document_invalid"
    )
    manager = auth_header(make_user(__import__("app.models", fromlist=["UserRole"]).UserRole.MANAGER))
    assert client.get(URL, headers=manager).status_code == 403


def test_external_provider_requires_validated_and_clean_documents(
    client, admin_headers, hashing, monkeypatch
):
    from types import SimpleNamespace

    from app.api.v1.routers import admin_rag

    monkeypatch.setattr(
        admin_rag, "get_settings", lambda: SimpleNamespace(effective_rag_embedding_backend="gemini")
    )
    draft = put(client, admin_headers, markdown(status="brouillon-a-valider"))
    assert error_code(draft) == "rag_document_not_validated"
    sensitive = put(
        client, admin_headers, markdown(body="Contactez Mme Julie Tremblay au 450-555-0199. " * 3)
    )
    assert error_code(sensitive) == "rag_document_sensitive"
    assert "nom de personne" in sensitive.json()["detail"]["message"]


def test_admin_logs_internal_document_ids(client, admin_headers, hashing, caplog):
    path = "politiques/journal-test-fr.md"
    with caplog.at_level("INFO"):
        created = put(client, admin_headers, markdown(), path=path)
        assert created.status_code == 200
        document_id = created.json()["document"]["id"]
        assert client.delete(f"{URL}/{document_id}", headers=admin_headers).status_code == 204

    messages = [
        record.getMessage()
        for record in caplog.records
        if record.getMessage().startswith("rag.admin document ")
    ]
    assert len(messages) == 2
    assert all(document_id in message for message in messages)
    assert all(path not in message for message in messages)
