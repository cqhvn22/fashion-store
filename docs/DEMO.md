# Kịch bản bảo vệ 12–15 phút

## Chuẩn bị trước buổi bảo vệ

Dùng bản sao dành cho demo. Làm theo [INSTALL](INSTALL.md) và [CICD](CICD.md). Chuẩn bị tài khoản USER, ADMIN, dữ liệu thử và backup. Kiểm tra kết quả nạp mẫu trong nhật ký demo-seed. Đảm bảo nhánh triển khai đã có bản V1 gồm cả frontend đọc lowStock tùy chọn. Chờ lần CD đầu thành công, đối chiếu version với git rev-parse HEAD, kiểm tra git status sạch. Nếu dùng runner, dùng cùng FASHION_ENV và FASHION_STATE cho lệnh thủ công. Mở sẵn trang sản phẩm, Grafana và Actions. Không chạy k6 cùng buổi demo.

## 0–2 phút · Phân rã nghiệp vụ

Mở http://localhost:3000/products/demo-polo-3370. Chọn M còn 3, L còn 8, XL hết. V1 hiển thị giá và tồn như cũ. Giải thích Auth quản lý danh tính, Catalog quản lý SKU và kho, Order quản lý giỏ, đơn và thanh toán, Notification xử lý thông báo, AI tư vấn. Gateway là điểm vào của web.

## 2–4 phút · Thiết kế và hiện thực dịch vụ

Mở CatalogResource.java. V2 tính lowStock bằng tồn vật lý trừ số lượng giữ chỗ nằm trong khoảng 1–5. Frontend cũ của bản demo đọc trường tùy chọn. Không đổi schema. Sau khi đã được phép cập nhật nhánh, người trình bày thực hiện các lệnh dưới đây trên bản V1 sạch. Thay main bằng nhánh đã cấu hình nếu khác.

```powershell
pwsh -File scripts/prepare-demo.ps1 V2
git diff -- backend/catalog-service
git add backend/catalog-service/src/main/java/com/fashion/catalog/CatalogResource.java
git commit -m "Demo V2 low stock warning"
git push origin main
```

## 4–8 phút · Truyền thông và dữ liệu

Trong khi chờ CI, đặt một đơn COD thử với sản phẩm khác. Mở chi tiết và thông báo, hủy khi còn đủ điều kiện. Trình bày REST qua Gateway, JWT và phân quyền, Order giữ và chốt tồn qua gRPC Catalog, hoàn khi hủy. Kafka truyền sự kiện tới Notification. Mỗi dịch vụ nghiệp vụ và AI có DB riêng trên cùng PostgreSQL. Đối chiếu kiểm thử gửi lại cùng khóa và sự kiện trùng trong [bằng chứng](REPORT_EVIDENCE.md). Trình bày một câu hỏi có nguồn và một câu ngoài phạm vi theo [AI/RAG](AI_RAG.md).

## 8–12 phút · Triển khai và vận hành

Mở Actions, chỉ ra bốn job CI và điều kiện chạy runner Windows. Mở http://localhost:3001/d/fashionhub. Xem phiên bản từng container, UP, độ trễ, RAM và lỗi. Đối chiếu SHA Catalog mới với commit. Các ứng dụng còn lại giữ nguyên tag nếu chỉ Catalog đổi. Gián đoạn ngắn có thể nằm giữa hai lần scrape. Làm mới trang sản phẩm, chọn M để thấy “Sắp hết hàng”, rồi L và XL để kiểm tra biên. Đối chiếu mã đơn cũ và chạy lại health.

```powershell
pwsh -File scripts/health-check.ps1
docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}"
```

## 12–15 phút · Khôi phục

Chỉ rollback khi manifest trước đúng là V1 và không có lượt deploy đang chạy. Kiểm tra website và tag. Để nhánh trở về V1, tạo commit khôi phục qua quy trình duyệt bình thường.

```powershell
pwsh -File scripts/rollback.ps1
pwsh -File scripts/prepare-demo.ps1 V1
git diff -- backend/catalog-service
git add backend/catalog-service/src/main/java/com/fashion/catalog/CatalogResource.java
git commit -m "Restore V1 demo"
git push origin main
```

Nếu runner không sẵn sàng, dùng deploy.ps1 trên commit sạch đã chuẩn bị như [CICD](CICD.md). Nếu thời gian CI vượt buổi demo, trình bày log của lần chạy trước và ghi rõ trạng thái đang chờ. Có thể diễn tập độc lập bằng pwsh -File scripts/test-demo.ps1 sau khi build ảnh V1 latest. Script so sánh hai bản Catalog trong project fashionproof, không thực hiện push hay kiểm tra runner.
