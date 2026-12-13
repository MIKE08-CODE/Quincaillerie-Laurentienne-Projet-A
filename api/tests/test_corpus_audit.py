"""ADR-015 : aucun document non validé ni aucune donnée sensible n'est envoyé au fournisseur d'IA."""

import pytest

from app.rag import corpus_audit, ingest


def write(root, name, body, status="valide"):
    path = root / "politiques" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "---\ntitle: T\nlanguage: fr\ncategory: politiques\nversion: 1.0\ndate: 2026-12-02\n"
        f"status: {status}\n---\n"
        f"{body}\n",
        encoding="utf-8",
    )


@pytest.mark.parametrize(
    ("text", "rule"),
    [
        ("Écrire à marie.gagnon@example.com", "courriel"),
        ("Appelez le 450 555 0199", "téléphone"),
        ("Carte 4242 4242 4242 4242", "carte de paiement"),
        ("Livrer au 12, rue des Érables", "adresse civique"),
        ("Code postal J7Z 5T3", "code postal"),
        ("Demandez à Mme Julie Tremblay", "nom de personne"),
        ("Gérant : Marc Lavoie", "nom de personne"),
        ("Commande QL-AB12CD34 du client", "identifiant client ou commande"),
        ("clé AIzaSyD-ExempleDeCleTresLongue123456", "secret"),
        ("mot de passe = Hiver2026!", "secret"),
        ("DOCUMENT CONFIDENTIEL — usage interne", "mention confidentielle"),
        ("Serveur 10.0.0.12", "adresse IP"),
    ],
)
def test_sensitive_data_is_detected(text, rule):
    assert rule in {f.rule for f in corpus_audit.scan_text("x.md", text, set())}


def test_ordinary_advice_and_allowed_public_details_pass():
    assert (
        corpus_audit.scan_text("x.md", "Gardez votre code QR confidentiel. Retour sous 30 jours.", set())
        == []
    )
    allowed = {"1200, boulevard du Curé-Labelle"}
    assert corpus_audit.scan_text("x.md", "Adresse : 1200, boulevard du Curé-Labelle", allowed) == []


def test_unvalidated_or_sensitive_corpus_blocks_external_ingestion(tmp_path, monkeypatch, capsys):
    write(tmp_path, "a.md", "Retours acceptés 30 jours.", status="brouillon-a-valider")
    write(tmp_path, "b.md", "Contact : Mme Julie Tremblay")
    unvalidated, findings = corpus_audit.audit(tmp_path, allowed=set())
    assert unvalidated == ["politiques/a.md"] and findings[0].rule == "nom de personne"

    monkeypatch.setenv("RAG_EMBEDDING_BACKEND", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "cle-de-test")
    from app.core.config import get_settings

    get_settings.cache_clear()
    try:
        assert ingest.main(["--sources", str(tmp_path)]) == 2  # refusé AVANT tout appel au fournisseur
    finally:
        monkeypatch.delenv("RAG_EMBEDDING_BACKEND")
        monkeypatch.delenv("GEMINI_API_KEY")
        get_settings.cache_clear()
    assert "non validé" in capsys.readouterr().err
