# Các bước xây dựng và kiểm chứng AI RAG

Lệnh PowerShell chạy tại thư mục gốc project. Xem [đánh giá và giới hạn](ai-rag-audit.md).

## 1. Chuẩn bị dữ liệu

- `ai-service/atino_products.xlsx`: file dùng để nhập dữ liệu ATINO ban đầu vào Catalog DB; không được đọc trong luồng AI đang chạy.
- Catalog nội bộ `/api/v1/internal/ai-products`: nguồn sản phẩm duy nhất của chỉ mục AI, đọc từ Catalog DB.
- `knowledge_documents`: tài liệu/chính sách do admin quản lý. Quy tắc “Nếu user nói… / Trả lời là…” được dùng làm ngữ cảnh cho mô hình trả lời.

`app/ingestion/workbook.py` phục vụ bước nhập ban đầu. Mọi cập nhật về sản phẩm sau đó thực hiện trong Catalog DB qua giao diện/API quản trị; AI đồng bộ từ feed Catalog.

## 2. Cấu hình provider

Đặt trong `.env` ở gốc project:

```dotenv
AI_PROVIDER=openrouter
AI_CHAT_MODEL=openrouter/free
OLLAMA_BASE_URL=http://host.docker.internal:11435
OPENROUTER_API_KEY=<khóa của bạn>
AI_EMBEDDING_MODEL=qwen3-embedding:0.6b
```

Có thể thêm `GEMINI_API_KEY` riêng để dùng Gemini. Chỉ khai báo khóa trong môi trường máy chủ. Sau khi thêm khóa, tạo lại container AI Service để nhận biến mới. Trong **Admin → Nội dung trợ lý → Mô hình trả lời**, chọn nhà cung cấp, nhập mã mô hình rồi lưu. Cấu hình lưu trong PostgreSQL có hiệu lực từ lượt tiếp theo và được ưu tiên hơn biến môi trường. API quản trị dùng GET và PUT tại `/api/v1/admin/ai/chat-settings`.

Chọn mô hình hỗ trợ ảnh, ví dụ `gemini-2.5-flash`. Với `openrouter/free`, mô hình thực tế có thể thay đổi từng lượt. Chuyển dự phòng giữa hai nhà cung cấp mặc định tắt. Khi bật, nếu bên chính lỗi, yêu cầu có thể được gửi sang bên còn lại, kể cả ảnh. Kiểm tra hạn mức và chi phí của cả hai trước khi bật. Ollama vẫn đảm nhiệm việc tạo vector.

## 3. Khởi động và lập chỉ mục

```powershell
pwsh -File scripts/setup/start-ollama-rag.ps1
docker compose -p fashionhub --env-file .env -f infrastructure/docker/compose.yaml up -d --build
docker compose -p fashionhub --env-file .env -f infrastructure/docker/compose.yaml ps
```

AI service chạy migration trong `ai-service/migrations`. `product_documents` lưu nội dung, hash, model embedding và vector; `knowledge_documents`/`knowledge_chunks` lưu tài liệu và các đoạn. `sync_all()` cập nhật theo ID/hash và xóa mục không còn trong snapshot nguồn xử lý thành công. Đồng bộ mặc định mỗi 90 giây.

Admin bấm **Cập nhật tri thức sản phẩm** (`POST /api/v1/admin/ai/reindex`), xem `GET /api/v1/admin/ai/index-status`; các API yêu cầu JWT ADMIN. Tài liệu admin có thao tác thêm, sửa, ẩn/xóa và lập lại chỉ mục. `/health` chỉ báo tình trạng cơ bản; xác nhận số mục và lỗi trong trang quản trị.

## 4. Luồng câu hỏi

1. Frontend gửi `POST /api/v1/chat` qua Gateway.
2. Trợ lý đọc tối đa 16 tin gần nhất trong cùng hội thoại. Hỏi lại nội dung vừa nhắn sẽ lấy câu hỏi trước đó. Quy tắc của admin và tài liệu liên quan được chuyển vào ngữ cảnh.
3. AI Service lọc theo loại, giá, màu và kích cỡ rồi đối chiếu biến thể còn hàng với Catalog. Khi khách muốn phối cả bộ, dịch vụ tìm áo và quần riêng rồi kiểm tra tổng giá theo ngân sách.
4. Khách có thể chọn ảnh JPG, PNG hoặc WebP tối đa 8 MB. Trình duyệt thu nhỏ và mã hóa lại ảnh trước khi gửi. Mô hình phân tích phong cách trước khi tìm sản phẩm. FashionHub lưu mô tả để trò chuyện tiếp, không lưu ảnh trong lịch sử.
5. Kết quả gồm câu trả lời AI, tên nhà cung cấp, mã mô hình và nguồn tham khảo. Khi hết lượt thử mà chưa nhận được phản hồi, API trả 503 và khách có thể thử lại.
6. Khi đang chờ, bấm **Dừng** để nhập câu khác. Trình duyệt hủy kết nối và gửi `POST /api/v1/chat/stop` kèm `conversationId` và `requestId`. Máy chủ bỏ qua kết quả của lượt đã dừng. Yêu cầu mà nhà cung cấp đã nhận vẫn có thể được xử lý và tính phí.

## 5. Kiểm thử

```powershell
docker compose -p fashionhub --env-file .env -f infrastructure/docker/compose.yaml exec ai-service python -m eval.retrieval
docker run --rm -v "${PWD}/ai-service/tests:/app/tests:ro" fashionhub-ai-service python -m unittest discover -s tests -v
```

Bộ `ai-service/eval/retrieval_cases.json` kiểm tra top 5, câu hỏi tự nhiên có ràng buộc và câu không có kết quả. Trên giao diện, hỏi câu thật và đối chiếu `answerOrigin=MODEL`, `[SP/TL]`, giá và link với Catalog. Thử thiếu dữ liệu, provider lỗi, sửa/ẩn tài liệu và cập nhật sản phẩm. Mở rộng bộ nhãn từ câu hỏi người dùng, đo groundedness, p95 và lỗi theo [Microsoft RAG evaluators](https://learn.microsoft.com/en-us/azure/foundry/concepts/evaluation-evaluators/rag-evaluators).

## 6. Hướng mở rộng

Benchmark rồi cân nhắc pgvector/HNSW khi corpus tăng. Lưu trạng thái đồng bộ vào DB/queue bền vững; ghi request ID, model trả về thực tế, số nguồn và thời gian xử lý mà không log khóa/dữ liệu cá nhân. Thử prompt injection theo [OWASP LLM01](https://genai.owasp.org/llmrisk/llm01-prompt-injection/). Kiểm chứng sản phẩm đã gỡ khỏi Catalog cũng biến mất khỏi chỉ mục AI.
