# Đánh giá AI RAG FashionHub

Ngày kiểm tra: 15/11/2026. Phạm vi: mã nguồn, unit test và chạy thực tế trên Docker. Provider tạo câu trả lời là **OpenRouter**; embedding dùng `qwen3-embedding:0.6b` qua Ollama. Không có chứng nhận chung tên “chuẩn quốc tế RAG”; cần đánh giá riêng truy xuất, tính bám nguồn, an toàn và vận hành.

## Luồng hiện tại

```mermaid
flowchart LR
  C[Catalog DB] --> F[Catalog API nội bộ]
  F --> S[Đồng bộ theo ID và hash]
  S --> E[Ollama embedding]
  E --> D[(PostgreSQL fashion_ai)]
  K[Tài liệu admin đang bật] --> D
  U[Câu hỏi] --> R[Lọc và truy xuất]
  D --> R
  R --> O[OpenRouter: model cấu hình]
  O --> A[Trả lời kèm mã nguồn SP/TL]
```

## Đã khắc phục

| Vấn đề | Hiện trạng |
| --- | --- |
| Tự đổi model | OpenRouter chỉ gọi `AI_CHAT_MODEL`, thử lại tối đa một lần khi lỗi tạm thời. Không tự chuyển sang `openrouter/free`. Lỗi provider trả 503. |
| Câu trả lời như viết sẵn | Câu hỏi có sản phẩm/tài liệu phù hợp gửi đến OpenRouter. Quy tắc phản hồi chính xác của admin là luồng riêng với `answerOrigin=RULE`; không có kết quả là `NO_RESULTS`. |
| Chính sách cứng trong prompt | Prompt lấy chính sách từ tài liệu admin đang bật. Quy tắc phản hồi chính xác không lẫn vào truy xuất ngữ nghĩa. |
| Nguồn khó đối chiếu | Ngữ cảnh, API và giao diện dùng `[SP1]` cho sản phẩm, `[TL1]` cho tài liệu. |
| Gợi ý sản phẩm không liên quan | Truy xuất có ngưỡng điểm tối thiểu; ràng buộc giá/size/màu có thể trả rỗng. |

## Bằng chứng chạy thực tế

- AI image build thành công; **12 unit test Python qua**; frontend build thành công.
- Trong lần kiểm tra cũ, chỉ mục có 280 sản phẩm Catalog và 280 mục workbook. Từ migration V5, chỉ còn sản phẩm Catalog; XLSX là file nhập ban đầu.
- Bộ đánh giá `ai-service/eval/retrieval_cases.json` có 10 ca: 5 tên chính xác, 4 câu tự nhiên có ràng buộc, 1 câu không có kết quả. **10/10 qua**, exact recall@5 = 1,0; p50 2,48 giây, tối đa 4,17 giây trên máy kiểm tra. Bộ nhỏ chưa đại diện lưu lượng thật.
- Câu “Áo phông nào mặc mát dưới 200k?” gọi OpenRouter thật, trả 3 nguồn và `answerOrigin=MODEL` sau khoảng 12,5 giây. Câu “Áo xanh neon dưới 1000đ size 4XL” trả `NO_RESULTS`, không bịa sản phẩm.

## Giới hạn còn lại

1. Vector ở `DOUBLE PRECISION[]`, chấm điểm trong Python sau khi đọc bảng. Cần benchmark và pgvector/ANN khi tập dữ liệu tăng mạnh.
2. Bộ 10 ca mới kiểm tra retrieval; chưa đo độ đúng từng mệnh đề, p95, lỗi provider hay prompt injection trên tập lớn. Mã `[SP/TL]` cho biết nguồn đưa vào prompt, **không tự chứng minh** mọi phát biểu của model.
3. Prompt coi tài liệu truy xuất là dữ liệu không đáng tin, nhưng prompt đơn lẻ không loại bỏ hết prompt injection.
4. Trạng thái job đồng bộ nằm trong RAM. Provider/model của mỗi lượt chỉ có ở phản hồi trực tiếp, chưa lưu trong lịch sử DB. `/health` chưa kiểm tra toàn bộ dependency.
5. Chỉ mục phụ thuộc feed Catalog và embedding Ollama; cần giám sát để phát hiện chậm đồng bộ khi một trong hai dịch vụ lỗi.

Tiêu chí mở rộng: [Microsoft RAG evaluators](https://learn.microsoft.com/en-us/azure/foundry/concepts/evaluation-evaluators/rag-evaluators), [OWASP LLM01](https://genai.owasp.org/llmrisk/llm01-prompt-injection/), [pgvector](https://github.com/pgvector/pgvector). Xem [hướng dẫn dựng và kiểm chứng](ai-rag-build-guide.md).

## Nâng cấp tháng 12/2026

- Tìm kiếm kết hợp ngữ nghĩa, từ khóa tiếng Việt và đối sánh tên chính xác. Danh sách ứng viên được xác minh đồng thời qua API Catalog trước khi chọn mẫu trả lời. Màu, kích cỡ, giá và số lượng bán được đối chiếu trên cùng biến thể.
- Tra cứu tồn kho dùng API công khai của Catalog, đọc theo mã sản phẩm hoặc tham chiếu của lượt tư vấn gần nhất. Khi mã tham chiếu mơ hồ, trợ lý hỏi lại. Kết quả giá và tồn tại thời điểm trả lời có thể thay đổi trước khi đặt hàng.
- Đồng bộ Catalog đối chiếu tính đầy đủ của bản ghi phân trang và cập nhật chỉ mục trong một giao dịch. Lỗi tạo embedding giữ nguyên chỉ mục còn dùng được. Kết quả đồng bộ gần nhất được lưu trong PostgreSQL để theo dõi sau khi khởi động lại.
- Với câu trả lời tạo bởi model, lịch sử lưu nguồn, mã trích dẫn, model thực tế, nhà cung cấp, số token nếu có và thời gian xử lý. Trang Hội thoại AI hiển thị các chi tiết này. Tài liệu truy xuất và thông tin hạng khách được đóng gói như dữ liệu tham khảo. Frontend chỉ tạo liên kết từ nguồn do máy chủ cung cấp.
- Bài kiểm tra retrieval chạy qua xác minh Catalog hiện tại và báo Recall@5, MRR@5 cùng thời gian p50/p95. Phát biểu của model vẫn cần xem xét theo nội dung nguồn. Chỉ mục hiện dùng PostgreSQL và so sánh vector trong ứng dụng.

Chạy đánh giá với stack local đang hoạt động và chỉ mục đã đồng bộ.

```powershell
docker compose -p fashion-codex --env-file .env -f infrastructure/docker/compose.yaml exec -T ai-service python -m eval.retrieval
```
