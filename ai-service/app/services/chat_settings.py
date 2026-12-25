"""Per-request chat routing. Only the model choice is persisted, never credentials."""
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.core.db import connection
from app.core.security import admin_user
from app.core.settings import AI_PROVIDER, AI_CHAT_MODEL, GEMINI_API_KEY, OPENROUTER_API_KEY

router = APIRouter(prefix="/api/v1/admin/ai", dependencies=[Depends(admin_user)])
DEFAULTS = {"openrouter": "openrouter/free", "gemini": "gemini-2.5-flash"}


class ModelChoice(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    provider: Literal["openrouter", "gemini"]
    model: str = Field(min_length=1, max_length=150)
    allowFallback: bool = False


def available():
    return {"openrouter": bool(OPENROUTER_API_KEY), "gemini": bool(GEMINI_API_KEY)}


def routes(provider, model, fallback=False):
    if provider == "gemini" and not model.startswith("gemini-"):
        model = DEFAULTS[provider]
    options = [(provider, model)]
    if fallback:
        other = "gemini" if provider == "openrouter" else "openrouter"
        if available()[other]:
            options.append((other, DEFAULTS[other]))
    return options


def read_choice(db):
    row = db.execute("SELECT provider, model, allow_fallback FROM chat_model_settings WHERE singleton").fetchone()
    if row and row.get("provider") in DEFAULTS:
        return row["provider"], row["model"], row["allow_fallback"]
    return AI_PROVIDER, routes(AI_PROVIDER, AI_CHAT_MODEL)[0][1], False


def response(choice):
    provider, model, fallback = choice
    return {"success": True, "data": {"provider": provider, "model": model, "allowFallback": fallback,
                                       "configured": available(), "defaults": DEFAULTS}}


@router.get("/chat-settings")
def get_choice():
    with connection() as db:
        return response(read_choice(db))


@router.put("/chat-settings")
def save_choice(choice: ModelChoice):
    pattern = (r"gemini-[A-Za-z0-9][A-Za-z0-9.-]*" if choice.provider == "gemini"
               else r"[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9][A-Za-z0-9._:-]*")
    if not re.fullmatch(pattern, choice.model):
        raise HTTPException(400, "Mã mô hình không đúng với nhà cung cấp đã chọn.")
    if not available()[choice.provider] or (choice.allowFallback and not all(available().values())):
        raise HTTPException(400, "Máy chủ chưa cấu hình đủ khóa API cho lựa chọn này.")
    with connection() as db:
        db.execute("""INSERT INTO chat_model_settings (provider, model, allow_fallback) VALUES (%s,%s,%s)
                      ON CONFLICT (singleton) DO UPDATE SET provider=EXCLUDED.provider,
                      model=EXCLUDED.model, allow_fallback=EXCLUDED.allow_fallback""",
                   (choice.provider, choice.model, choice.allowFallback))
    return response((choice.provider, choice.model, choice.allowFallback))
