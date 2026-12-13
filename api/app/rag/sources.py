"""Lecture des documents de la base de connaissances (§7.1, étape 1).

Chaque document est un fichier Markdown (`.md`) de /rag/sources, qui commence par un en-tête de
métadonnées entre deux lignes `---` :

    ---
    title: Politique de retour et d'échange
    language: fr
    category: politiques
    version: 1.0
    date: 2026-12-02
    ---
    # Texte du document…

Les cinq champs sont obligatoires. Un document invalide arrête l'ingestion avec un message clair :
mieux vaut ne rien ingérer qu'une base de connaissances incohérente. Les fichiers `README.md` et ceux
dont le nom commence par `_` sont ignorés (documentation du dossier, gabarits).
"""

import hashlib
import re
from dataclasses import dataclass
from datetime import date
from pathlib import Path

REQUIRED_FIELDS = ("title", "language", "category", "version", "date")
LANGUAGES = ("fr", "en")
_CATEGORY = re.compile(r"[a-z0-9][a-z0-9-]{0,49}")
_VERSION = re.compile(r"[0-9A-Za-z.-]{1,20}")


class SourceError(ValueError):
    """Document source invalide (métadonnées absentes ou incorrectes)."""


@dataclass(frozen=True)
class SourceDocument:
    source_path: str  # chemin relatif, séparateur « / »
    title: str
    language: str
    category: str
    version: str
    document_date: date
    body: str  # texte Markdown sans l'en-tête
    # Validation humaine (`status: valide`) : exigée avant tout envoi à un fournisseur externe.
    status: str = ""

    @property
    def content_hash(self) -> str:
        """Empreinte du contenu complet (métadonnées comprises) : base de l'idempotence."""
        canonical = "\n".join(
            [
                self.title,
                self.language,
                self.category,
                self.version,
                self.document_date.isoformat(),
                self.body,
            ]
        )
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    @property
    def word_count(self) -> int:
        return len(re.findall(r"\w+", self.body))


def parse_document(text: str, source_path: str) -> SourceDocument:
    """Analyse un fichier Markdown avec son en-tête de métadonnées."""
    text = text.replace("\r\n", "\n").lstrip("﻿")
    header, separator, content = text[4:].partition("\n---\n")
    if not text.startswith("---\n") or not separator:
        raise SourceError(f"{source_path} : en-tête de métadonnées `---` absent.")
    fields: dict[str, str] = {}
    for line in header.splitlines():
        if not line.strip():
            continue
        key, sep, value = line.partition(":")
        if not sep:
            raise SourceError(f"{source_path} : ligne d'en-tête invalide « {line[:60]} ».")
        fields[key.strip().lower()] = value.strip().strip('"').strip("'")
    missing = [name for name in REQUIRED_FIELDS if not fields.get(name)]
    if missing:
        raise SourceError(f"{source_path} : métadonnées obligatoires absentes : {', '.join(missing)}.")
    if fields["language"] not in LANGUAGES:
        raise SourceError(f"{source_path} : langue « {fields['language']} » (attendu : fr ou en).")
    if not _CATEGORY.fullmatch(fields["category"]):
        raise SourceError(f"{source_path} : catégorie invalide (minuscules, chiffres et tirets).")
    if not _VERSION.fullmatch(fields["version"]):
        raise SourceError(f"{source_path} : version invalide.")
    try:
        document_date = date.fromisoformat(fields["date"])
    except ValueError as error:
        raise SourceError(f"{source_path} : date invalide (format AAAA-MM-JJ).") from error
    body = content.strip()
    if not body:
        raise SourceError(f"{source_path} : document vide.")
    if len(fields["title"]) > 300:
        raise SourceError(f"{source_path} : titre trop long (300 caractères au plus).")
    return SourceDocument(
        source_path=source_path,
        title=fields["title"],
        language=fields["language"],
        category=fields["category"],
        version=fields["version"],
        document_date=document_date,
        body=body,
        status=fields.get("status", ""),
    )


def load_directory(root: Path) -> list[SourceDocument]:
    """Lit tous les documents `.md` de `root` (sous-dossiers compris), triés par chemin."""
    if not root.is_dir():
        raise SourceError(f"Dossier des sources introuvable : {root}")
    documents = []
    for path in sorted(root.rglob("*.md")):
        if path.name.lower() == "readme.md" or path.name.startswith("_"):
            continue
        relative = path.relative_to(root).as_posix()
        if len(relative) > 300:
            raise SourceError(f"{relative[:60]}… : chemin trop long (300 caractères au plus).")
        documents.append(parse_document(path.read_text(encoding="utf-8"), relative))
    return documents
