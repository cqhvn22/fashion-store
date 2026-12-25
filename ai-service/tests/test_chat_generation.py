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


def test_recall_is_grounded_in_previous_turn(monkeypatch, model):
    db = main.connection.return_value.__enter__.return_value
    previous = "Tìm áo polo 500k"
    db.execute.return_value.fetchall.return_value = [{"role": "USER", "content": previous}]
    lookup = MagicMock()
    monkeypatch.setattr(main, "retrieve", lookup)
    main.chat(main.ChatInput(message="mình vừa hỏi j"), None)
    assert model.call_args.kwargs["previous_question"] == previous
    lookup.assert_not_called()


def test_fallback_trace(monkeypatch, model):
    monkeypatch.setattr(main, "read_choice", lambda db: ("openrouter", "openrouter/free", True))
    monkeypatch.setattr("app.services.chat_settings.GEMINI_API_KEY", "configured")
    model.side_effect = [HTTPException(503), GeneratedAnswer("Xin chào", "gemini-flash-latest")]
    result = main.chat(main.ChatInput(message="bạn ơi"), None)["data"]
    assert result["provider"] == "gemini"
    assert result["requestedModel"] == "openrouter/free"
    assert [call.kwargs["provider"] for call in model.call_args_list] == ["openrouter", "gemini"]


def test_stopped_turn_never_enters_history(model):
    db = main.connection.return_value.__enter__.return_value
    payload = main.ChatInput(message="bạn ơi", conversationId=uuid4(), requestId=uuid4())

    def finish(*args, **kwargs):
        main.stop_chat(main.StopInput(conversationId=payload.conversationId, requestId=payload.requestId), None)
        db.execute.return_value.fetchone.return_value = None
        return GeneratedAnswer("Late answer", "test")

    model.side_effect = finish
    with pytest.raises(HTTPException) as exc:
        main.chat(payload, None)
    assert exc.value.status_code == 409
    queries = [call.args[0] for call in db.execute.call_args_list]
    assert any("user_id IS NOT DISTINCT FROM" in query for query in queries)
    assert not any("INSERT INTO chat_messages" in query for query in queries)
