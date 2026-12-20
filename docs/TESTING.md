# Kiểm thử FashionHub

Chạy PowerShell 7 từ thư mục gốc sau [cài đặt](INSTALL.md). Kiểm tra docker info, dung lượng và tài nguyên trước khi bật thêm lab.

## Build và kiểm thử tự động

```powershell
docker build -f backend/verify.Dockerfile backend
Push-Location frontend
npm ci
npm test -- --maxWorkers=2 --minWorkers=1
npm run build
Pop-Location
Push-Location ai-service
../.ops/venv/Scripts/python.exe -m compileall -q app
../.ops/venv/Scripts/python.exe -m pytest -q
Pop-Location
pwsh -File scripts/health-check.ps1
```

JUnit bao phủ cache và thanh toán, không thay thế kiểm thử PayOS thật. Vitest và pytest có dùng dữ liệu giả lập. Health kiểm tra 5 ứng dụng Quarkus, FastAPI, HTML và truy vấn sản phẩm qua Nginx.

## Lab độc lập

Dùng Docker Compose hỗ trợ !override. Build trước để có ảnh latest từ cùng mã V1. Lab có project, dữ liệu, cổng và tài khoản riêng. Chạy tuần tự. Không đổi tên project hay trỏ lab_test.py vào hệ thống chính.

```powershell
docker compose --env-file .env -f infrastructure/docker/compose.yaml build
pwsh -File scripts/lab.ps1 start
python -X utf8 scripts/lab_test.py
python -X utf8 scripts/rag_lab.py
python scripts/lab_test.py postman
```

- lab_test.py tạo tài khoản thử, dùng API đăng nhập, yêu cầu 403 khi USER truy cập /admin/orders, gửi cùng khóa đặt COD hai lần và so mã đơn. Kiểm tra số tồn qua DB Catalog sau đặt và hủy, đọc thông báo, phát lại event cùng ID rồi đếm bản ghi. Số người mua đồng thời bằng tồn ban đầu cộng hai. Sau khi hủy các đơn thành công, tồn phải trở về ban đầu. Đo đường gRPC qua kết quả nghiệp vụ, không thu trace từng gói.
- Bước cuối dừng AI và Notification của lab, thử danh sách, mua và hủy, sau đó khởi động lại trong finally và đợi thông báo Kafka. Lab cấu hình dead-letter queue cho sự kiện sai định dạng. Nếu bị ngắt giữa chừng chạy lại lab.ps1 start và kiểm tra số tồn trước khi chạy lại.
- rag_lab.py cần Ollama. Kiểm tra index, thêm, sửa, ẩn, xóa tài liệu, RULE và biến động giá, tồn của sản phẩm thử. Đây là kiểm thử truy xuất và dữ liệu trực tiếp, không đánh giá văn phong mô hình.
- Import docs/api/FashionHub.postman_collection.json và .ops/Lab.postman_environment.json vào Postman. Chọn đúng môi trường 127.0.0.1:18080, chạy lần lượt và chờ Kafka trước bước lấy thông báo. File mẫu docs/api/FashionHub.postman_environment.json dùng khi tự điền dữ liệu. Không chia sẻ file môi trường đã tạo.

## k6

```powershell
pwsh -File scripts/run-load-tests.ps1 -Smoke
pwsh -File scripts/run-load-tests.ps1
pwsh -File scripts/lab.ps1 stop
```

Smoke là lượt ngắn riêng. Bài đầy đủ dùng 10, 30, 50 VU, mỗi mức ba lần. Mỗi vòng gọi danh sách, chi tiết, tìm cardigan có lọc size và giá, thêm giỏ, đặt COD rồi hủy, nghỉ một giây. Không gọi PayOS. Mỗi lượt mất ít nhất 150 giây. Không chạy đồng thời với deploy nếu cần so sánh mức tải.

Trong .ops/load-<thời điểm>, summary.csv và report.html chứa từng lượt. JSON có cả số liệu toàn phiên. Chỉ lấy steady_ms, steady_requests và steady_errors của các request bắt đầu trong 120 giây sau 30 giây làm nóng. Lỗi là HTTP khác 200. RPS tính trên request, không phải số đơn. levels.csv là trung bình cộng của ba lượt cho từng chỉ số kể cả phân vị. actions.csv tách sáu thao tác. Có thể tạo lại bằng python scripts/summarize-load.py .ops/load-<thời điểm>. Đỉnh CPU và RAM là tổng mẫu container fashionlab theo thời điểm từ docker stats, gồm warm-up, không gồm máy phát tải. Một lõi tương đương 100%. Kiểm tra before, after và stockOK. Dữ liệu đơn và sự kiện thử vẫn nằm trong volume lab sau khi stop.

## Mô hình thật

```powershell
python -X utf8 ai-service/eval/live.py
```

Gửi 30 câu tổng hợp từ vietnamese.json qua cổng 8080. Cần danh mục ATINO, Ollama, cấu hình mô hình và kết nối. Có ghi hội thoại thử và có thể tiêu thụ hạn mức nhà cung cấp. Xem .ops/rag-<thời điểm>/results.csv và results.json. Với câu có nguồn, URL phải chứa đoạn mong đợi và nội dung phải có từ khóa hoặc mã đúng. Câu ngoài phạm vi phải có NO_RESULTS và nguồn rỗng. Xem thêm origin, model, status, retrieval, passed và ms. Mã 0 chỉ lỗi gọi hoặc đọc phản hồi. Soát thủ công nội dung trước khi kết luận chất lượng.
