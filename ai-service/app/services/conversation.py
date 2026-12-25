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


def recalling(message: str) -> bool:
    return bool(re.search(
        r"\b(?:(?:vừa|mới|nãy|trước|đã)(?:\s+(?:rồi|đó|mình|tôi|tớ|em|tao|có|bạn|vừa|mới))*\s+"
        r"(?:hỏi|nói|nhắn|tìm)(?:\s+(?:bạn|shop|về|cái|những|là|điều|mua))*\s+(?:j|gì|gi)|"
        r"(?:câu hỏi|tin nhắn)(?:\s+(?:của|mình|tôi|ngay))?\s+(?:trước|vừa rồi|lúc nãy))\b",
        message, re.I))


def previous_request(history: list[dict]) -> str | None:
    return next((turn["content"] for turn in reversed(history)
                 if turn["role"] == "user" and not recalling(turn["content"])), None)


_SHOP = re.compile(r"\b(?:áo|polo|hoodie|sơ mi|quần|mũ|túi|dép|giày|balo|outfit|cả bộ|phối đồ|phụ kiện)\b", re.I)
_REFINEMENT = re.compile(
    r"^\s*(?:(?:thế|vậy|còn|lấy|cho|mình|tôi|muốn|có|tìm|thêm|thử|đổi|sang|chọn|thích)\s+)*"
    r"(?:dưới|tối đa|không quá|tầm|khoảng|ngân sách|màu|size|cỡ|rẻ hơn|đen|trắng|xanh|đỏ|be|"
    r"xám|nâu|\d+\s*(?:k|tr|triệu|nghìn|ngàn|đ))\b", re.I)


def shopping_followup(message: str, history: list[dict]) -> str | None:
    """Resolve refinements newest first. A new product type starts its own search."""
    if _SHOP.search(message) or not _REFINEMENT.match(message):
        return None
    refinements = []
    for turn in reversed(history):
        if turn["role"] != "user" or recalling(turn["content"]):
            continue
        previous = turn["content"]
        if _SHOP.search(previous):
            return ". ".join([message, *refinements]) + ". Sản phẩm đang tìm: " + previous
        if _REFINEMENT.match(previous):
            refinements.append(previous)
        else:
            break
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
