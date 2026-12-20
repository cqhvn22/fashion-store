# Minh chứng đề xuất cho báo cáo Word

Mỗi ảnh nên có chú thích phiên bản, môi trường, thời điểm, thao tác và kết quả. Dùng tài khoản demo, che email cá nhân, địa chỉ, JWT, QR đăng nhập, cookie, file .env và thông tin runner. Không dùng hình giả lập để chứng minh chạy thật.

| Hình | Nội dung cần lấy | Điểm đối chiếu |
|---|---|---|
| 6.1–6.2 | docker ps và scripts/health-check.ps1 | Trạng thái, cổng, 8 kiểm tra |
| 6.3–6.6 | Tìm, lọc, chọn biến thể, giỏ và đơn COD thử | SKU, giá, mã đơn, lịch sử |
| 6.8–6.11 | Admin sản phẩm, kho, đơn, thông báo | Tồn trước và sau, chỉ xác nhận thu tiền trên dữ liệu demo |
| 6.12–6.15 | Hồ sơ, địa chỉ, giỏ, yêu thích | Dữ liệu thử trước và sau |
| 6.16–6.18 | Actions CI, deploy, history.jsonl và docker ps | Đúng nhánh, commit, chỉ Catalog thay tag trong demo V2 |
| 6.19–6.21 | V1, V2, khôi phục cùng SKU M | 3 còn hàng có cảnh báo ở V2, 8 và 0 không bật |
| 6.22a–c | Chat có nguồn, câu thiếu căn cứ, admin kho tri thức | Đối chiếu nguồn và chỉ mục sau sửa |
| 6.23 | Grafana và Prometheus Targets | 7 mục scrape, phiên bản, JVM, Kafka, pool |
| 6.24 | Grafana sau truy vấn web và chatbot | CPU, RAM, RPS, p50, p95, p99, 4xx và 5xx |
| 6.25 | Lab và JUnit | 403, idempotency, replay, mua đồng thời, phục hồi |
| 6.26–6.28 | Vitest, Vite build, pytest | Số test, thời gian và cảnh báo |
| 6.29 | Bảng k6 và đối chiếu kho | levels.csv, actions.csv và summary.csv |
| 6.30 | Đánh giá AI thật | Tách MODEL, NO_RESULTS, lỗi HTTP và RULE ở lab |

## Bảng dùng trong Word

Xem [kết quả đo](IMPLEMENTATION_STATUS.md). Dùng Excel nhập CSV UTF-8 với dấu phẩy phân cột và dấu chấm thập phân. Làm tròn hai chữ số. Ghi rõ các phân vị là trung bình ba lượt và môi trường dùng chung máy. Không đối chiếu dashboard project chính với số k6 của lab. Ảnh Actions và rollback tự động chỉ bổ sung khi đã thực hiện trên runner.

Gói Evidence.zip của lần chạy này chứa các tệp k6, kết quả AI đã ẩn email, trích đoạn build, restore, health, kiểm thử lab, proof và lịch sử deploy. Các tệp gốc trong .ops chỉ lưu nội bộ. Không gửi nguyên thư mục đó.
