"""RAG v1 (#94, §7.1 étapes 2 et 3) : sources, découpage, ingestion idempotente, récupération top-k.

Aucun appel réseau : le vectoriseur local `HashingEmbedder` remplace OpenAI. Il rapproche les textes qui
partagent des mots, ce qui suffit à vérifier le classement de la recherche cosinus.
"""

import json
import logging
import urllib.error
from datetime import date
from io import BytesIO
from pathlib import Path

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.models.rag import EMBEDDING_DIMENSIONS, DocumentChunk, RagDocument
from app.rag import embeddings
from app.rag.chunking import MAX_TOKENS, MIN_TOKENS, estimate_tokens, split_into_chunks
from app.rag.embeddings import EmbeddingError, HashingEmbedder, OpenAIEmbedder
from app.rag.ingest import main as ingest_main
from app.rag.ingestion import ingest_directory
from app.rag.retrieval import retrieve
from app.rag.sources import SourceError, load_directory, parse_document

EMBEDDER = HashingEmbedder()


def write_doc(
    root: Path, name: str, *, title: str, body: str, language="fr", category="politiques", version="1.0"
):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        f"---\ntitle: {title}\nlanguage: {language}\ncategory: {category}\nversion: {version}\n"
        f"date: 2026-12-02\n---\n{body}\n",
        encoding="utf-8",
    )
    return path


def paragraphs(theme: str, count: int, words: int = 60) -> str:
    """Texte de `count` paragraphes d'environ `words` mots, tous centrés sur `theme`."""
    return "\n\n".join(
        " ".join(f"{theme} détail{i}-{j}" if j % 5 == 0 else theme for j in range(words))
        for i in range(count)
    )


@pytest.fixture
def sources(tmp_path: Path) -> Path:
    write_doc(
        tmp_path,
        "politiques/retours-fr.md",
        title="Politique de retour",
        body="Retour remboursement perceuse ouverte trente jours facture. " * 30,
    )
    write_doc(
        tmp_path,
        "guides/ancrages-en.md",
        title="Choosing wall anchors",
        language="en",
        category="guides",
        body="Drywall anchor toggle bolt mirror stud weight kilograms. " * 30,
    )
    write_doc(
        tmp_path,
        "guides/peinture-fr.md",
        title="Choisir le fini de peinture",
        category="guides",
        body="Peinture fini mat satiné lustré cuisine salle de bain lavable. " * 30,
    )
    (tmp_path / "README.md").write_text("Documentation du dossier : ignorée.", encoding="utf-8")
    (tmp_path / "_gabarit.md").write_text("Gabarit : ignoré.", encoding="utf-8")
    return tmp_path


# ---------------------------------------------------------------------------
# Sources et métadonnées
# ---------------------------------------------------------------------------
def test_parse_document_reads_all_metadata():
    doc = parse_document(
        "---\ntitle: Garantie\nlanguage: fr\ncategory: politiques\nversion: 1.2\ndate: 2026-12-01\n"
        "---\n# Garantie\n\nTexte.",
        "politiques/garantie-fr.md",
    )
    assert (doc.title, doc.language, doc.category, doc.version) == ("Garantie", "fr", "politiques", "1.2")
    assert doc.document_date == date(2026, 12, 1)
    assert doc.body.startswith("# Garantie")
    assert len(doc.content_hash) == 64


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("# Sans en-tête", "en-tête"),
        ("---\ntitle: T\nlanguage: fr\ncategory: x\nversion: 1\n---\nTexte", "date"),
        ("---\ntitle: T\nlanguage: es\ncategory: x\nversion: 1\ndate: 2026-12-01\n---\nTexte", "langue"),
        (
            "---\ntitle: T\nlanguage: fr\ncategory: Pas Bon\nversion: 1\ndate: 2026-12-01\n---\nTexte",
            "catégorie",
        ),
        ("---\ntitle: T\nlanguage: fr\ncategory: x\nversion: 1\ndate: 01/12/2026\n---\nTexte", "date"),
        ("---\ntitle: T\nlanguage: fr\ncategory: x\nversion: 1\ndate: 2026-12-01\n---\n   ", "vide"),
    ],
)
def test_invalid_documents_are_rejected(text, message):
    with pytest.raises(SourceError, match=message):
        parse_document(text, "x.md")


def test_load_directory_skips_readme_and_templates(sources):
    paths = [doc.source_path for doc in load_directory(sources)]
    assert paths == ["guides/ancrages-en.md", "guides/peinture-fr.md", "politiques/retours-fr.md"]


# ---------------------------------------------------------------------------
# Découpage : environ 300 à 800 jetons, avec chevauchement
# ---------------------------------------------------------------------------
def test_long_document_chunks_stay_between_300_and_800_tokens():
    chunks = split_into_chunks(paragraphs("ancrage", 40))
    assert len(chunks) > 3
    assert all(MIN_TOKENS <= c.token_count <= MAX_TOKENS for c in chunks)
    assert [c.index for c in chunks] == list(range(len(chunks)))


def test_consecutive_chunks_overlap():
    chunks = split_into_chunks(paragraphs("perceuse", 30))
    for previous, current in zip(chunks, chunks[1:], strict=False):
        tail_words = previous.content.split()[-10:]
        assert " ".join(tail_words) in current.content


def test_very_long_paragraph_is_split():
    chunks = split_into_chunks(" ".join(["mot"] * 3000))
    assert len(chunks) >= 4
    assert all(c.token_count <= MAX_TOKENS for c in chunks)


def test_short_document_gives_a_single_chunk():
    chunks = split_into_chunks("Heures d'ouverture : du lundi au samedi.")
    assert len(chunks) == 1 and chunks[0].token_count == estimate_tokens(chunks[0].content)


# ---------------------------------------------------------------------------
# Ingestion idempotente
# ---------------------------------------------------------------------------
def counts(db: Session) -> tuple[int, int]:
    return db.scalar(select(func.count(RagDocument.id))), db.scalar(select(func.count(DocumentChunk.id)))


def test_ingestion_stores_documents_chunks_and_vectors(db, sources):
    report = ingest_directory(db, sources, EMBEDDER)
    assert sorted(report.added) == [
        "guides/ancrages-en.md",
        "guides/peinture-fr.md",
        "politiques/retours-fr.md",
    ]
    documents, chunks = counts(db)
    assert documents == 3 and chunks == report.chunks_written >= 3
    chunk = db.scalars(select(DocumentChunk)).first()
    assert len(chunk.embedding) == EMBEDDING_DIMENSIONS
    assert (
        db.scalar(text("SELECT vector_dims(embedding) FROM document_chunks LIMIT 1")) == EMBEDDING_DIMENSIONS
    )


def test_reingesting_the_same_sources_changes_nothing(db, sources):
    ingest_directory(db, sources, EMBEDDER)
    before = {(c.id, c.content) for c in db.scalars(select(DocumentChunk))}
    report = ingest_directory(db, sources, EMBEDDER)
    assert not report.changed and len(report.unchanged) == 3 and report.chunks_written == 0
    assert {(c.id, c.content) for c in db.scalars(select(DocumentChunk))} == before


def test_modified_document_is_reingested_and_removed_one_is_deleted(db, sources):
    ingest_directory(db, sources, EMBEDDER)
    write_doc(
        sources,
        "politiques/retours-fr.md",
        title="Politique de retour",
        body="Nouveau texte. " * 50,
        version="1.1",
    )
    (sources / "guides" / "peinture-fr.md").unlink()

    report = ingest_directory(db, sources, EMBEDDER)

    assert report.updated == ["politiques/retours-fr.md"]
    assert report.removed == ["guides/peinture-fr.md"]
    assert report.unchanged == ["guides/ancrages-en.md"]
    db.expire_all()
    retours = db.scalars(
        select(RagDocument).where(RagDocument.source_path == "politiques/retours-fr.md")
    ).one()
    assert retours.version == "1.1"
    assert all(
        "Nouveau texte" in c.content
        for c in db.scalars(select(DocumentChunk).where(DocumentChunk.document_id == retours.id))
    )
    assert counts(db)[0] == 2


def test_invalid_document_writes_nothing(db, sources):
    ingest_directory(db, sources, EMBEDDER)
    before = counts(db)
    (sources / "casse.md").write_text("sans en-tête", encoding="utf-8")
    with pytest.raises(SourceError):
        ingest_directory(db, sources, EMBEDDER)
    assert counts(db) == before


def test_provider_failure_rolls_back_everything(db, sources):
    class Broken:
        model_name = "panne"

        def embed(self, texts):
            raise EmbeddingError("Le fournisseur d'embeddings est injoignable.")

    ingest_directory(db, sources, EMBEDDER)
    before = counts(db)
    with pytest.raises(EmbeddingError):
        ingest_directory(db, sources, Broken())  # changement de modèle → tout serait réingéré
    assert counts(db) == before


# ---------------------------------------------------------------------------
# Récupération top-k
# ---------------------------------------------------------------------------
def test_most_relevant_document_comes_first(db, sources):
    ingest_directory(db, sources, EMBEDDER)
    results = retrieve(db, EMBEDDER, "Which anchor for a mirror on drywall?", k=3)
    assert results[0].source_path == "guides/ancrages-en.md"
    assert results[0].title == "Choosing wall anchors"
    assert results[0].score > results[-1].score


def test_top_k_limits_the_number_of_chunks(db, sources):
    ingest_directory(db, sources, EMBEDDER)
    assert len(retrieve(db, EMBEDDER, "peinture", k=1)) == 1
    with pytest.raises(ValueError):
        retrieve(db, EMBEDDER, "peinture", k=21)


def test_language_and_category_filters(db, sources):
    ingest_directory(db, sources, EMBEDDER)
    assert {r.language for r in retrieve(db, EMBEDDER, "anchor drywall", k=10, language="fr")} == {"fr"}
    assert {r.category for r in retrieve(db, EMBEDDER, "retour perceuse", k=10, category="guides")} == {
        "guides"
    }


def test_chunks_from_another_embedding_model_are_ignored(db, sources):
    ingest_directory(db, sources, EMBEDDER)

    class Other(HashingEmbedder):
        model_name = "autre-modele"

    assert retrieve(db, Other(), "retour perceuse") == []


def test_retrieval_logs_duration_but_never_the_question(db, sources, caplog):
    ingest_directory(db, sources, EMBEDDER)
    with caplog.at_level(logging.INFO, logger="app.rag"):
        retrieve(
            db,
            EMBEDDER,
            "Mon courriel est marie@example.com, puis-je retourner ma perceuse ?",
            category="filtre\ntexte non journalisé",
        )
    logged = " ".join(record.getMessage() for record in caplog.records)
    assert "recherche_ms=" in logged
    assert "marie@example.com" not in logged and "perceuse" not in logged
    assert "texte non journalisé" not in logged


def test_hnsw_cosine_index_exists(db):
    definition = db.scalar(
        text("SELECT indexdef FROM pg_indexes WHERE indexname = 'ix_document_chunks_embedding_hnsw'")
    )
    assert "hnsw" in definition and "vector_cosine_ops" in definition


# ---------------------------------------------------------------------------
# Fournisseur OpenAI (simulé : aucun appel réseau)
# ---------------------------------------------------------------------------
class FakeResponse(BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_openai_embedder_sends_model_and_dimensions(monkeypatch):
    seen = {}

    def fake_urlopen(request, timeout):
        seen["url"], seen["auth"], seen["body"] = (
            request.full_url,
            request.get_header("Authorization"),
            json.loads(request.data),
        )
        data = [
            {"index": i, "embedding": [1.0] + [0.0] * (EMBEDDING_DIMENSIONS - 1)}
            for i in range(len(seen["body"]["input"]))
        ]
        return FakeResponse(json.dumps({"data": data}).encode())

    monkeypatch.setattr(embeddings.urllib.request, "urlopen", fake_urlopen)
    vectors = OpenAIEmbedder("cle-de-test", "https://api.example.test/v1", "text-embedding-3-small").embed(
        ["a", "b"]
    )
    assert seen["url"] == "https://api.example.test/v1/embeddings"
    assert seen["auth"] == "Bearer cle-de-test"
    assert seen["body"] == {
        "model": "text-embedding-3-small",
        "input": ["a", "b"],
        "dimensions": EMBEDDING_DIMENSIONS,
    }
    assert len(vectors) == 2 and vectors[0][0] == pytest.approx(1.0)


def test_openai_embedder_accepts_missing_zero_index(monkeypatch):
    """Gemini (API compatible) omet `index` quand il vaut 0 : l'ordre est conservé."""
    first = [1.0] + [0.0] * (EMBEDDING_DIMENSIONS - 1)
    second = [0.0, 1.0] + [0.0] * (EMBEDDING_DIMENSIONS - 2)
    payload = {"data": [{"embedding": first}, {"index": 1, "embedding": second}]}
    monkeypatch.setattr(
        embeddings.urllib.request,
        "urlopen",
        lambda request, timeout: FakeResponse(json.dumps(payload).encode()),
    )
    vectors = OpenAIEmbedder("k", "https://api.example.test/v1", "m").embed(["a", "b"])
    assert vectors[0][0] == pytest.approx(1.0)
    assert vectors[1][1] == pytest.approx(1.0)


def test_openai_errors_never_contain_the_key(monkeypatch, caplog):
    def fail(request, timeout):
        raise urllib.error.HTTPError(request.full_url, 401, "Unauthorized", {}, None)

    monkeypatch.setattr(embeddings.urllib.request, "urlopen", fail)
    with caplog.at_level(logging.WARNING, logger="app.rag"), pytest.raises(EmbeddingError) as error:
        OpenAIEmbedder("sk-secret-zz9", "https://api.example.test/v1", "m").embed(["a"])
    assert "sk-secret-zz9" not in str(error.value)
    assert "sk-secret-zz9" not in caplog.text


def test_openai_invalid_dimensions_are_rejected(monkeypatch):
    monkeypatch.setattr(
        embeddings.urllib.request,
        "urlopen",
        lambda request, timeout: FakeResponse(
            json.dumps({"data": [{"index": 0, "embedding": [1.0, 0.0]}]}).encode()
        ),
    )
    with pytest.raises(EmbeddingError, match="dimension"):
        OpenAIEmbedder("k", "https://api.example.test/v1", "m").embed(["a"])


# ---------------------------------------------------------------------------
# Commande d'ingestion
# ---------------------------------------------------------------------------
def test_cli_check_validates_without_writing(db, sources, capsys):
    assert ingest_main(["--sources", str(sources), "--check"]) == 0
    assert "3 document(s)" in capsys.readouterr().out
    assert counts(db) == (0, 0)


def test_cli_ingests_then_is_idempotent(db, sources, capsys):
    assert ingest_main(["--sources", str(sources)]) == 0
    assert ingest_main(["--sources", str(sources)]) == 0
    assert "inchangés : 3" in capsys.readouterr().out


def test_cli_rejects_invalid_sources(tmp_path, capsys):
    (tmp_path / "casse.md").write_text("sans en-tête", encoding="utf-8")
    assert ingest_main(["--sources", str(tmp_path), "--check"]) == 2
    assert "Refusé" in capsys.readouterr().err


def test_large_unclosed_header_is_rejected():
    malformed = "---\n" + "title: Document\n" * 12000
    with pytest.raises(SourceError):
        parse_document(malformed, "guides/test-fr.md")


def test_markdown_body_preserves_separators_and_crlf():
    body = "# Document\n\nPremier paragraphe.\n\n---\n\nSecond paragraphe."
    source = (
        "---\ntitle: Document\nlanguage: fr\ncategory: guides\n"
        "version: 1.0\ndate: 2026-12-11\nstatus: valide\n---\n" + body
    )
    doc = parse_document(source.replace("\n", "\r\n"), "guides/test-fr.md")
    assert doc.body == body
    assert doc.status == "valide"
