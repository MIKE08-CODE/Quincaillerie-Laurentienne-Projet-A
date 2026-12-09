"""Découpage des documents en fragments (§7.1, étape 2 : « environ 300 à 800 jetons avec chevauchement »).

Les jetons sont ESTIMÉS sans dépendance externe : un mot ou un signe de ponctuation compte pour un
jeton. Les tokeniseurs des modèles (BPE) en comptent un peu plus en français; l'estimation reste dans le
bon ordre de grandeur pour respecter la fourchette demandée.

Règles :
- on regroupe des paragraphes entiers jusqu'à environ `target` jetons, sans dépasser `max_tokens`;
- un paragraphe trop long est coupé en fenêtres de mots;
- chaque fragment reprend la fin du précédent (`overlap` jetons) pour ne pas couper une idée en deux;
- un dernier fragment trop court est fusionné avec le précédent si la taille maximale le permet.
"""

import re
from dataclasses import dataclass

_TOKEN = re.compile(r"\w+|[^\w\s]", re.UNICODE)

MIN_TOKENS = 300
TARGET_TOKENS = 500
MAX_TOKENS = 800
OVERLAP_TOKENS = 60


def estimate_tokens(text: str) -> int:
    return len(_TOKEN.findall(text))


@dataclass(frozen=True)
class Chunk:
    index: int
    content: str
    token_count: int


def _split_long_paragraph(paragraph: str, max_tokens: int) -> list[str]:
    """Coupe un paragraphe trop long en morceaux de mots d'au plus `max_tokens` jetons estimés."""
    words = paragraph.split()
    pieces, current = [], []
    for word in words:
        if current and estimate_tokens(" ".join([*current, word])) > max_tokens:
            pieces.append(" ".join(current))
            current = []
        current.append(word)
    if current:
        pieces.append(" ".join(current))
    return pieces


def _tail(text: str, tokens: int) -> str:
    """Fin du texte d'environ `tokens` jetons, en mots entiers (chevauchement)."""
    words = text.split()
    tail: list[str] = []
    for word in reversed(words):
        if estimate_tokens(" ".join([word, *tail])) > tokens:
            break
        tail.insert(0, word)
    return " ".join(tail)


def split_into_chunks(
    text: str,
    *,
    target: int = TARGET_TOKENS,
    max_tokens: int = MAX_TOKENS,
    min_tokens: int = MIN_TOKENS,
    overlap: int = OVERLAP_TOKENS,
) -> list[Chunk]:
    if not (0 <= overlap < min_tokens <= target <= max_tokens):
        raise ValueError("Paramètres de découpage incohérents.")
    paragraphs: list[str] = []
    for block in re.split(r"\n\s*\n", text.strip()):
        block = block.strip()
        if not block:
            continue
        if estimate_tokens(block) > max_tokens - overlap:
            paragraphs.extend(_split_long_paragraph(block, max_tokens - overlap))
        else:
            paragraphs.append(block)

    raw: list[str] = []
    current: list[str] = []
    for paragraph in paragraphs:
        candidate = "\n\n".join([*current, paragraph])
        if current and (
            estimate_tokens(candidate) > max_tokens or estimate_tokens("\n\n".join(current)) >= target
        ):
            raw.append("\n\n".join(current))
            overlap_text = _tail(raw[-1], overlap)
            current = [overlap_text] if overlap_text else []
        current.append(paragraph)
    if current:
        last = "\n\n".join(current)
        # Dernier fragment trop court : fusionné avec le précédent si la taille le permet.
        if raw and estimate_tokens(last) < min_tokens:
            tail_only = "\n\n".join(current[1:]) if len(current) > 1 else last
            merged = raw[-1] + "\n\n" + tail_only
            if estimate_tokens(merged) <= max_tokens:
                raw[-1] = merged
            else:
                raw.append(last)
        else:
            raw.append(last)

    return [
        Chunk(index=i, content=content, token_count=estimate_tokens(content)) for i, content in enumerate(raw)
    ]
