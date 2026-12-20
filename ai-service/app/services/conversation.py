"""Resolve short follow-ups before retrieval; the LLM still writes the answer."""

import re


_SIZE_TOPIC = re.compile(r"size|kích cỡ|chiều cao|cân nặng|\bnặng\b|\bcao\b", re.IGNORECASE)
_MEASUREMENT = re.compile(
    r"\b\d(?:[.,]\d{1,2})?\s*m\b|\b\d\s*m\s*\d{1,2}\b|\b\d{2,3}\s*(?:kg|ký)\b|"
    r"\b(?:nặng|cao)\s*\d",
    re.IGNORECASE,
)


def size_followup(message: str, history: list[dict]) -> bool:
    """Recognize measurements supplied after an assistant asks for sizing details."""
    recent = history[-3:]
    return bool(_MEASUREMENT.search(message) and any(
        _SIZE_TOPIC.search(item.get("content", "")) for item in recent
    ))


def retrieval_query(message: str, *, sizing: bool) -> str:
    # A measurement by itself has poor semantic similarity to a size guide.
    return f"tư vấn chọn size chiều cao cân nặng {message}" if sizing else message


def shopping_followup(message: str, history: list[dict]) -> str | None:
    """Carry the latest shopping goal into a short filter refinement."""
    if not re.match(r"^\s*(?:(?:thế|vậy|còn|mình muốn)\s+)*(?:dưới|tối đa|không quá|màu|size|cỡ)\b",
                    message, re.I):
        return None
    for turn in reversed(history[-4:]):
        if turn.get("role") != "user":
            continue
        previous = turn.get("content", "")
        if re.search(r"\b(?:áo|quần|mũ|túi|dép|giày|balo|outfit|phụ kiện)\b", previous, re.I):
            return f"{message}. Sản phẩm đang tìm: {previous}"
    return None


def catalog_count_question(message: str) -> bool:
    query = message.casefold()
    return bool(
        re.search(r"(?:bao nhiêu|có mấy|tổng số|số lượng)", query)
        and re.search(r"(?:sản phẩm|mặt hàng|mẫu hàng)(?:\s+(?:tất cả|đang hiển thị|tổng cộng|trong shop|của shop))?"
                      r"(?:\s+là bao nhiêu)?\s*[?.!]*$", query)
        and not re.search(r"\b(?:áo|quần|giày|dép|kho|còn|tồn|size|màu|danh mục)\b", query)
    )


def store_location_question(message: str) -> bool:
    """Recognize the retired physical-store feature without catching product counts."""
    query = message.casefold()
    store = any(term in query for term in ("cửa hàng", "shop", "showroom", "chi nhánh"))
    location = any(term in query for term in (
        "hệ thống", "gần", "ở đâu", "địa chỉ", "vị trí", "bản đồ", "chỉ đường",
        "mở cửa", "đến shop", "đến cửa hàng", "mua trực tiếp", "google map",
    ))
    return store and location
