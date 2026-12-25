"""Turn retrieved evidence into stable source references."""

import re
from uuid import uuid4


def cite_sources(matches: list[dict]) -> list[dict]:
    numbers = {"SP": 0, "TL": 0}
    sources = []
    for row in matches:
        prefix = "SP" if row["kind"] == "product" else "TL"
        numbers[prefix] += 1
        sources.append({
            "documentId": str(row.get("document_id") or row.get("id") or uuid4()),
            "title": row["title"],
            "excerpt": (row.get("content") or row.get("excerpt") or "")[:240],
            "relevanceScore": row.get("score", 1.0),
            "url": row.get("source_url"),
            "imageUrl": row.get("image_url"),
            "citation": f"{prefix}{numbers[prefix]}",
        })
    return sources


def normalize_answer(text: str, sources: list[dict]) -> str:
    """Keep citations within this turn and render links from server evidence only."""
    allowed = {row["citation"] for row in sources}
    text = re.sub(r"!?\[([^\]\n]*)\]\([^\n)]*\)", r"\1", text)
    text = re.sub(r"https?://[^\s<>]+", "", text, flags=re.I)

    def citation(match: re.Match) -> str:
        label = match.group(1).upper()
        return f"[{label}]" if label in allowed else ""

    text = re.sub(r"\[((?:SP|TL)\d+)\]", citation, text, flags=re.I)
    return re.sub(r"(?m)^(\d+[.)])[ \t]*\r?\n[ \t]*(?=\S)", r"\1 ", text).strip()


def ordered_products(text: str, products: list[dict]) -> list[dict]:
    """Follow displayed headings for references like 'mẫu thứ 2', even if the model reordered results."""
    def key(value: str) -> str:
        return " ".join(re.sub(r"[*_()\[\]]", "", value).casefold().split())

    names = {key(item["name"]) for item in products}
    headings = {}
    for idx, line in enumerate(text.splitlines()):
        line = re.sub(r"^\s*(?:#{1,6}\s*)?(?:\d+[.)]|[-•])?\s*", "", line)
        line = re.sub(r"\[SP\d+\]", "", line, flags=re.I)
        ends = [m.start() for m in re.finditer(
            r"\s+[–—-]\s*|[–—:|]|\.(?=\s)|\s+(?=(?:\*{0,2}giá\b|\d[\d.,]*\s*(?:đ|₫|vnd)))", line, re.I)]
        for end in reversed([*ends, len(line)]):
            name = key(line[:end])
            if name in names:
                headings.setdefault(name, idx)
                break
    return sorted(products, key=lambda p: headings.get(key(p["name"]), len(text) + 1))
