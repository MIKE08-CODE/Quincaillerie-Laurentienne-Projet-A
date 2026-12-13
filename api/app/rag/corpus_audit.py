"""Audit du corpus avant tout envoi à un fournisseur d'IA externe (ADR-015, Loi 25).

Le masquage des questions ne suffit pas : les DOCUMENTS partent aussi chez le fournisseur lors de la
vectorisation et dans les invites. Cet audit refuse :
- un document non validé par une personne (`status: valide`);
- tout renseignement personnel ou confidentiel détecté : courriel, téléphone, carte (Luhn), NAS, code
  postal, adresse civique, nom précédé d'une civilité ou d'une fonction, identifiant client ou commande,
  UUID, adresse IP, secret ou clé (Stripe, Google, OpenAI, mots de passe, clés privées), mention
  « confidentiel / interne ».

Les coordonnées PUBLIQUES de l'entreprise (adresse et téléphone d'un magasin) peuvent être permises,
expression par expression, dans `rag/audit-autorisations.txt` : décision humaine, versionnée et relue.

    python -m app.rag.corpus_audit [--sources ../rag/sources]   → code 0 seulement si tout est conforme
"""

import argparse
import re
import sys
from dataclasses import dataclass
from pathlib import Path

from app.rag.sources import SourceError, load_directory

ROOT = Path(__file__).resolve().parents[3]
DEFAULT_SOURCES = ROOT / "rag" / "sources"
ALLOWLIST = ROOT / "rag" / "audit-autorisations.txt"
VALIDATED = "valide"

_CIVILITY = r"(?:M\.|Mme|Mlle|Mr\.?|Mrs\.?|Ms\.?|Dr\.?|Me)"
_NAME = r"[A-ZÀ-Ý][a-zà-ÿ'-]+(?:\s+[A-ZÀ-Ý][a-zà-ÿ'-]+)+"
RULES: list[tuple[str, re.Pattern[str]]] = [
    ("courriel", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")),
    ("téléphone", re.compile(r"(?:\+?1[ .-]?)?\(?\b\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b")),
    ("carte de paiement", re.compile(r"\b(?:\d[ -]?){13,19}\b")),
    ("NAS", re.compile(r"\b\d{3}[ -]\d{3}[ -]\d{3}\b")),
    (
        "code postal",
        re.compile(r"\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b", re.I),
    ),
    (
        "adresse civique",
        re.compile(
            r"\b\d{1,5},?\s+(?:rue|boulevard|boul\.?|avenue|av\.|chemin|ch\.|rang|route|montée|place|"
            r"street|st\.|road|rd\.|drive|dr\.)\b",
            re.I,
        ),
    ),
    ("nom de personne", re.compile(rf"\b{_CIVILITY}\s+{_NAME}")),
    (
        "nom de personne",
        re.compile(
            rf"\b(?i:client|cliente|employé|employée|commis|gérant|gérante|responsable|contact|customer|"
            rf"employee|clerk|manager)\s*:?\s+{_NAME}"
        ),
    ),
    (
        "identifiant client ou commande",
        re.compile(r"\b(?:QL-[A-Z0-9]{8}|client\s*(?:n[o°º]|#)\s*\d+)\b", re.I),
    ),
    ("UUID", re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I)),
    ("adresse IP", re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")),
    (
        "secret",
        re.compile(
            r"(?:AIza[0-9A-Za-z_-]{20,}|sk[-_](?:test|live|proj)?[-_]?[0-9A-Za-z]{16,}|pk_(?:test|live)_\w+|"
            r"whsec_\w+|-----BEGIN [A-Z ]*PRIVATE KEY|://[^/\s:]+:[^@\s]+@)"
        ),
    ),
    (
        "secret",
        re.compile(r"\b(?:password|mot de passe|passwd|api[_ -]?key|token|secret)\s*[:=]\s*\S{4,}", re.I),
    ),
    (
        "mention confidentielle",
        # Marqueurs de classification (pas un conseil au client comme « gardez votre code confidentiel »).
        re.compile(
            r"(?:\b(?i:document|information|donnée|note)s?\s+(?i:confidentiel\w*)|\bCONFIDENTIEL\b|"
            r"\bCONFIDENTIAL\b|(?i:\busage interne\b|\binterne seulement\b|\binternal only\b|"
            r"\bne pas diffuser\b))"
        ),
    ),
]


@dataclass(frozen=True)
class Finding:
    source_path: str
    line: int
    rule: str
    excerpt: str


def _luhn(digits: str) -> bool:
    total, double = 0, False
    for char in reversed(digits):
        n = int(char)
        if double:
            n = n * 2 - 9 if n > 4 else n * 2
        total, double = total + n, not double
    return total % 10 == 0


def load_allowlist(path: Path = ALLOWLIST) -> set[str]:
    if not path.exists():
        return set()
    return {
        line.strip()
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.startswith("#")
    }


def scan_text(source_path: str, text: str, allowed: set[str]) -> list[Finding]:
    findings = []
    for number, line in enumerate(text.splitlines(), start=1):
        for rule, pattern in RULES:
            for match in pattern.finditer(line):
                value = match.group(0)
                if rule == "carte de paiement":
                    digits = re.sub(r"\D", "", value)
                    if not (13 <= len(digits) <= 19 and _luhn(digits)):
                        continue
                if any(value in item or item in line for item in allowed if item):
                    continue
                findings.append(Finding(source_path, number, rule, value[:60]))
    return findings


def audit(root: Path, allowed: set[str] | None = None) -> tuple[list[str], list[Finding]]:
    """Renvoie (documents non validés, constats sensibles)."""
    allowed = load_allowlist() if allowed is None else allowed
    documents = load_directory(root)
    unvalidated = [doc.source_path for doc in documents if doc.status != VALIDATED]
    findings: list[Finding] = []
    for doc in documents:
        findings.extend(scan_text(doc.source_path, f"{doc.title}\n{doc.body}", allowed))
    return unvalidated, findings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Audit du corpus avant envoi à un fournisseur d'IA externe.")
    parser.add_argument("--sources", type=Path, default=DEFAULT_SOURCES)
    args = parser.parse_args(argv)
    try:
        unvalidated, findings = audit(args.sources)
    except SourceError as error:
        print(f"Refusé : {error}", file=sys.stderr)
        return 2
    for path in unvalidated:
        print(f"NON VALIDÉ  {path}")
    for f in findings:
        print(f"SENSIBLE    {f.source_path}:{f.line}  [{f.rule}]  {f.excerpt}")
    ok = not unvalidated and not findings
    print(
        "Conforme : envoi au fournisseur externe permis."
        if ok
        else f"Non conforme : {len(unvalidated)} document(s) non validé(s), "
        f"{len(findings)} constat(s) sensible(s)."
    )
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
