"""Incremental product RAG index from the live Catalog service."""

from __future__ import annotations

import hashlib
import json
import logging
import math
import re
import threading
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from uuid import UUID, uuid5, NAMESPACE_URL

import httpx

from app.core.db import connection
from app.core.settings import AI_EMBEDDING_MODEL, CATALOG_SERVICE_URL, INTERNAL_API_KEY
from app.services.model import embed

EMBEDDING_INDEX_ID = f"{AI_EMBEDDING_MODEL}:ollama-v1"
logger = logging.getLogger(__name__)

_lock = threading.Lock()
sync_status: dict = {"catalog": None, "last_sync": None,
                     "started_at": None, "running": False, "queued": False, "error": None}


def document_text(item: dict) -> str:
    lines = [f"Sản phẩm: {item['name']}", f"Danh mục: {item['category']}",
             f"Giá: {item['price']:,} VNĐ"]
    if item.get("original_price") and item["original_price"] > item["price"]:
        lines.append(f"Giá gốc: {item['original_price']:,} VNĐ")
    if item.get("colors"):
        lines.append("Màu: " + ", ".join(item["colors"]))
    if item.get("sizes"):
        lines.append("Kích cỡ: " + ", ".join(item["sizes"]))
    if item.get("material"):
        lines.append("Chất liệu ghi trong dữ liệu: " + item["material"])
    if item.get("description"):
        lines.append("Mô tả: " + item["description"][:800])
    if item.get("in_stock") is False:
        lines.append("Tình trạng: hết hàng")
    else:
        lines.append("Tình trạng: còn hàng")
    return "\n".join(lines)


def replace_source(source: str, records: list[dict]) -> dict:
    if source != "catalog":
        raise ValueError("Unsupported source")
    if any(record.get("source") != source for record in records):
        raise ValueError("Source mismatch")
    ids = [str(record["source_id"]) for record in records]
    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate source ID")
    with connection() as db:
        rows = db.execute("SELECT source_id,content_hash,embedding_model FROM product_documents WHERE source=%s",
                          (source,)).fetchall()
    previous = {row["source_id"]: row for row in rows}
    changed = []
    for record in records:
        content = document_text(record)
        digest = hashlib.sha256(json.dumps({**record, "content": content},
                                           ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()
        old = previous.get(record["source_id"])
        if not old or old["content_hash"] != digest or old["embedding_model"] != EMBEDDING_INDEX_ID:
            changed.append((record, content, digest))
    embeddings = []
    for start in range(0, len(changed), 12):
        batch = changed[start:start + 12]
        vectors = embed([content for _, content, _ in batch],
                        keep_alive="2m")
        if len(vectors) != len(batch):
            raise ValueError("Embedding count mismatch")
        embeddings.extend(vectors)
    # Publish the complete snapshot, including removals, in one transaction.
    with connection() as db:
        for (item, content, digest), vector in zip(changed, embeddings, strict=True):
            db.execute(
                "INSERT INTO product_documents "
                "(id,source,source_id,slug,name,category,price,original_price,colors,sizes,"
                "material,image_url,product_url,in_stock,content,content_hash,embedding_model,embedding) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) "
                "ON CONFLICT (source,source_id) DO UPDATE SET "
                "slug=EXCLUDED.slug,name=EXCLUDED.name,category=EXCLUDED.category,"
                "price=EXCLUDED.price,original_price=EXCLUDED.original_price,"
                "colors=EXCLUDED.colors,sizes=EXCLUDED.sizes,material=EXCLUDED.material,"
                "image_url=EXCLUDED.image_url,product_url=EXCLUDED.product_url,"
                "in_stock=EXCLUDED.in_stock,content=EXCLUDED.content,"
                "content_hash=EXCLUDED.content_hash,embedding_model=EXCLUDED.embedding_model,"
                "embedding=EXCLUDED.embedding,updated_at=now()",
                (uuid5(NAMESPACE_URL, f"fashion-rag:{source}:{item['source_id']}"),
                 source, item["source_id"], item["slug"], item["name"], item["category"],
                 item["price"], item.get("original_price"), item.get("colors", []),
                 item.get("sizes", []), item.get("material"), item.get("image_url"),
                 item.get("product_url"), item.get("in_stock"), content, digest,
                 EMBEDDING_INDEX_ID, vector))
        db.execute("DELETE FROM product_documents WHERE source=%s AND NOT (source_id = ANY(%s))",
                   (source, ids))
    return {"total": len(records), "indexed": len(changed),
            "deleted": len(set(previous) - set(ids))}


def catalog_records() -> list[dict]:
    if not INTERNAL_API_KEY:
        raise RuntimeError("INTERNAL_API_KEY is not configured")
    result = []
    expected_total = None
    with httpx.Client(timeout=30) as client:
        page = 1
        while True:
            response = client.get(f"{CATALOG_SERVICE_URL}/api/v1/internal/ai-products",
                                  params={"page": page, "limit": 100},
                                  headers={"X-Internal-Key": INTERNAL_API_KEY})
            response.raise_for_status()
            data = response.json()["data"]
            total = int(data["totalElements"])
            if expected_total is not None and total != expected_total:
                raise ValueError("Danh mục thay đổi giữa lúc đồng bộ")
            expected_total = total
            for item in data["content"]:
                result.append({
                    "source": "catalog", "source_id": str(item["id"]), "slug": item["slug"],
                    "name": item["name"], "category": item["category"],
                    "price": int(item["price"]), "original_price": item.get("originalPrice"),
                    "colors": item.get("colors") or [], "sizes": item.get("sizes") or [],
                    "material": None, "description": item.get("description") or None,
                    "image_url": item.get("imageUrl"),
                    "product_url": f"/products/{item['slug']}",
                    "in_stock": item.get("inStock"),
                })
            if data["last"]:
                break
            if not data["content"] or len(result) >= expected_total:
                raise ValueError("Phân trang Catalog không nhất quán")
            page += 1
    if len(result) != expected_total:
        raise ValueError("Catalog chưa trả đủ dữ liệu để đồng bộ")
    return result


def catalog_product_count() -> tuple[int, bool]:
    """Count visible active products in Catalog; use the last index if it is offline."""
    if INTERNAL_API_KEY:
        try:
            with httpx.Client(timeout=6) as client:
                response = client.get(
                    f"{CATALOG_SERVICE_URL}/api/v1/internal/ai-products",
                    params={"page": 1, "limit": 1},
                    headers={"X-Internal-Key": INTERNAL_API_KEY},
                )
                response.raise_for_status()
                return int(response.json()["data"]["totalElements"]), True
        except (httpx.HTTPError, KeyError, TypeError, ValueError):
            pass
    with connection() as db:
        row = db.execute(
            "SELECT count(*) AS total FROM product_documents WHERE source='catalog'"
        ).fetchone()
    return int(row["total"]), False


def sync_all() -> dict:
    if not _lock.acquire(blocking=False):
        return {**sync_status, "busy": True}
    try:
        sync_status["queued"] = False
        sync_status["running"] = True
        sync_status["started_at"] = datetime.now(timezone.utc).isoformat()
        try:
            sync_status["catalog"] = replace_source("catalog", catalog_records())
        except Exception as error:
            sync_status["error"] = ("Không kết nối được mô hình tạo vector. Kiểm tra Ollama và chạy "
                                    "scripts/setup/start-ollama-rag.ps1. Hệ thống sẽ tự thử lại."
                                    if "Embedding model unavailable" in str(error) else f"catalog: {error}")
        else:
            sync_status["last_sync"] = datetime.now(timezone.utc).isoformat()
            sync_status["error"] = None
        return dict(sync_status)
    finally:
        sync_status["running"] = False
        _lock.release()


def _budget(question: str, *, for_filter: bool = False) -> int | None:
    match = re.search(
        r"\b(dưới|không quá|tối đa|budget|ngân sách|tầm|khoảng|có|giá)?\s*"
        r"(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(triệu|tr|nghìn|ngàn|k|đ|vnd|vnđ)\b"
        r"|\b(dưới|không quá|tối đa|budget|ngân sách|tầm|khoảng|có|giá)\s*(\d[\d.,]*\d)\b",
        question.lower())
    if not match:
        return None
    op, value, unit, plain_op, plain = match.groups()
    operator, raw = op or plain_op, value or plain
    if not unit and (operator in {"có", "giá", "tầm", "khoảng"} and len(raw) < 5):
        return None
    if len(raw) > 15:
        return None
    if unit in (None, "đ", "vnd", "vnđ") and re.fullmatch(r"\d{1,3}(?:[.,]\d{3})+", raw):
        amount = int(raw.replace(".", "").replace(",", ""))
    else:
        if raw.count(".") + raw.count(",") > 1:
            return None
        value = float(raw.replace(",", "."))
        amount = int(value * (1_000_000 if unit in {"triệu", "tr"} else 1000 if unit in {"nghìn", "ngàn", "k"} else 1))
    return amount - (1 if for_filter and operator == "dưới" else 0)


def _requested_size(question: str) -> str | None:
    match = re.search(r"\b(?:size|cỡ)\s*(4XL|3XL|2XL|XL|XS|S|M|L|2[8-9]|3[0-9]|4[0-5])\b",
                      question, re.I)
    return match.group(1).upper() if match else None


def _requested_color(question: str, rows: list[dict]) -> str | None:
    match = re.search(r"\bmàu\s+([^,.;!?]+)", question.casefold())
    if not match:
        short = re.search(r"^(?:(?:thế|vậy|còn|lấy|mình|tôi|muốn|thích|đổi|sang)\s+)*(đen|trắng|xanh|đỏ|be|xám|nâu)\b", question.casefold())
        return short.group(1) if short else None
    if not match.group(1).strip() or match.group(1).split()[0] in {"gì", "nào", "sắc"}:
        return None
    requested = re.split(
        r"\s+(?:size|cỡ|dưới|trên|không|còn|tầm|giá|tối đa|để|cho|với|và|có|nào|thì|đi|nhé|nha|ạ|được|không|ko)\b",
        match.group(1).strip(), maxsplit=1,
    )[0]
    colors = {color.casefold() for row in rows for color in row.get("colors", [])}
    for color in colors:
        if normalize_search(requested) == normalize_search(color):
            return color
    return requested


def _requested_types(question: str) -> list[str]:
    return [kind for kind in ("áo", "quần", "giày", "dép", "túi", "balo", "mũ", "tất", "dây lưng")
            if re.search(rf"\b{re.escape(kind)}\b", question.casefold())]


def normalize_search(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text.casefold().replace("đ", "d"))
    return "".join(char for char in folded if not unicodedata.combining(char))


def matches_style(question: str, name: str) -> bool:
    """Category and campaign labels alone cannot establish a garment's style."""
    query, title = normalize_search(question), normalize_search(name)
    for style in (r"da bong|bong da|football|soccer", r"polo", r"so mi", r"hoodie", r"ao khoac|jaket|jacket",
                  r"ao phong|ao thun|t-shirt", r"quan jean|quan jeans", r"quan kaki", r"quan au", r"quan short|quan sooc"):
        pattern = rf"\b(?:{style})\b"
        if re.search(pattern, query):
            return bool(re.search(pattern, title))
    return True


def retrieve_products(question: str, limit: int = 5) -> list[dict]:
    with connection() as db:
        rows = db.execute(
            "SELECT id,source,source_id,slug,name,category,price,colors,sizes,"
            "product_url,image_url,in_stock,content,embedding FROM product_documents p "
            "WHERE embedding_model=%s AND source='catalog'",
            (EMBEDDING_INDEX_ID,)).fetchall()
    # Use snapshot facts as ranking hints. Validate all purchase constraints live.
    size = _requested_size(question)
    color = _requested_color(question, rows)
    kinds = _requested_types(question)
    rows = [row for row in rows if matches_style(question, row["name"])]
    if kinds:
        rows = [row for row in rows if any(
            kind in f"{row['name']} {row['category']}".casefold() for kind in kinds)]
    if not rows:
        return []

    q_lower = question.lower()
    is_summer = any(w in q_lower for w in ("mùa hè", "hè", "mát", "thoáng", "ngắn tay", "cộc tay", "nóng", "oi bức"))
    is_winter = any(w in q_lower for w in ("mùa đông", "đông", "ấm", "rét", "lạnh", "dày", "giữ nhiệt"))

    if is_summer:
        summer_rows = [
            row for row in rows
            if not any(w in f"{row['name']} {row['category']}".lower() for w in ("nỉ", "len", "phao", "dày", "khoác gió dày", "giữ nhiệt"))
        ]
        if summer_rows:
            rows = summer_rows
    elif is_winter:
        winter_rows = [
            row for row in rows
            if any(w in f"{row['name']} {row['category']}".lower() for w in ("nỉ", "len", "khoác", "phao", "dài tay", "ấm", "dày"))
        ]
        if winter_rows:
            rows = winter_rows

    try:
        vector = embed([question], keep_alive="2m", timeout=8)[0]
        norm = math.sqrt(sum(value * value for value in vector))
    except Exception:
        vector = []
        norm = 0
    normalized = normalize_search(question)
    words = set(re.findall(r"\w+", normalized)) - {"cho", "toi", "muon", "mot", "cai", "va", "co", "size", "mau"}
    ranked = []
    for row in rows:
        stored = row.get("embedding") or []
        semantic = 0.0
        if vector and stored and len(stored) == len(vector):
            row_norm = math.sqrt(sum(value * value for value in stored))
            semantic = sum(a * b for a, b in zip(vector, stored)) / (norm * row_norm) if norm and row_norm else 0
        label = f"{row['name']} {row['category']} {' '.join(row.get('colors') or [])} {' '.join(row.get('sizes') or [])}".lower()
        label_words = set(re.findall(r"\w+", normalize_search(label)))
        lexical = len(words & label_words) / max(len(words), 1)
        score = (0.85 * semantic + 0.15 * lexical) if vector else lexical
        if re.search(r"\bpolo\b", normalized) and "ao polo" in normalize_search(row["name"]):
            score += 0.35
        if normalize_search(row["name"]) in normalized:
            score += 0.8
        if size and size in {value.upper() for value in row["sizes"]}:
            score += 0.04
        if color and normalize_search(color) in {normalize_search(value) for value in row["colors"]}:
            score += 0.05
        if row["in_stock"] is True:
            score += 0.02
        if is_summer and any(w in label for w in ("phông", "polo", "hè", "ngắn tay", "cotton")):
            score += 0.2
        elif is_winter and any(w in label for w in ("nỉ", "len", "khoác", "phao", "ấm")):
            score += 0.2
        if score >= 0.18 or (kinds and lexical > 0):
            ranked.append((score, row))
    ranked.sort(key=lambda item: (-item[0], item[1]["slug"]))
    return [{**row, "score": min(1.0, score)} for score, row in ranked[:limit]]


def match_variants(variants: list[dict], *, size: str | None = None,
                   color: str | None = None, budget: int | None = None) -> list[dict]:
    return [v for v in variants if v.get("isActive")
            and (not size or str(v["size"]).upper() == size.upper())
            and (not color or normalize_search(v["color"]) == normalize_search(color))
            and (budget is None or int(v["price"]) <= budget)]


def refresh_live_products(candidates: list[dict], question: str) -> list[dict]:
    """Verify all constraints on the same active, available variant."""
    if not candidates:
        return []
    size = _requested_size(question)
    color = _requested_color(question, candidates)
    budget = _budget(question, for_filter=True)
    refreshed = []
    failures = 0
    with httpx.Client(timeout=4) as client, ThreadPoolExecutor(max_workers=4) as pool:
        requests = [(item, pool.submit(client.get,
                     f"{CATALOG_SERVICE_URL}/api/v1/products/slug/{item['slug']}"))
                    for item in candidates if item.get("source") == "catalog"]
        for item, pending in requests:
            try:
                response = pending.result()
                if response.status_code == 404:
                    continue
                response.raise_for_status()
                live = response.json()["data"]
                if not matches_style(question, live["name"]):
                    continue
                variants = [v for v in match_variants(live.get("variants", []), size=size, color=color, budget=budget)
                            if int(v.get("stockQuantity") or 0) > 0]
                if not variants:
                    continue
                matching = min(variants, key=lambda v: int(v["price"]))
                refreshed.append({**item, "name": live["name"], "price": int(matching["price"]),
                                  "original_price": matching.get("compareAtPrice"),
                                  "promotion": ((live.get("promotion") or {}).get("name")
                                                if matching.get("compareAtPrice") else None),
                                  "colors": list(dict.fromkeys(v["color"] for v in variants)),
                                  "sizes": list(dict.fromkeys(v["size"] for v in variants)),
                                  "matched_variants": sorted(variants, key=lambda v: int(v["price"]))[:8],
                                  "image_url": (live.get("images") or [{}])[0].get("url") or item.get("image_url")})
            except (httpx.HTTPError, KeyError, TypeError, ValueError):
                failures += 1
    if failures and not refreshed:
        raise RuntimeError("Không thể kiểm tra giá sản phẩm hiện tại.")
    if failures:
        logger.warning("Skipped %d products whose live details could not be checked", failures)
    return refreshed
