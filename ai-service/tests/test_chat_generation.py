from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from app import main
from app.services.model import GeneratedAnswer


@pytest.fixture
def model(monkeypatch):
    db = MagicMock()
    db.execute.return_value.fetchall.return_value = []
    db.execute.return_value.fetchone.return_value = {"user_id": None, "created_at": "2026-12-22"}
    connection = MagicMock()
    connection.return_value.__enter__.return_value = db
    monkeypatch.setattr(main, "connection", connection)
    monkeypatch.setattr(main, "find_exact_response_rule", lambda _: None)
    monkeypatch.setattr(main, "retrieve", lambda *args, **kwargs: [])
    monkeypatch.setattr(main, "retrieve_products", lambda *args, **kwargs: [])
    monkeypatch.setattr(main, "refresh_live_products", lambda *args: [])
    monkeypatch.setattr(main, "resolve_product_for_inventory", lambda *args: None)
    generate = MagicMock(return_value=GeneratedAnswer("Câu trả lời từ AI", "test-model"))
    monkeypatch.setattr(main, "generate_ai_chat", generate)
    return generate


@pytest.mark.parametrize("text", ["bạn ơi", "?", "cảm ơn", "tìm áo polo", "SP1 còn không?",
                                 "địa chỉ cửa hàng ở đâu?", "giá bitcoin hôm nay"])
def test_chat_always_asks_model(text, model):
    answer = main.chat(main.ChatInput(message=text), None)["data"]
    model.assert_called_once()
    assert answer["answerOrigin"] == "MODEL"
    assert answer["actualModel"] == "test-model"
    assert answer["content"] == "Câu trả lời từ AI"


def test_admin_rule_is_model_context(monkeypatch, model):
    rule = dict(id=uuid4(), title="Chào", content="Chào QA", answer="Chào QA")
    monkeypatch.setattr(main, "find_exact_response_rule", lambda _: rule)
    result = main.chat(main.ChatInput(message="chào"), None)["data"]
    assert result["content"] == "Câu trả lời từ AI"
    assert model.call_args.args[2] == ["Chào QA"]


def test_blank_never_asks_model(model):
    with pytest.raises(HTTPException) as exc:
        main.chat(main.ChatInput(message="  \t\n "), None)
    assert exc.value.status_code == 422
    model.assert_not_called()
