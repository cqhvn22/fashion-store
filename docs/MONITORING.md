# Theo dõi FashionHub

Chạy scripts/start.ps1. Grafana tại [dashboard](http://localhost:3001/d/fashionhub), user admin và mật khẩu GRAFANA_PASSWORD trong file môi trường lúc khởi tạo volume. Prometheus tại [Targets](http://localhost:9090/targets) và [Alerts](http://localhost:9090/alerts). Mặc định xem 15 phút, cập nhật mỗi 10 giây. Có thể chọn 5 phút để trình chiếu.

- 5 ứng dụng Quarkus dùng Micrometer, /q/metrics và HttpMetrics cấu hình bucket độ trễ. FastAPI dùng prometheus-client với nhãn route đã chuẩn hóa. Chat tính theo /api/v1/chat. Request rate và phân vị dùng cửa sổ 2 phút. JVM heap tính bằng byte, luồng là số thread sống. Agroal đếm kết nối đang dùng, Kafka theo tốc độ consumer. Các panel không có mẫu sẽ trống.
- UP thể hiện scrape thành công. Đối chiếu /q/health và /health để biết trạng thái phụ thuộc. RAG có thể degraded khi AI vẫn UP. Lỗi 4xx/5xx chia theo tổng request cùng instance. Số yêu cầu chat theo mã HTTP tính trên 5 phút.
- Bộ thu stats.py chỉ truy vấn danh sách container của project fashionhub và bộ đếm CPU/RAM của Docker Engine Linux. CPU 100% tương đương một lõi, RAM là usage của cgroup. Phiên bản lấy từ image thực của container. Lab k6 dùng project fashionlab nên xem file resources.csv của từng lượt.
- Bộ thu chỉ kết nối mạng metrics nội bộ, không publish cổng. Mount Docker socket cung cấp quyền nhạy cảm kể cả khi gắn :ro. Chỉ cho chạy mã đã kiểm tra và bảo vệ quyền ghi vào stats.py. Dừng stats nếu môi trường không cho phép socket.
- ServiceDown khi up=0 liên tục 30 giây, HighServerErrors khi tỷ lệ 5xx vượt 5% trong một phút. Kiểm tra trạng thái pending, firing tại Prometheus và panel cảnh báo. Chưa cấu hình gửi cảnh báo ngoài hệ thống.

Để tạo lưu lượng đọc có kiểm soát, chạy đoạn sau trong PowerShell khi đang mở dashboard.

```powershell
1..30 | ForEach-Object {
    Invoke-RestMethod 'http://localhost:3000/api/v1/products?q=polo&limit=3' | Out-Null
    Start-Sleep 2
}
```

Nếu dashboard không có dữ liệu, kiểm tra docker ps, Targets và log fashionhub-stats-1. Kiểm tra PromQL tại /query. Khi chuyển tag, mở panel phiên bản và so sánh với docker ps --format '{{.Names}} {{.Image}}'.
