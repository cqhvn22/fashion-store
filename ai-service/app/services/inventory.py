"""Resolve product references locally and verify stock via Catalog's public API."""

from __future__ import annotations

import re
from uuid import UUID

import httpx
from fastapi import HTTPException

from app.core.db import connection
from app.core.settings import CATALOG_SERVICE_URL
from app.services.products import _requested_color, _requested_size, match_variants, normalize_search


def is_inventory_inquiry(text: str) -> bool:
    """Detect if user is inquiring about stock, availability, or variant quantity."""
    q = text.lower()
    patterns = [
        r"\bcòn\s+(?:bao\s+nhiêu|mấy|nhiều|hàng|không|k|chiếc|cái|áo|quần|size|màu)\b",
        r"\b(?:tồn\s+kho|kiểm\s+tra\s+kho|check\s+kho|hết\s+hàng|còn\s+hàng|có\s+sẵn)\b",
        r"\b(?:số\s+lượng\s+còn|trong\s+kho\s+còn|kho\s+còn)\b",
        r"\b(?:sp\d+|sản\s+phẩm\s+\d+|mẫu\s+\d+)\s+còn\b",
        r"\bcòn\s+(?:size|cỡ|màu)\s+[a-z0-9]+\b",
    ]
    return any(re.search(pat, q) for pat in patterns) or any(
        term in q for term in (
            "còn bao nhiêu", "tồn kho", "còn hàng", "còn không", "hết hàng",
            "còn mấy cái", "còn mấy chiếc", "trong kho còn", "kho còn bao nhiêu",
            "còn size", "còn màu"
        )
    )


def extract_product_ref_index(text: str) -> int | None:
    """Extract SP index from text like 'sp1', 'sp 2', 'sản phẩm 1', 'mẫu 1' (0-indexed)."""
    q = text.lower()
    m = re.search(r"\b(?:(?:sp|sản\s*phẩm|mẫu)\s*(?:(?:thứ|số)\s*)?|(?:cái|áo|quần)\s*(?:thứ|số)\s*)(\d+)\b", q)
    if m:
        try:
            return int(m.group(1)) - 1
        except ValueError:
            pass
    return None


def resolve_product_for_inventory(question: str, conversation_id: UUID) -> str | None:
    position = extract_product_ref_index(question)
    reference_only = re.search(r"\b(?:mẫu này|mẫu đó|áo này|áo đó|cái này|sản phẩm này)\b",
                               question, re.I)
    with connection() as db:
        if position is not None or reference_only:
            rows = db.execute(
                """
                SELECT s.product_id
                FROM chat_message_product_suggestions s
                WHERE s.message_id = (
                    SELECT m.id FROM chat_messages m
                    WHERE m.conversation_id=%s AND m.role='ASSISTANT'
                      AND EXISTS (SELECT 1 FROM chat_message_product_suggestions r WHERE r.message_id=m.id)
                    ORDER BY m.created_at DESC, m.id DESC LIMIT 1
                )
                ORDER BY s.position
                """, (conversation_id,),
            ).fetchall()
            if position is None:
                return str(rows[0]["product_id"]) if len(rows) == 1 else None
            return str(rows[position]["product_id"]) if 0 <= position < len(rows) else None

        rows = db.execute(
            "SELECT source_id,name,slug FROM product_documents WHERE source='catalog'"
        ).fetchall()
    normalized = normalize_search(question)
    codes = set(re.findall(r"\b(?:[a-z]\.\d+\.\d+|\d{4,5})\b", normalized))
    choices = []
    for row in rows:
        name, slug = normalize_search(row["name"]), normalize_search(row["slug"])
        if name in normalized or slug in normalized:
            choices.append((len(name), row["source_id"]))
        elif codes.intersection(re.findall(r"\b(?:[a-z]\.\d+\.\d+|\d{4,5})\b", name)):
            choices.append((0, row["source_id"]))
    choices.sort(reverse=True)
    if not choices or (len(choices) > 1 and choices[0][0] == choices[1][0]):
        return None
    return str(choices[0][1])


def query_live_inventory(product_id: str, question: str) -> dict | None:
    try:
        with httpx.Client(timeout=5) as client:
            response = client.get(f"{CATALOG_SERVICE_URL}/api/v1/products/{UUID(product_id)}")
            if response.status_code == 404:
                return None
            response.raise_for_status()
            product = response.json()["data"]
        variants = product["variants"]
        color = _requested_color(question, [{"colors": [v["color"] for v in variants]}])
        size = _requested_size(question)
        matched = match_variants(variants, size=size, color=color)
        available = [v for v in matched if int(v.get("stockQuantity") or 0) > 0]
        cheapest = min(available or matched, key=lambda v: int(v["price"]), default=None)
        return {
            "source": "catalog",
            "id": product["id"], "source_id": product["id"],
            "name": product["name"], "slug": product["slug"],
            "product_url": f"/products/{product['slug']}",
            "image_url": (product.get("images") or [{}])[0].get("url"),
            "price": int(cheapest["price"]) if cheapest else None,
            "original_price": cheapest.get("compareAtPrice") if cheapest else None,
            "total_stock": sum(int(v["stockQuantity"]) for v in available),
            "matched_variants": sorted(available, key=lambda v: int(v["price"]))[:8],
            "colors": list(dict.fromkeys(v["color"] for v in available)),
            "sizes": list(dict.fromkeys(v["size"] for v in available)),
            "scope": " / ".join(part for part in (color, size) if part) or "toàn bộ biến thể",
            "score": 1.0,
        }
    except (httpx.HTTPError, KeyError, ValueError, TypeError) as error:
        raise HTTPException(status_code=503, detail="Chưa kiểm tra được tồn kho hiện tại. Vui lòng thử lại.") from error
