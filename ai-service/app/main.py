import asyncio
from functools import partial
import logging
import re
import hmac
import httpx
from time import perf_counter
from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, Query
from fastapi.encoders import jsonable_encoder
from fastapi.middleware.cors import CORSMiddleware
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from app.core.db import connection, migrate
from app.core.security import admin_user, current_user
from app.services.knowledge import (index_document, retrieve, seed_default_policies,
                                    index_missing_policies, find_exact_response_rule)
from app.services.model import generate_ai_chat, choose_products
from app.services.chat_settings import router as settings_router, read_choice, routes
from app.services.styling import describe_photo, outfit, wants_outfit
from app.services.conversation import (catalog_count_question, size_followup, retrieval_query,
                                       shopping_followup, store_location_question, recalling, previous_request)
from app.services.grounding import cite_sources, normalize_answer, ordered_products
from app.services.products import catalog_product_count, retrieve_products, refresh_live_products, sync_all, sync_status
from app.services.inventory import (extract_product_ref_index, is_inventory_inquiry,
                                    resolve_product_for_inventory, query_live_inventory)
from app.core.settings import PRODUCT_SYNC_SECONDS, ORDER_SERVICE_URL, INTERNAL_API_KEY

from app.metrics import instrument

app = FastAPI(title="Fashion AI Service")
instrument(app)
app.include_router(settings_router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
logger = logging.getLogger(__name__)
_sync_task: asyncio.Task | None = None
_policy_task: asyncio.Task | None = None


def ok(data):
    return {"success": True, "data": jsonable_encoder(data),
            "timestamp": datetime.now(timezone.utc).isoformat()}


class KnowledgeInput(BaseModel):
    title: str = Field(min_length=3, max_length=250)
    content: str = Field(min_length=10, max_length=50000)


class KnowledgeVisibility(BaseModel):
    isActive: bool


class ChatInput(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversationId: str | UUID | None = None
    requestId: UUID | None = None
    image: str | None = Field(default=None, min_length=1, max_length=800_000)


@app.on_event("startup")
async def startup() -> None:
    migrate()
    seed_default_policies()
    with connection() as db:
        persisted = db.execute("SELECT last_success,counts,error FROM rag_sync_status WHERE source='catalog'").fetchone()
    if persisted:
        sync_status.update(catalog=persisted["counts"], last_sync=persisted["last_success"], error=persisted["error"])
    global _sync_task
    _sync_task = asyncio.create_task(sync_loop())
    global _policy_task
    _policy_task = asyncio.create_task(knowledge_loop())


@app.on_event("shutdown")
async def shutdown() -> None:
    if _sync_task:
        _sync_task.cancel()
    if _policy_task:
        _policy_task.cancel()


async def knowledge_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(index_missing_policies)
        except Exception:
            logger.exception("Knowledge retry failed")
        await asyncio.sleep(max(60, PRODUCT_SYNC_SECONDS))


async def sync_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(run_index_sync)
        except Exception:
            logger.exception("Product index sync failed")
        await asyncio.sleep(max(30, PRODUCT_SYNC_SECONDS))


def run_index_sync() -> None:
    result = sync_all()
    if result.get("busy"):
        return
    with connection() as db:
        db.execute(
            """INSERT INTO rag_sync_status(source,last_success,counts,error) VALUES ('catalog',%s,%s,%s)
               ON CONFLICT (source) DO UPDATE SET last_success=EXCLUDED.last_success,
                 counts=EXCLUDED.counts,error=EXCLUDED.error,updated_at=now()""",
            (result["last_sync"], Jsonb(result["catalog"]) if result["catalog"] is not None else None, result["error"]),
        )


@app.get("/health")
def health() -> dict[str, str]:
    rag = "degraded" if sync_status["error"] else "ready" if sync_status.get("catalog") else "indexing"
    return {"status": "ok", "rag": rag}


@app.get("/api/v1/admin/ai/index-status")
def index_status(_: dict = Depends(admin_user)):
    with connection() as db:
        rows = db.execute("SELECT source,count(*) AS total FROM product_documents GROUP BY source").fetchall()
        counts = db.execute("""
            SELECT (SELECT count(*) FROM product_documents WHERE cardinality(embedding)>0) AS product_vectors,
                   (SELECT count(*) FROM knowledge_documents WHERE is_active) AS active_documents,
                   (SELECT count(*) FROM knowledge_documents WHERE is_active AND status='FAILED') AS failed,
                   (SELECT max(indexed_at) FROM knowledge_documents WHERE is_active) AS last_index,
                   (SELECT count(*) FROM knowledge_chunks c JOIN knowledge_documents d ON c.document_id=d.id
                    WHERE d.is_active AND d.status='INDEXED' AND cardinality(c.embedding)>0) AS knowledge_vectors
        """).fetchone()
    return ok({**sync_status, "documents": {row["source"]: row["total"] for row in rows}, **counts})


@app.post("/api/v1/admin/ai/reindex", status_code=202)
def reindex(background: BackgroundTasks, _: dict = Depends(admin_user)):
    if sync_status["running"] or sync_status["queued"]:
        raise HTTPException(status_code=409, detail="Product knowledge refresh is already running")
    sync_status["queued"] = True
    background.add_task(run_index_sync)
    return ok({"queued": True})


@app.post("/api/v1/internal/ai/reindex", status_code=202)
def internal_reindex(background: BackgroundTasks,
                     x_internal_key: str | None = Header(default=None)):
    if not INTERNAL_API_KEY or not x_internal_key or not hmac.compare_digest(x_internal_key, INTERNAL_API_KEY):
        raise HTTPException(status_code=403, detail="Forbidden")
    if sync_status["running"] or sync_status["queued"]:
        return ok({"queued": False, "running": True})
    sync_status["queued"] = True
    background.add_task(run_index_sync)
    return ok({"queued": True})


@app.get("/api/v1/admin/knowledge")
def list_knowledge(q: str = Query(default="", max_length=250),
                   status: str | None = Query(default=None, pattern="^(PENDING|INDEXED|FAILED)$"),
                   _: dict = Depends(admin_user)):
    with connection() as db:
        rows = db.execute(
            'SELECT d.id,d.title,d.content,d.status,d.is_active AS "isActive",'
            'd.last_error AS "lastError",d.indexed_at AS "indexedAt",'
            'd.created_at AS "createdAt",d.updated_at AS "updatedAt",'
            'count(c.id)::integer AS "chunkCount" '
            "FROM knowledge_documents d LEFT JOIN knowledge_chunks c ON c.document_id=d.id "
            "WHERE (%s='' OR d.title ILIKE '%%' || %s || '%%' OR d.content ILIKE '%%' || %s || '%%') "
            "AND (CAST(%s AS text) IS NULL OR d.status=%s) "
            "GROUP BY d.id ORDER BY d.updated_at DESC",
            (q, q, q, status, status),
        ).fetchall()
    return ok(rows)


@app.post("/api/v1/admin/knowledge")
def create_knowledge(payload: KnowledgeInput, background: BackgroundTasks,
                     user: dict = Depends(admin_user)):
    title, content = payload.title.strip(), payload.content.strip()
    if len(title) < 3 or len(content) < 10:
        raise HTTPException(status_code=422, detail="Title or content is too short")
    document_id = uuid4()
    with connection() as db:
        db.execute(
            "INSERT INTO knowledge_documents(id,title,content,created_by) VALUES (%s,%s,%s,%s)",
            (document_id, title, content, UUID(user["sub"])),
        )
    background.add_task(index_document, document_id, content)
    return knowledge(document_id)


@app.get("/api/v1/admin/knowledge/{document_id}")
def get_knowledge(document_id: UUID, _: dict = Depends(admin_user)):
    return knowledge(document_id)


@app.put("/api/v1/admin/knowledge/{document_id}")
def update_knowledge(document_id: UUID, payload: KnowledgeInput, background: BackgroundTasks,
                     _: dict = Depends(admin_user)):
    title, content = payload.title.strip(), payload.content.strip()
    if len(title) < 3 or len(content) < 10:
        raise HTTPException(status_code=422, detail="Title or content is too short")
    with connection() as db:
        changed = db.execute(
            "UPDATE knowledge_documents SET title=%s,content=%s,status='PENDING',last_error=NULL,updated_at=now() "
            "WHERE id=%s RETURNING id",
            (title, content, document_id),
        ).fetchone()
    if not changed:
        raise HTTPException(status_code=404, detail="Document not found")
    background.add_task(index_document, document_id, content)
    return knowledge(document_id)


@app.post("/api/v1/admin/knowledge/{document_id}/reindex", status_code=202)
def reindex_knowledge(document_id: UUID, background: BackgroundTasks,
                      _: dict = Depends(admin_user)):
    with connection() as db:
        row = db.execute(
            "UPDATE knowledge_documents SET status='PENDING',last_error=NULL,updated_at=now() "
            "WHERE id=%s RETURNING content", (document_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Document not found")
    background.add_task(index_document, document_id, row["content"])
    return knowledge(document_id)


@app.patch("/api/v1/admin/knowledge/{document_id}/active")
def set_knowledge_visibility(document_id: UUID, payload: KnowledgeVisibility,
                             _: dict = Depends(admin_user)):
    with connection() as db:
        row = db.execute("UPDATE knowledge_documents SET is_active=%s,updated_at=now() "
                         "WHERE id=%s RETURNING id", (payload.isActive, document_id)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return knowledge(document_id)


@app.delete("/api/v1/admin/knowledge/{document_id}")
def delete_knowledge(document_id: UUID, _: dict = Depends(admin_user)):
    with connection() as db:
        deleted = db.execute(
            "DELETE FROM knowledge_documents WHERE id=%s RETURNING id", (document_id,)
        ).fetchone()
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found")
    return ok({})


def knowledge(document_id: UUID):
    with connection() as db:
        row = db.execute(
            'SELECT d.id,d.title,d.content,d.status,d.is_active AS "isActive",'
            'd.last_error AS "lastError",d.indexed_at AS "indexedAt",'
            'd.created_at AS "createdAt",d.updated_at AS "updatedAt",'
            'count(c.id)::integer AS "chunkCount" '
            "FROM knowledge_documents d LEFT JOIN knowledge_chunks c ON c.document_id=d.id "
            "WHERE d.id=%s GROUP BY d.id", (document_id,)
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return ok(row)


def extract_amount_vnd(text: str) -> int | None:
    t = text.lower().replace(",", "").replace(".", "")
    m_tr = re.search(r"(\d+(?:\.\d+)?)\s*(?:triệu|tr)\b", text.lower())
    if m_tr:
        try:
            return int(float(m_tr.group(1)) * 1_000_000)
        except ValueError:
            pass
    m_k = re.search(r"(\d+)\s*(?:k|nghìn|ngàn)\b", t)
    if m_k:
        try:
            return int(m_k.group(1)) * 1000
        except ValueError:
            pass
    m_num = re.search(r"(\d{5,9})\b", t)
    if m_num:
        try:
            return int(m_num.group(1))
        except ValueError:
            pass
    m_vnd = re.search(r"(\d+)\s*(?:vnd|vnđ|đ)\b", t)
    if m_vnd:
        try:
            v = int(m_vnd.group(1))
            return v * 1000 if v < 1000 else v
        except ValueError:
            pass
    return None


def format_product_excerpt(row: dict) -> str:
    parts = []
    if row.get("price"):
        parts.append(f"Từ {row['price']:,}đ".replace(",", "."))
    if "total_stock" in row:
        parts.append(f"{row['scope']}: còn {row['total_stock']} chiếc")
    if row.get("colors"):
        colors = row["colors"] if isinstance(row["colors"], list) else []
        if colors:
            parts.append(f"Màu: {', '.join(colors[:3])}")
    if row.get("sizes"):
        sizes = row["sizes"] if isinstance(row["sizes"], list) else []
        if sizes:
            parts.append(f"Size: {', '.join(sizes[:4])}")
    if row.get("category"):
        parts.append(f"Danh mục: {row['category']}")
    return " • ".join(parts) if parts else (row.get("name") or "")


def product_evidence(row: dict) -> dict:
    return {"id": row["source_id"], "title": row["name"], "kind": "product",
            "content": format_product_excerpt(row),
            "source_url": row.get("product_url") or f"/products/{row['slug']}",
            "image_url": row.get("image_url"), "score": row.get("score", 0)}


class StopInput(BaseModel):
    conversationId: UUID
    requestId: UUID


@app.post("/api/v1/chat/stop")
def stop_chat(payload: StopInput, user: dict | None = Depends(current_user)):
    owner = UUID(user["sub"]) if user else None
    with connection() as db:
        db.execute("""UPDATE conversations SET active_request_id=NULL
                      WHERE id=%s AND active_request_id=%s AND user_id IS NOT DISTINCT FROM %s""",
                   (payload.conversationId, payload.requestId, owner))
    return {"success": True}


def check_active(conversation_id, request_id):
    if request_id:
        with connection() as db:
            if not db.execute("SELECT 1 FROM conversations WHERE id=%s AND active_request_id=%s",
                              (conversation_id, request_id)).fetchone():
                raise HTTPException(409, "Đã dừng phản hồi.")


@app.post("/api/v1/chat")
def chat(payload: ChatInput, user: dict | None = Depends(current_user)):
    started = perf_counter()
    if not payload.message.strip():
        raise HTTPException(status_code=422, detail="Vui lòng nhập câu hỏi.")
    owner = UUID(user["sub"]) if user else None
    raw_conv_id = payload.conversationId
    if raw_conv_id is None:
        conversation_id = uuid4()
    elif isinstance(raw_conv_id, UUID):
        conversation_id = raw_conv_id
    else:
        try:
            conversation_id = UUID(str(raw_conv_id))
        except ValueError:
            import uuid
            conversation_id = uuid.uuid5(uuid.NAMESPACE_DNS, str(raw_conv_id))
    with connection() as db:
        db.execute("INSERT INTO conversations(id,user_id) VALUES (%s,%s) ON CONFLICT DO NOTHING",
                   (conversation_id, owner))
        existing = db.execute(
            "SELECT user_id FROM conversations WHERE id=%s", (conversation_id,)
        ).fetchone()
        if existing and existing["user_id"] != owner:
            raise HTTPException(status_code=403, detail="Conversation does not belong to user")
        if payload.requestId:
            db.execute("UPDATE conversations SET active_request_id=%s WHERE id=%s",
                       (payload.requestId, conversation_id))
        provider, model, fallback = read_choice(db)
        # Fetch previous message history for multi-turn AI context
        history_rows = db.execute(
            "SELECT role, content, answer_meta->>'style' AS style FROM chat_messages "
            "WHERE conversation_id=%s ORDER BY created_at DESC,id DESC LIMIT 16",
            (conversation_id,)
        ).fetchall()

    history = [{"role": r["role"].lower(), "content": r["content"]} for r in reversed(history_rows)]
    raw_text = payload.message.strip()
    question = raw_text.lower()
    amount = extract_amount_vnd(raw_text)
    customer_context = ""
    options = routes(provider, model, fallback)
    ensure_active = partial(check_active, conversation_id, payload.requestId)
    style = describe_photo(payload.image, options, ensure_active) if payload.image else ""
    if payload.image:
        ensure_active()
    recall = not style and recalling(raw_text)
    previous = previous_request(history) if recall else None
    if user and INTERNAL_API_KEY and not recall and re.search(
            r"\b(?:điểm|ưu đãi|thành viên|tích lũy|hạng|voucher|mã giảm giá)\b", question):
        try:
            with httpx.Client(timeout=4) as client:
                loyalty_response = client.get(
                    f"{ORDER_SERVICE_URL}/api/v1/internal/loyalty/{user['sub']}",
                    headers={"X-Internal-Key": INTERNAL_API_KEY})
                loyalty_response.raise_for_status()
                loyalty = loyalty_response.json()["data"]
                names = {"MEMBER": "Thành viên", "SILVER": "Bạc", "GOLD": "Vàng", "DIAMOND": "Kim Cương"}
                customer_context = (f"Khách đã đăng nhập thuộc hạng {names.get(loyalty['tier'], 'Thành viên')}, "
                                    f"có {loyalty['points']} điểm.")
                offers = loyalty.get("offers") or []
                if offers:
                    customer_context += " Ưu đãi thực tế dành cho hạng này: " + "; ".join(
                        f"{offer['name']} ({offer['discountValue']}{'%' if offer['discountType'] == 'PERCENT' else 'đ'}, "
                        f"đơn tối thiểu {offer['minSubtotal']}đ, hết hạn {offer['endsAt']})"
                        for offer in offers[:5])
        except (httpx.HTTPError, KeyError, TypeError, ValueError):
            logger.warning("Could not load current loyalty tier for chat")

    # 1. Greeting detection
    greeting_patterns = [
        r"^(?:xin\s+)?chào(?:\s+(?:bạn|shop|ad|fashionhub|em|anh|chị))?[!.]*$",
        r"^(?:hello|hi|hey|alo|hola|bonjour|(?:bạn|ban|shop|ad|chị|anh|em)\s+ơi)[!.?…]*$",
        r"^(?:bạn\s+là\s+ai|ai\s+đấy|bạn\s+tên\s+gì|who\s+are\s+you|bạn\s+có\s+thể\s+làm\s+gì|trợ\s+giúp|help|menu)[!.]*$",
        r"^chào\s+(?:buổi\s+)?(?:sáng|chiều|tối)[!.]*$",
    ]
    is_greeting = any(re.search(pat, question) for pat in greeting_patterns)

    # 2. Shipping calculation or shipping inquiry
    is_shipping_inquiry = any(term in question for term in (
        "freeship", "miễn ship", "free ship", "miễn phí vận chuyển", "miễn phí giao hàng",
        "phí ship", "tiền ship", "phí giao", "tiền giao", "phí vận chuyển", "bao lâu nhận",
        "mấy ngày nhận", "đồng kiểm", "tiền vận chuyển"
    )) or (amount is not None and any(term in question for term in ("ship", "giao", "vận chuyển", "freeship"))) or (
        "ship" in question and any(term in question for term in ("bao nhiêu", "thế nào", "sao", "có được", "không", "miễn", "hết bao", "tính"))
    )

    # 3. Cart / Orders / Payment inquiry (core web features, NEVER off-topic!)
    is_cart_inquiry = any(term in question for term in (
        "giỏ hàng", "giỏ đồ", "trong giỏ", "xem giỏ", "thêm vào giỏ", "cart", "giỏ của tôi"
    ))
    is_order_inquiry = any(term in question for term in (
        "đơn hàng", "đơn mua", "tra cứu đơn", "kiểm tra đơn", "tình trạng đơn", "hóa đơn", "hủy đơn", "mã đơn"
    ))
    is_payment_inquiry = any(term in question for term in (
        "thanh toán", "trả tiền", "phương thức thanh toán", "vnpay", "cod", "quẹt thẻ", "chuyển khoản"
    ))

    # 4. Other store policies
    is_returns_inquiry = any(term in question for term in ("đổi trả", "đổi hàng", "trả hàng", "đổi size", "hoàn tiền", "7 ngày"))
    is_size_inquiry = (
        any(term in question for term in ("chọn size", "bảng size", "tư vấn size", "chiều cao", "cân nặng", "mặc size", "mua size", "kích cỡ", "vừa không", "hướng dẫn size"))
        or bool(re.search(r"\bsize\s+(?:gì|nào|bao nhiêu|sao)\b", question))
        or bool(re.search(r"\b(?:mặc|mua|chọn|lấy|hợp|vừa)\s+size\b", question))
        or (bool(re.search(r"\b\d+\s*kg\b", question)) or bool(re.search(r"\b\d+m\d*\b", question)))
    )
    is_terms_inquiry = any(term in question for term in ("hotline", "tổng đài", "số điện thoại", "bảo hành", "chính hãng", "liên hệ", "cskh", "điều khoản", "bảo mật", "uy tín"))
    is_size_inquiry = is_size_inquiry or size_followup(raw_text, history)
    is_policy = is_shipping_inquiry or is_returns_inquiry or is_size_inquiry or is_terms_inquiry
    search_query = retrieval_query(raw_text, sizing=is_size_inquiry)

    # 5. Explicit Off-topic check
    off_topic_patterns = (
        "thời tiết", "chứng khoán", "toán học", "giải phương trình", "viết code", "lập trình",
        "python", "javascript", "java", "bóng đá", "tổng thống", "chính trị", "công thức nấu",
        "bệnh viện", "thuốc", "y tế", "xổ số", "chiến tranh", "lịch sử thế giới", "giá vàng",
        "bitcoin", "crypto", "tiền ảo"
    )
    is_off_topic_query = any(w in question for w in off_topic_patterns)

    # 6. Product shopping & styling inquiry
    is_product_inquiry = (
        any(re.search(rf"\b{re.escape(term)}\b", question) for term in (
            "áo", "quần", "khoác", "sơ mi", "polo", "thun", "len", "nỉ", "hoodie", "jeans", "jean",
            "kaki", "âu", "short", "sooc", "giày", "dép", "balo", "túi", "ví", "thắt lưng",
            "dây lưng", "nón", "mũ", "tất", "vớ", "bộ", "outfit", "set", "phụ kiện",
            "cotton", "linen", "phối đồ", "gợi ý đồ", "gợi ý trang phục"
        )) or any(p in question for p in ("gợi ý", "tư vấn áo", "tư vấn quần", "mẫu nào đẹp", "có mẫu", "mẫu mới", "bán chạy"))
    ) and not (is_shipping_inquiry and not any(w in question for w in ("gợi ý", "phối", "mẫu", "tìm")))
    followup = shopping_followup(raw_text, history)
    is_product_inquiry = is_product_inquiry or (followup is not None and not is_size_inquiry)
    is_off_topic_query = is_off_topic_query and not (is_product_inquiry or is_policy)
    is_catalog_count = catalog_count_question(raw_text)
    product_reference = extract_product_ref_index(raw_text) is not None
    is_inventory = (is_inventory_inquiry(raw_text) or product_reference) and not is_off_topic_query
    product_matches = []
    matches = []
    instruction = ""
    knowledge_context = []
    exact_rule = None if recall else find_exact_response_rule(payload.message)
    try:
        if not recall and (style or wants_outfit(raw_text) or (followup and wants_outfit(followup))):
            if not style and history_rows and (followup or re.search(r"ảnh|như trên|bộ đó|bộ này", question)):
                style = next((row["style"] for row in history_rows if row.get("style")), "")
            product_matches = outfit(followup or raw_text, style)
            matches = [product_evidence(row) for row in product_matches]
            instruction = ("Mở đầu bằng nhận xét về màu sắc, phom và phong cách trong ảnh. "
                           "Không suy đoán về người trong ảnh. " if style else "")
            if product_matches:
                total = sum(row["price"] for row in product_matches)
                instruction += ("Đề xuất một bộ từ đúng hai món, mỗi tên một dòng, chọn màu và "
                                "giải thích cách phối. Nêu tổng giá từ " + f"{total:,}".replace(",", ".")
                                + " đ chưa gồm vận chuyển. Không khẳng định mẫu trong ảnh được bán tại shop.")
            else:
                instruction += ("Chưa tìm được bộ đủ hai món theo yêu cầu. Tư vấn cách phối chung và hỏi "
                                "khách có muốn đổi tiêu chí không. Không nêu tên hay giá sản phẩm.")
        elif recall:
            instruction = ("Khách muốn nhớ lại câu hỏi liền trước. Nhắc lại nguyên văn nội dung trong "
                           "<cau_hoi_truoc> trong một câu, không trả lời lại yêu cầu đó. 'j' có nghĩa là 'gì'."
                           if previous else "Chưa có câu hỏi trước đó trong cuộc trò chuyện này. Không đoán.")
        elif store_location_question(raw_text):
            instruction = "Giải thích FashionHub chỉ bán trực tuyến và hướng dẫn mua trên website."
        elif exact_rule:
            matches = [{"id": exact_rule["id"], "document_id": exact_rule["id"],
                        "title": exact_rule["title"], "content": exact_rule["content"],
                        "score": 1.0, "kind": "knowledge"}]
            knowledge_context = [exact_rule["answer"]]
            instruction = "Diễn đạt câu trả lời theo thông tin quản trị TL1. Giữ đúng nội dung."
        elif is_greeting:
            instruction = "Đáp lại lời chào hoặc lời gọi thật tự nhiên, ngắn gọn và mời khách nói tiếp."
        elif is_catalog_count:
            count, live = catalog_product_count()
            if count or live:
                context = (f"Catalog cửa hàng có {count} sản phẩm đang hiển thị." if live else
                           f"Chỉ mục gần nhất có {count} sản phẩm. Chưa xác nhận số hiện tại.")
                matches = [{"title": "Thống kê danh mục cửa hàng", "content": context,
                            "source_url": "/products", "score": 1.0, "kind": "knowledge"}]
                knowledge_context = [context]
                instruction = "Dùng duy nhất thống kê TL1. Không cộng các mẫu trong lịch sử."
            else:
                instruction = "Chưa lấy được tổng số sản phẩm. Không đoán số lượng."
        elif is_off_topic_query:
            instruction = "Từ chối ngắn gọn câu hỏi ngoài phạm vi và mời khách hỏi về mua sắm."
        else:
            target = resolve_product_for_inventory(raw_text, conversation_id) if is_inventory else None
            if target:
                item = query_live_inventory(target, raw_text)
                if item is None:
                    instruction = "Chưa tìm thấy mẫu này trong danh mục. Hỏi xem khách muốn tìm mẫu tương tự không."
                else:
                    product_matches = [item]
                    matches = [product_evidence(item)]
                    instruction = ("Dùng tồn có thể bán của đúng màu và size trong lượt này. "
                                   "Không hứa giữ hàng hoặc lấy giá và tồn từ lịch sử.")
            elif is_inventory and (product_reference or not is_product_inquiry):
                instruction = "Hỏi khách tên hoặc mã của sản phẩm cần kiểm tra giá và tồn kho."
            elif re.fullmatch(r"(?:(?:tôi|mình|tớ|em|anh|chị|cần|muốn|tìm|mua|cho|cái|một)\s+)*"
                              r"(?:áo|quần)[.!? ]*", question):
                instruction = ("Khách mới nói loại đồ chung. Hỏi một câu thân thiện về dịp mặc hoặc kiểu đồ, "
                               "gợi mở vài lựa chọn khác nhau. Chưa liệt kê sản phẩm cụ thể.")
            elif is_product_inquiry:
                product_query = followup or raw_text
                candidates = retrieve_products(product_query, limit=12)
                product_matches = choose_products(raw_text, refresh_live_products(candidates, product_query), provider)
                matches = [product_evidence(row) for row in product_matches]
                if not product_matches:
                    instruction = ("Chưa tìm thấy mẫu khớp yêu cầu trong lượt này. Không giới thiệu lại các mẫu "
                                   "từ lịch sử. Hỏi xem khách có muốn cân nhắc phương án gần nhất không.")
                else:
                    instruction = ("Tư vấn theo các mẫu đã kiểm tra ở lượt này. Mở đầu bằng lựa chọn "
                                   "bạn ưu tiên và lý do, giúp khách phân biệt các mẫu. "
                                   "Không dùng tên đợt giảm giá để suy ra kiểu áo.")
                if is_policy:
                    matches.extend({**row, "kind": "knowledge"} for row in retrieve(search_query, limit=2))
            elif (is_cart_inquiry or is_order_inquiry) and not is_policy:
                path = "/cart" if is_cart_inquiry else "/account/orders"
                instruction = (f"Hướng dẫn khách mở {path}. Không khẳng định trạng thái "
                               "giỏ hàng hoặc đơn hàng khi chưa có dữ liệu cá nhân.")
            elif is_payment_inquiry and not is_policy:
                instruction = "Các lựa chọn checkout trong hệ thống là COD và PayOS."
            else:
                matches = [{**row, "kind": "knowledge"} for row in retrieve(search_query, limit=3)]
    except (RuntimeError, httpx.HTTPError, HTTPException) as error:
        if isinstance(error, HTTPException) and error.status_code < 500:
            raise
        logger.warning("Chat retrieval unavailable: %s", type(error).__name__)
        matches, product_matches = [], []
        instruction = "Chưa truy cập được dữ liệu cửa hàng. Nêu rõ giới hạn này và đề nghị thử lại."

    if not knowledge_context:
        knowledge_context = [f"{row['title']}: {row['content']}" for row in matches if row.get("kind") == "knowledge"]
    sources = cite_sources(matches)
    for selected_provider, selected_model in options:
        ensure_active()
        try:
            generation = generate_ai_chat(
                raw_text, history, knowledge_context, product_matches,
                system_instruction=instruction, customer_context=customer_context,
                provider=selected_provider, model=selected_model, previous_question=previous,
                attempts=1 if len(options) > 1 or style else 2, style=style, before_retry=ensure_active,
            )
            response_text = normalize_answer(generation.text, sources)
            if response_text:
                break
        except HTTPException as exc:
            if exc.status_code < 500:
                raise
            logger.warning("Chat model unavailable: %s/%s", selected_provider, selected_model)
    else:
        raise HTTPException(status_code=503, detail="Trợ lý chưa nhận được phản hồi từ AI. Bạn thử gửi lại nhé.")
    if len(product_matches) > 1:
        product_matches = ordered_products(response_text, product_matches)
        order = {str(item["source_id"]): i for i, item in enumerate(product_matches)}
        sources.sort(key=lambda row: order.get(row["documentId"], len(order)))
    metadata = dict(answerOrigin="MODEL", provider=selected_provider, requestedModel=model,
                    actualModel=generation.model, upstreamProvider=generation.upstream_provider,
                    promptTokens=generation.prompt_tokens, completionTokens=generation.completion_tokens)
    if style:
        metadata["style"] = style
    metadata["latencyMs"] = round((perf_counter() - started) * 1000)
    message_id = uuid4()
    with connection() as db:
        # Claim this turn atomically. A stopped or superseded response must not enter memory.
        if payload.requestId and not db.execute(
            "UPDATE conversations SET active_request_id=NULL WHERE id=%s AND active_request_id=%s RETURNING id",
            (conversation_id, payload.requestId),
        ).fetchone():
            raise HTTPException(409, "Đã dừng phản hồi.")
        db.execute(
            "INSERT INTO chat_messages(id,conversation_id,role,content,created_at) "
            "VALUES (%s,%s,'USER',%s,clock_timestamp())",
            (uuid4(), conversation_id, raw_text),
        )
        message = db.execute(
            "INSERT INTO chat_messages(id,conversation_id,role,content,answer_meta,created_at) "
            "VALUES (%s,%s,'ASSISTANT',%s,%s,clock_timestamp()) RETURNING created_at",
            (message_id, conversation_id, response_text, Jsonb(metadata)),
        ).fetchone()
        for source in sources:
            db.execute(
                "INSERT INTO chat_message_sources "
                "(id,message_id,title,excerpt,relevance_score,source_url,image_url,citation,source_ref) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (uuid4(), message_id, source["title"][:250], source["excerpt"], source["relevanceScore"],
                 source["url"], source["imageUrl"], source["citation"], source["documentId"]),
            )
        suggested_ids = [UUID(str(row["source_id"])) for row in product_matches]
        for position, product_id in enumerate(suggested_ids):
            db.execute(
                "INSERT INTO chat_message_product_suggestions "
                "(message_id,product_id,position) VALUES (%s,%s,%s) ON CONFLICT DO NOTHING",
                (message_id, product_id, position),
            )
        db.execute("UPDATE conversations SET updated_at=clock_timestamp() WHERE id=%s", (conversation_id,))
    logger.info("Chat origin=%s sources=%d products=%d latency_ms=%d", metadata["answerOrigin"],
                len(sources), len(suggested_ids), metadata["latencyMs"])
    return ok({
        "id": message_id, "conversationId": conversation_id, "role": "ASSISTANT",
        "content": response_text, **metadata, "sources": sources,
        "suggestedProductIds": suggested_ids, "createdAt": message["created_at"],
    })


def conversation_messages(db, conversation_id: UUID, *, limit: int | None = None, offset: int = 0) -> list[dict]:
    messages = db.execute(
        'SELECT id,role,content,answer_meta,created_at AS "createdAt" FROM chat_messages '
        "WHERE conversation_id=%s ORDER BY created_at,id LIMIT %s OFFSET %s", (conversation_id, limit, offset),
    ).fetchall()
    if not messages:
        return []
    message_ids = [row["id"] for row in messages]
    sources = {}
    for row in db.execute(
        """
        SELECT s.message_id,coalesce(s.source_ref,s.document_id::text,s.id::text) AS "documentId",
           s.title,s.excerpt,s.relevance_score AS "relevanceScore",s.source_url AS url,
           s.image_url AS "imageUrl",s.citation
        FROM chat_message_sources s WHERE s.message_id=ANY(%s) ORDER BY s.citation NULLS LAST,s.id
        """, (message_ids,),
    ).fetchall():
        sources.setdefault(row.pop("message_id"), []).append(row)
    suggestions = {}
    for row in db.execute(
        "SELECT s.message_id,s.product_id FROM chat_message_product_suggestions s "
        "WHERE s.message_id=ANY(%s) ORDER BY s.position",
        (message_ids,),
    ).fetchall():
        suggestions.setdefault(row["message_id"], []).append(row["product_id"])
    for message in messages:
        message.update(message.pop("answer_meta") or {})
        if message["role"] == "ASSISTANT":
            message["sources"] = sources.get(message["id"], [])
            message["suggestedProductIds"] = suggestions.get(message["id"], [])
    return messages

@app.get("/api/v1/chat/conversations")
def conversations(user: dict = Depends(current_user)):
    if user is None:
        raise HTTPException(status_code=401, detail="Authentication required")
    with connection() as db:
        rows = db.execute(
            'SELECT id,created_at AS "createdAt",updated_at AS "updatedAt" '
            "FROM conversations WHERE user_id=%s ORDER BY updated_at DESC",
            (UUID(user["sub"]),),
        ).fetchall()
    return ok(rows)


@app.get("/api/v1/chat/conversations/{conversation_id}")
def conversation(conversation_id: UUID, user: dict | None = Depends(current_user)):
    owner = UUID(user["sub"]) if user else None
    with connection() as db:
        row = db.execute(
            "SELECT id,user_id FROM conversations WHERE id=%s", (conversation_id,)
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Conversation not found")
        if row["user_id"] != owner:
            raise HTTPException(status_code=403, detail="Conversation does not belong to user")
        messages = conversation_messages(db, conversation_id)
    return ok({"id": conversation_id, "messages": messages})


def admin_page(rows: list[dict], page: int, size: int, total: int):
    return ok({"content": rows, "page": page, "size": size, "totalElements": total,
               "totalPages": (total + size - 1) // size, "last": page * size >= total})


@app.get("/api/v1/admin/ai-conversations")
def admin_conversations(page: int = Query(1, ge=1, le=1000000), _: dict = Depends(admin_user)):
    size = 10
    with connection() as db:
        total = db.execute("SELECT count(*) AS n FROM conversations").fetchone()["n"]
        rows = db.execute(
            'SELECT c.id,c.updated_at AS "updatedAt", '
            '(SELECT count(*) FROM chat_messages m WHERE m.conversation_id=c.id) AS "messageCount" '
            'FROM conversations c ORDER BY c.updated_at DESC,c.id LIMIT %s OFFSET %s',
            (size, (page - 1) * size),
        ).fetchall()
    return admin_page(rows, page, size, total)


@app.get("/api/v1/admin/ai-conversations/{conversation_id}")
def admin_conversation(conversation_id: UUID, page: int = Query(1, ge=1, le=1000000),
                       _: dict = Depends(admin_user)):
    size = 20
    with connection() as db:
        row = db.execute(
            "SELECT (SELECT count(*) FROM chat_messages WHERE conversation_id=c.id) AS n "
            "FROM conversations c WHERE c.id=%s", (conversation_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Conversation not found")
        messages = conversation_messages(db, conversation_id, limit=size, offset=(page - 1) * size)
    return admin_page(messages, page, size, row["n"])
