"""Contrôle automatique de la base de connaissances du RAG (#95, §7.1 étape 1, A.9.1, A.9.2, §7.2).

Usage (depuis la racine du dépôt) : python rag/scripts/check_sources.py [--sources rag/sources]

Vérifie, sans dépendance externe :
- au moins 25 documents, en français ET en anglais, au moins 15 000 mots au total (§7.1);
- l'en-tête de métadonnées complet de chaque document (titre, langue, catégorie, version, date, statut);
- les quatre catégories exigées par A.9.1 (politiques, guides d'achat, installation et sécurité, fiches);
- la structure : un titre de niveau 1, au moins deux sections, une section « Références »;
- l'absence de prix en dollars et de quantités en stock (A.9.2) et de courriels personnels (§7.2);
- une version dans chaque langue pour chaque document (même nom de fichier, suffixe -fr / -en).
Code de sortie 0 si tout est conforme, 1 sinon (utilisable en CI).
"""

import argparse
import re
import sys
from datetime import date
from pathlib import Path

MIN_DOCUMENTS = 25
MIN_WORDS = 15_000
REQUIRED = ("title", "language", "category", "version", "date", "status")
CATEGORIES = {"politiques", "guides-achat", "installation-securite", "fiches-techniques"}
STATUSES = {"brouillon-a-valider", "valide"}
REFERENCES = {"fr": "## Références", "en": "## References"}

PRICE = re.compile(r"(\d[\d\s.,]*\s?\$|\$\s?\d)")
STOCK = re.compile(r"\b(\d+\s+(unités|units)\s+(en stock|in stock)|en stock\s*:\s*\d|in stock\s*:\s*\d)", re.I)
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
ALLOWED_EMAIL_DOMAIN = "quincaillerie-laurentienne.example"


def parse(path: Path) -> tuple[dict[str, str], str]:
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    match = re.match(r"---\n(.*?)\n---\n(.*)\Z", text, re.S)
    if not match:
        raise ValueError("en-tête de métadonnées `---` absent")
    fields = {}
    for line in match.group(1).splitlines():
        key, _, value = line.partition(":")
        fields[key.strip().lower()] = value.strip()
    return fields, match.group(2).strip()


def check(root: Path) -> list[str]:
    problems: list[str] = []
    files = sorted(p for p in root.rglob("*.md") if p.name.lower() != "readme.md" and not p.name.startswith("_"))
    words_total, languages, categories, stems = 0, set(), set(), {}
    for path in files:
        rel = path.relative_to(root).as_posix()
        try:
            fields, body = parse(path)
        except ValueError as error:
            problems.append(f"{rel} : {error}")
            continue
        missing = [k for k in REQUIRED if not fields.get(k)]
        if missing:
            problems.append(f"{rel} : métadonnées absentes : {', '.join(missing)}")
            continue
        lang = fields["language"]
        if lang not in ("fr", "en"):
            problems.append(f"{rel} : langue {lang!r}")
            continue
        if not rel.endswith(f"-{lang}.md"):
            problems.append(f"{rel} : le nom doit se terminer par -{lang}.md")
        if fields["category"] not in CATEGORIES or not rel.startswith(fields["category"] + "/"):
            problems.append(f"{rel} : catégorie {fields['category']!r} absente de A.9.1 ou dossier différent")
        if fields["status"] not in STATUSES:
            problems.append(f"{rel} : statut {fields['status']!r} (attendu : {', '.join(sorted(STATUSES))})")
        try:
            date.fromisoformat(fields["date"])
        except ValueError:
            problems.append(f"{rel} : date invalide")
        if not body.startswith("# "):
            problems.append(f"{rel} : le document doit commencer par un titre de niveau 1")
        if len(re.findall(r"^## ", body, re.M)) < 3:
            problems.append(f"{rel} : au moins deux sections et une section de références sont attendues")
        if REFERENCES[lang] not in body:
            problems.append(f"{rel} : section « {REFERENCES[lang]} » absente")
        if PRICE.search(body):
            problems.append(f"{rel} : montant en dollars interdit (A.9.2) : {PRICE.search(body).group(0)!r}")
        if STOCK.search(body):
            problems.append(f"{rel} : quantité en stock interdite (A.9.2)")
        for email in EMAIL.findall(body):
            if not email.endswith("@" + ALLOWED_EMAIL_DOMAIN):
                problems.append(f"{rel} : adresse courriel non fictive {email!r} (§7.2)")
        words = len(re.findall(r"\w+", body))
        if words < 250:
            problems.append(f"{rel} : document trop court ({words} mots)")
        words_total += words
        languages.add(lang)
        categories.add(fields["category"])
        stems.setdefault(rel.rsplit("-", 1)[0], set()).add(lang)

    for stem, langs in sorted(stems.items()):
        if langs != {"fr", "en"}:
            problems.append(f"{stem} : version manquante en {', '.join(sorted({'fr', 'en'} - langs))}")
    if len(files) < MIN_DOCUMENTS:
        problems.append(f"{len(files)} documents (au moins {MIN_DOCUMENTS} exigés)")
    if words_total < MIN_WORDS:
        problems.append(f"{words_total} mots (au moins {MIN_WORDS} exigés)")
    if languages != {"fr", "en"}:
        problems.append("le français et l'anglais doivent être présents")
    for category in sorted(CATEGORIES - categories):
        problems.append(f"catégorie {category!r} absente (A.9.1)")

    by_category = {c: sum(1 for p in files if p.relative_to(root).as_posix().startswith(c + "/")) for c in CATEGORIES}
    print(f"{len(files)} documents · {words_total} mots · langues : {', '.join(sorted(languages)) or '-'}")
    print("Par catégorie : " + ", ".join(f"{c} {n}" for c, n in sorted(by_category.items())))
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--sources", type=Path, default=Path(__file__).resolve().parents[1] / "sources")
    args = parser.parse_args(argv)
    problems = check(args.sources)
    if problems:
        print("NON CONFORME :\n  " + "\n  ".join(problems))
        return 1
    print("Base de connaissances conforme aux contrôles automatiques (la validation humaine reste à faire).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
