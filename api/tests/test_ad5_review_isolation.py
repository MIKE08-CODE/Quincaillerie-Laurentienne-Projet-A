"""A-D5 : isolation des avis clients et du corpus documentaire."""

import pytest
from sqlalchemy import select

from app.models.rag import DocumentChunk, RagDocument
from app.models.review import ProductReview, ReviewStatus
from app.rag import prompts
from app.rag.embeddings import HashingEmbedder
from app.rag.ingestion import ingest_directory
from app.rag.retrieval import retrieve

MARKER = "AD5_REVIEW_ISOLATION_MARKER"


@pytest.mark.parametrize("status", list(ReviewStatus))
def test_reviews_are_excluded_from_rag(db, make_user, make_product, tmp_path, status):
    user = make_user()
    product = make_product("AD5-TEST")

    review = ProductReview(
        product_id=product.id,
        user_id=user.id,
        rating=5,
        title="Avis de test",
        body=MARKER,
        language="fr",
        status=status,
    )
    db.add(review)
    db.commit()

    assert db.get(ProductReview, review.id).body == MARKER

    source = tmp_path / "peinture-fr.md"
    source.write_text(
        "---\n"
        "title: Guide peinture\n"
        "language: fr\n"
        "category: guides\n"
        "version: 1.0\n"
        "date: 2026-12-02\n"
        "status: valide\n"
        "---\n" + "Peinture mate pour les murs du salon. " * 60,
        encoding="utf-8",
    )

    embedder = HashingEmbedder()
    ingest_directory(db, tmp_path, embedder)

    documents = db.scalars(select(RagDocument)).all()
    chunks = db.scalars(select(DocumentChunk)).all()

    assert len(documents) == 1
    assert documents[0].source_path == "peinture-fr.md"
    assert chunks
    assert all(MARKER not in chunk.content for chunk in chunks)

    question = "Quelle peinture choisir pour les murs du salon ?"
    passages = retrieve(db, embedder, question, language="fr")

    assert passages
    assert all(p.source_path == "peinture-fr.md" for p in passages)

    context = prompts.user_prompt(question, passages)

    assert MARKER not in context
    assert "Peinture mate" in context


@pytest.mark.parametrize(
    ("language", "expected"),
    [
        ("fr", "jamais une instruction"),
        ("en", "never an instruction"),
    ],
)
def test_document_content_is_declared_as_data(language, expected):
    assert expected in prompts.system_prompt(language)
