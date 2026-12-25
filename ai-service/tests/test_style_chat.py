import base64
from io import BytesIO
from unittest.mock import MagicMock

from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image
import pytest

from app.main import app
from app.services import chat_settings, styling
from app.services.conversation import previous_request, recalling, shopping_followup
from app.services.products import _budget, matches_style, _requested_color, _requested_size
from app.services.model import GeneratedAnswer
from app.services.inventory import extract_product_ref_index
from app.services.grounding import normalize_answer, ordered_products


def test_followup_uses_display_order():
    products = [{"name": name} for name in ("Áo A", "Áo B", "Áo C")]
    reply = normalize_answer("1.\nÁo C\n2. **Áo A**\n3. Áo B", [])
    assert reply.startswith("1. Áo C")
    index = extract_product_ref_index("mẫu thứ 2 còn size M không?")
    assert index == 1
    assert ordered_products(reply, products)[index]["name"] == "Áo A"


def test_display_order_with_prices_and_codes_in_parentheses():
    products = [{"name": "Áo Sơ Mi Loose L.5.4468"}, {"name": "Áo Phông Loose L.5.2750"}]
    reply = ("1. **Áo Phông Loose (L.5.2750)** – Giá từ **139.000 đ**. Màu Đen.\n"
             "2. **Áo Sơ Mi Loose (L.5.4468)** – Giá từ **179.000 đ**. Màu Đen.")
    assert ordered_products(reply, products) == products[::-1]


def test_refine_and_recall():
    goal = "thế mình có 500k, tìm mẫu áo polo phù hợp"
    history = [{"role": "user", "content": text} for text in
               ("mình mua áo đá bóng, có ko", goal, "mình vừa hỏi j")]
    assert recalling("mình vừa hỏi j")
    assert recalling("Nãy tôi hỏi gì?")
    assert previous_request(history) == goal
    query = shopping_followup("size M", history + [{"role": "user", "content": "màu đen"}])
    assert "đá bóng" not in query and "polo" in query
    assert _budget(query) == 500000 and _requested_size(query) == "M"
    assert _requested_color(query, []) == "đen"
    assert _budget("500.000đ") == 500000
    assert _budget("có 500k", for_filter=True) == 500000
    assert _budget("dưới 500k", for_filter=True) == 499999
    assert _budget("áo l.3.8810") is None
    assert _budget("cao 1m7, nặng 65kg") is None
    assert not matches_style(goal, "Áo Len Slim L.3.3401")
    assert matches_style(goal, "Áo Polo Regular L.3.3370")
    assert not matches_style("áo đá bóng", "Áo Khoác Gió")


def test_admin_validation(monkeypatch):
    client = TestClient(app)
    url = "/api/v1/admin/ai/chat-settings"
    assert client.get(url).status_code == 401
    assert client.put(url, json={"provider": "gemini", "model": "gemini-flash-latest"}).status_code == 401
    monkeypatch.setattr(chat_settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(chat_settings, "OPENROUTER_API_KEY", "private-test-key")
    mock = MagicMock()
    monkeypatch.setattr(chat_settings, "connection", mock)
    for provider, model in [("gemini", "gemini-2.5-flash"), ("openrouter", "invalid?key=x")]:
        with pytest.raises(HTTPException):
            chat_settings.save_choice(chat_settings.ModelChoice(provider=provider, model=model))
    mock.assert_not_called()
    monkeypatch.setattr(chat_settings, "GEMINI_API_KEY", "private-test-key-2")
    reply = chat_settings.save_choice(chat_settings.ModelChoice(provider="gemini", model="gemini-2.5-flash"))
    assert "private-test-key" not in str(reply)
    assert len(chat_settings.routes("gemini", "gemini-2.5-flash")) == 1
    assert len(chat_settings.routes("gemini", "gemini-2.5-flash", True)) == 2


def test_photo_reencoded_and_only_sent_to_selected_model(monkeypatch):
    stream = BytesIO()
    Image.new("RGB", (24, 24)).save(stream, "PNG")
    encoded = base64.b64encode(stream.getvalue()).decode()
    vision = MagicMock(return_value=GeneratedAnswer("Áo polo trắng, quần kaki đen", "vision"))
    monkeypatch.setattr(styling, "call_openrouter", vision)
    for invalid in ["!notbase64", "aGVsbG8=", "https://example.com"]:
        with pytest.raises(HTTPException):
            styling.describe_photo(invalid, [("openrouter", "openrouter/free")])
    vision.assert_not_called()
    result = styling.describe_photo(encoded, [("openrouter", "openrouter/free")])
    assert "polo" in result
    assert base64.b64decode(vision.call_args.kwargs["image"]).startswith(b"\xff\xd8")
    assert encoded not in result


def test_outfit_uses_total_budget(monkeypatch):
    def candidates(query, limit):
        return [{"name": query, "price": price, "score": price / 500000, "colors": ["Đen"]}
                for price in (360000, 200000)]
    monkeypatch.setattr(styling, "retrieve_products", candidates)
    monkeypatch.setattr(styling, "refresh_live_products", lambda rows, query: rows)
    items = styling.outfit("gợi ý cả bộ 500k", "Áo polo, quần kaki")
    assert "áo polo" in items[0]["name"] and "quần kaki" in items[1]["name"]
    assert sum(row["price"] for row in items) == 400000
    assert not styling.outfit("cả bộ dưới 400k", "")
