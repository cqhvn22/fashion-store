# Cài đặt FashionHub trên Windows 11

Dùng Docker Desktop ở chế độ Linux containers, Git, PowerShell 7.4+, Python 3.12, Node.js 22 và npm. Chạy từ thư mục gốc. Máy kiểm thử cấp cho Docker 12 CPU, 7,42 GiB RAM. Nên dành thêm dung lượng cho cache Maven, ảnh và bản sao lưu. Maven và Java 21 chạy trong Docker. Không cần Kubernetes.

## Cài mới

```powershell
docker info
docker compose version
pwsh -File scripts/setup.ps1
python -m venv .ops/venv
.ops/venv/Scripts/python.exe -m pip install -r ai-service/requirements.txt pytest
```

Chỉ chạy setup khi chuẩn bị máy. Nó sinh các khóa nội bộ, JWK và mật khẩu Grafana, tự tạo mật khẩu PostgreSQL cho file mới. Không đổi mật khẩu PostgreSQL trong file sau khi volume đã khởi tạo. Điền ADMIN_EMAIL và ADMIN_PASSWORD (ít nhất 12 ký tự) trước khi khởi động để tạo admin. Có thể bỏ trống cả hai để chỉ chạy dịch vụ. Tài khoản đã có sẽ không bị đặt lại mật khẩu.

- Muốn gửi thư thật, cấu hình RESEND_API_KEY và RESEND_FROM của tên miền đã xác minh. Demo nội bộ có thể để trống hai biến, bật REGISTRATION_MAILPIT_ENABLED=true và mở http://localhost:8025.
- Để trống các khóa PayOS khi chỉ thử COD. Giữ khóa ngoài Git. Mẫu dùng OpenRouter miễn phí, cần OPENROUTER_API_KEY. Nếu dùng Ollama cục bộ cho cả sinh và nhúng, chọn AI_PROVIDER=ollama và AI_CHAT_MODEL=qwen2.5:3b, tải cả hai mô hình trên cùng máy chủ.
- Cài Ollama. Script dưới chạy cổng 11435 và tải qwen3-embedding:0.6b nếu còn thiếu. Đổi ModelsPath nếu mô hình đã ở thư mục khác. Máy đang kiểm thử dùng D:\Fashion-OllamaModels.

```powershell
pwsh -File scripts/setup/start-ollama-rag.ps1 -ModelsPath "$HOME/Fashion-OllamaModels"
pwsh -File scripts/start.ps1 -Build
pwsh -File scripts/health-check.ps1
```

## Dữ liệu mẫu lần đầu

Mặc định `FASHIONHUB_DEMO=true` dành cho máy demo. Đặt `FASHIONHUB_DEMO=false` trong `.env` trước khi tạo volume PostgreSQL cho môi trường thật. Không mở máy demo ra Internet. Môi trường lab tắt nạp mẫu để giữ bộ kiểm thử độc lập.

Lần đầu chạy toàn bộ Compose, PostgreSQL đánh dấu các database mới. Sau khi Flyway tạo bảng, `demo-seed` nạp dữ liệu theo từng giao dịch và thoát với mã 0. Mỗi database ghi nhận hoàn tất trong cùng giao dịch với dữ liệu. Nếu một bước bị gián đoạn, chạy lại lệnh `up` để tiếp tục. AI Service khởi động sau đó, tự tạo tài liệu chính sách và đồng bộ danh mục. Muốn lập chỉ mục vector cần Ollama và mô hình embedding như hướng dẫn trên.

Bộ mẫu có 280 sản phẩm, 814 ảnh, 3.234 biến thể, 2 banner, khuyến mãi, tồn kho, 20 khách hàng, 120 đơn COD, 48 đánh giá, 96 giao dịch tích điểm, sổ địa chỉ, giỏ hàng, yêu thích và thông báo trong ứng dụng. Các đơn được tạo nội bộ, không gửi mail hay gọi PayOS.

Đăng nhập bằng `customer@example.invalid` hoặc `admin@example.invalid`. Nếu đã cấu hình `ADMIN_EMAIL` và `ADMIN_PASSWORD`, sử dụng admin đó thay cho admin mẫu và bỏ qua lệnh đọc mật khẩu admin. Mật khẩu ngẫu nhiên được lưu riêng trong volume `demo_credentials`. Chạy tại thư mục gốc trên máy demo và giữ kín kết quả.

```powershell
docker compose --env-file .env -f infrastructure/docker/compose.yaml logs demo-seed
docker compose --env-file .env -f infrastructure/docker/compose.yaml run --rm -T --no-deps --entrypoint cat demo-seed /credentials/customer
docker compose --env-file .env -f infrastructure/docker/compose.yaml run --rm -T --no-deps --entrypoint cat demo-seed /credentials/admin
```

Volume cũ không có dấu khởi tạo hoặc đã nạp xong sẽ được bỏ qua, kể cả khi xóa hết sản phẩm. Đổi biến cấu hình sau đó không tự thêm hoặc xóa dữ liệu. CI/CD chỉ gọi bước này khi khởi tạo hệ thống chưa có ứng dụng. Không dùng `down -v` để cập nhật vì lệnh đó xóa volume. Các lệnh thủ công trong `scripts/seed` có thể sửa dữ liệu và không cần chạy trong quy trình thông thường.

## Điểm truy cập

| Thành phần | Địa chỉ trên máy |
|---|---|
| Website, quản trị | http://localhost:3000 và /admin |
| API Gateway | http://localhost:8080/api/v1 |
| Gateway, Auth, Catalog, Order, Notification | HTTP 8080 đến 8084, đường dẫn /q/health và /q/metrics |
| AI | http://localhost:8000/health và /metrics |
| Prometheus | http://localhost:9090 |
| Grafana | http://localhost:3001/d/fashionhub |
| PostgreSQL | localhost:15432, trong Docker postgres:5432 |
| Kafka, gRPC | kafka:9092 và catalog-service:9000 trong Docker |
| Lab thử nghiệm | http://127.0.0.1:18080/api/v1 |

Nginx chuyển /api/v1 tới Gateway. Khi thử QR, dùng IP LAN và thêm đúng origin của frontend vào CORS_ORIGINS. Giới hạn truy cập mạng bằng firewall, chỉ mở 3000 cho thiết bị demo. Không công khai cổng quản trị, dữ liệu, metrics. Dùng HTTPS khi triển khai ra Internet.

## Dữ liệu

PostgreSQL chạy infrastructure/postgres/init/01-create-databases.sql lần đầu trên volume trống. Bốn dịch vụ Java dùng Flyway. AI dùng app/core/db.py và schema_migrations. V6.1 của Catalog chỉ chuẩn bị khóa ngoại khi chưa có bảng home_categories. Hai danh mục nền được tạo ở trạng thái ẩn. Trên bản đã có V7, migration này không chèn thêm dòng. AI V7 ghi nhận những ID đã seed để ngăn tài liệu mặc định bị xóa xuất hiện lại.

```powershell
pwsh -File scripts/backup-db.ps1
pwsh -File scripts/restore-db.ps1 -Source .ops/preflight -Sandbox -Prefix check01
pwsh -File scripts/stop.ps1
pwsh -File scripts/start.ps1
pwsh -File scripts/package-submission.ps1
```

Thay .ops/preflight bằng thư mục backup được in ra. Restore xác minh SHA-256 và tạo 5 database mới với tiền tố riêng. Sandbox dùng project fashionrestore, không công bố cổng PostgreSQL. Khi bỏ Sandbox, database mới nằm trong PostgreSQL chính. Tên trùng sẽ dừng. Backup dùng pg_dump -Fc từng DB, không bảo đảm snapshot đồng thời giữa 5 DB, không sao lưu Kafka, file uploads hay quyền toàn cụm. Khi cần mốc nhất quán, ngừng ghi trước. Bảo vệ bản sao như dữ liệu thật. Zip nguồn không kèm .env, .ops hay bản dump. Máy đã deploy sử dụng start.ps1 không có -Build.
