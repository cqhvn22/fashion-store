# Trợ lý FashionHub và dữ liệu truy xuất

## Từ dữ liệu tới câu trả lời

1. Admin quản lý tài liệu tại /admin/knowledge. Xem frontend/src/features/admin/AdminKnowledgeManager.tsx và ai-service/app/main.py. Các thao tác thay đổi tài liệu cập nhật chỉ mục. Chỉ tài liệu đang hiển thị mới đủ điều kiện truy xuất. Migration V7 của AI lưu lịch sử seed để tài liệu đã xóa không tự tạo lại khi chạy lại ứng dụng.
2. Trong ai-service/app/services/knowledge.py, tài liệu được chia đoạn, mặc định 800 ký tự, chồng 120. Ollama tạo embedding. PostgreSQL fashion_ai lưu vector dạng DOUBLE PRECISION[]. Python tính độ tương đồng cosine kết hợp tín hiệu từ khóa. Khi nhúng lỗi, tác vụ nền thử lại. Số tài liệu, đoạn và vector có thể khác nhau.
3. Catalog thông báo thay đổi qua AiIndexNotifier và API nội bộ reindex. Đồng bộ định kỳ đối chiếu nội dung với chỉ mục để xử lý thay đổi bị bỏ lỡ. Việc lập chỉ mục có độ trễ. refresh_live_products lấy lại sản phẩm từ Catalog trước khi đưa giá, biến thể và tồn vào ngữ cảnh. Không dùng giá do chatbot trả lời để tính tiền. Order kiểm tra dữ liệu khi mua.
4. Xem conversation.py, model.py và main.py trong ai-service/app và thư mục services. Luồng chat phân tích câu hỏi và lịch sử, lấy ngữ cảnh, tạo prompt và trả nội dung cùng sources. MODEL dùng mô hình sinh, xem actualModel vì tuyến miễn phí có thể thay đổi. RULE dùng quy tắc xác định. NO_RESULTS biểu thị thiếu căn cứ. Lỗi HTTP là lỗi xử lý riêng.
5. Xem /health tại cổng 8000 và GET /api/v1/admin/ai/index-status qua Gateway với JWT ADMIN. Đối chiếu số vector, tài liệu, thời gian đồng bộ và lỗi. Khi thiếu vector kiểm tra Ollama, tên mô hình và kết nối từ container. Khi MODEL lỗi kiểm tra OpenRouter, hạn mức và độ trễ. Không gửi khóa, thông tin khách hoặc dữ liệu nhạy cảm trong câu hỏi demo.

## Ba tình huống trình bày

Dùng máy demo và ghi lại giá trị ban đầu. Mở cuộc trò chuyện mới ở mỗi lần so sánh để tách ảnh hưởng của lịch sử.

- Hỏi “Áo Polo Demo 3370 size M giá bao nhiêu và còn mấy chiếc?”. Đổi giá biến thể M trong quản trị, kiểm tra trang chi tiết rồi hỏi lại. Đối chiếu nguồn, giá và tồn. Khôi phục giá.
- Hỏi “Điều kiện miễn phí vận chuyển là gì?”. Sửa một câu riêng biệt trong tài liệu vận chuyển, lưu, chờ chỉ mục cập nhật và hỏi lại về câu đó. Kiểm tra tiêu đề nguồn rồi hoàn nguyên. Sửa văn bản chính sách chỉ tác động tri thức, phí thực tế vẫn theo quy tắc của Order.
- Hỏi “Thời tiết Hà Nội hôm nay thế nào?”. Mong đợi NO_RESULTS và danh sách nguồn trống. Kiểm tra JSON bằng DevTools → Network → chat.

Xem [kiểm thử](TESTING.md) để chạy bộ 30 câu thật và kiểm tra vòng đời tài liệu tự động. Kết quả kiểm tra nguồn và từ khóa không bảo đảm mọi câu trong nội dung đều chính xác.
