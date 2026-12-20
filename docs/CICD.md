# CI/CD trên Docker Desktop

## Điều kiện chạy

.github/workflows/pipeline.yml gọi bốn workflow trên ubuntu-latest. Backend chạy Maven verify với JDK 21. Frontend cài theo lockfile, build và Vitest. AI cài requirements, pytest và compileall. Docker chuẩn bị .env tạm rồi build ứng dụng. Deploy phụ thuộc cả bốn kết quả, chỉ nhận push đúng ref nhánh cấu hình. Không kích hoạt deploy từ pull_request.

## Thiết lập một lần

1. Chỉ sử dụng bản sao GitHub tin cậy. Bảo vệ nhánh và yêu cầu review thay đổi workflow. Dùng runner group chỉ cho phép workflow triển khai đã duyệt nếu tài khoản hỗ trợ. Không gắn máy cá nhân với repository công khai cho phép người lạ chạy workflow, vì riêng điều kiện if không ngăn được workflow độc hại được thêm mới. Dùng máy riêng nếu không kiểm soát được quyền chạy.
2. Trong Settings → Actions → Runners → New self-hosted runner, chọn Windows X64. Làm theo lệnh GitHub cấp, thêm label fashionhub. Chạy bằng tài khoản Windows thường có quyền Docker Desktop và pwsh trong PATH. Token đăng ký chỉ dùng tại máy. Chạy run.cmd trong phiên đã mở Docker Desktop.
3. Chuẩn bị thư mục riêng, ví dụ C:\FashionOps. Sao chép .env thật đã thiết lập vào đó, giới hạn quyền đọc. Không đặt file trong _work. Dùng cùng thư mục trạng thái cho local và runner nếu cùng quản lý một stack. Không dùng chung với máy khác.
4. Settings → Secrets and variables → Actions → Variables. Tạo FASHION_ENV = C:\FashionOps\.env, FASHION_STATE = C:\FashionOps\state, DEPLOY_BRANCH = main. Khi đã sẵn sàng mới đặt ENABLE_LOCAL_CD = true. Không điền nội dung khóa vào Variables.
5. Push V1 đã duyệt trước buổi demo. Chờ CI xanh và deploy thành công lần đầu. Kiểm tra history.jsonl, version, current.json và Grafana. Runner checkout sạch nên không mang thay đổi chưa commit.

## Cập nhật

scripts/deploy.ps1 so sánh SHA cuối thành công với HEAD. Lần đầu hoặc thiếu lịch sử build toàn bộ. backend/common hoặc pom cha tác động năm ứng dụng Java. Module riêng chỉ build module đó. Frontend và AI theo thư mục riêng. Đổi compose.yaml sẽ build toàn bộ ứng dụng. Thay đổi monitoring được áp dụng riêng. Các container dữ liệu đang chạy được giữ bằng --no-recreate, thay đổi hạ tầng dữ liệu phải lên lịch thủ công.

Tag SHA tham chiếu commit đã kiểm thử. Compose ghi manifest ứng viên, giữ ảnh cũ, chuyển dịch vụ có thay đổi bằng --no-deps, kiểm tra health, HTML và truy vấn sản phẩm qua Nginx. Dữ liệu PostgreSQL, Kafka và uploads dùng volume cũ. Thời điểm UTC, phiên bản, dịch vụ và kết quả nằm trong history.jsonl. Dùng docker ps để đối chiếu IMAGE.

## Dự phòng

```powershell
$env:FASHION_ENV='C:\FashionOps\.env'
$env:FASHION_STATE='C:\FashionOps\state'
pwsh -File scripts/deploy.ps1 -DryRun
pwsh -File scripts/deploy.ps1
Get-Content "$env:FASHION_STATE/history.jsonl" -Tail 5
pwsh -File scripts/rollback.ps1
```

Không đặt biến trên nếu chỉ dùng .env và .ops tại gốc. Deploy local chạy verify, npm ci, test, build và pytest trước khi chuyển. Cài thư viện theo INSTALL. Dùng -WorkingTree để kiểm tra bản chưa commit, tag thêm local và thời gian, luôn build toàn bộ. Không dùng -CI thủ công. Dừng runner trước khi vận hành thủ công. Giữ tag cũ, không dọn ảnh giữa các lượt demo.

Rollback tự gọi nếu bước chuyển container hoặc kiểm tra sau chuyển thất bại và có đủ ảnh trước đó. Không có phiên bản để quay lại trong lần cài trống. Nếu build thất bại trước chuyển thì bản cũ vẫn chạy. Rollback khôi phục image trong phạm vi cấu hình và schema còn tương thích, không đảo migration. Dùng migration bổ sung tương thích ngược, sao lưu trước thay đổi dữ liệu. Kiểm tra schema và khôi phục riêng nếu cần. Rollback thủ công không đổi GitHub, phải đưa nhánh về V1 bằng một commit mới để không triển khai lại V2.
