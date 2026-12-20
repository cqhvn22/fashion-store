# FashionHub · Trạng thái bản bảo vệ

Kết quả trên máy Windows 11, Docker Desktop 12 CPU và 7,42 GiB RAM ngày 20/12/2026 theo đồng hồ máy. Tag local là 5b93d8d2bbaf6f190f12b8ce640d26ced0c15c03-local-20261220191016. Đây là bản có thay đổi chưa commit. Chưa cập nhật GitHub.

## Thay đổi và phạm vi kiểm chứng

| Hạng mục | Vị trí chính | Kết quả |
|---|---|---|
| CI và CD | .github/workflows, backend/verify.Dockerfile, scripts/ops.ps1, deploy.ps1, rollback.ps1 | Deploy local đủ 7 ứng dụng, 8 kiểm tra đạt. Kiểm tra chọn dịch vụ với Catalog, common và compose lần lượt ra 1, 5, 7. Chưa chạy Actions trên GitHub |
| Giám sát | backend/*/pom.xml, các lớp HttpMetrics, ai-service/app/metrics.py, infrastructure/monitoring | 7/7 target UP. Promtool hợp lệ, 2 rule, kiểm tra truy vấn của 16 panel. Chưa thử gửi cảnh báo ngoài |
| V1 và V2 | frontend/src/features/catalog/CatalogPages.tsx, types/models.ts, scripts/prepare-demo.ps1, test-demo.ps1, seed/defense.sql, infrastructure/docker/proof.yaml | Catalog thật chạy V1 → V2 → V1 trong project độc lập. V2 trả true ở tồn 3, false ở 8 và 0. V1 không có trường. Chưa kiểm tra giao diện V2 bằng trình duyệt |
| RAG | ai-service/app, migrations/V7, eval, frontend/src/features/admin/AdminKnowledgeManager.tsx, services/chat.ts, nginx.conf | Lab đạt thêm, sửa, ẩn, xóa, RULE, đồng bộ sản phẩm và giá 199.000 → 179.000 đồng, tồn 3 → 2. Trên hệ chính ghi nhận 280 vector sản phẩm, 5 đoạn tri thức. Tuyến OpenRouter mặc định chuyển sang openrouter/free |
| Dữ liệu | AdminBootstrap.java, Catalog V6_1, application.properties, scripts/backup-db.ps1, restore-db.ps1 | Khởi tạo lab trống sau khi sửa cấu hình admin và khóa ngoại Catalog. Khôi phục 5 DB sang sandbox. Hệ chính vẫn có 290 sản phẩm, 280 hoạt động |
| Nghiệp vụ | scripts/lab_test.py, rag_lab.py, infrastructure/docker/lab.yaml, docs/api | USER nhận 403. Cùng khóa trả cùng đơn. Đặt và hủy đúng tồn. Đọc, đánh dấu, phát lại Kafka không nhân đôi thông báo trong lần kiểm tra. 9 người mua tranh 7 sản phẩm, 7 thành công, còn 0 rồi hoàn về 7. Khi AI và Notification dừng vẫn mua và hủy được, thông báo đến sau phục hồi |
| Build | backend, frontend, ai-service | Maven verify thành công, 6 JUnit đạt. 29 file Vitest, 108 test đạt trong 46,98 giây. Vite build 22,23 giây, có cảnh báo chunk lớn. Pytest 28 đạt trong 1,42 giây, compileall đạt. Thời gian lấy từ lần deploy local, log chạy riêng có thời gian khác |
| Vận hành | .env.example, infrastructure/docker/compose.yaml, scripts/setup.ps1, start.ps1, stop.ps1, health-check.ps1, package-submission.ps1 | Stack chính hoạt động. Đã dừng lab sau khi đo, giữ volume. Các file QR có sẵn trong workspace được giữ lại |

## Bảng k6 thực đo

Nguồn .ops/load-20261220-185800, chín lượt. Mỗi lượt 30 giây làm nóng rồi đo 120 giây.

| VU | Trung bình ms | p50 ms | p95 ms | p99 ms | Yêu cầu/s | Lỗi HTTP | CPU đỉnh % | RAM đỉnh MiB |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 22,86 | 17,89 | 59,96 | 90,00 | 52,74 | 0% | 302,84 | 1823,81 |
| 30 | 44,27 | 21,53 | 164,88 | 395,58 | 142,88 | 0% | 566,70 | 2485,28 |
| 50 | 33,85 | 19,10 | 114,43 | 237,36 | 248,74 | 0% | 562,46 | 2893,86 |

SKU LOAD-COD trước và sau mỗi lượt bằng 100. Cuối bài còn 100, giữ chỗ 0, không có biến thể âm tồn khả dụng. Các phân vị lấy trung bình ba lượt. CPU và RAM là đỉnh quan sát của tổng các container lab. Lượt thứ ba mức 30 VU có p99 876,59 ms trong lúc máy cũng build ứng dụng. Có hoạt động AI và triển khai trên cùng máy trong kỳ đo. Cần đo lại trên máy dành riêng trước khi kết luận năng lực tối đa.

## AI thật và giới hạn

Lượt đầu chỉ đạt 5/30 khi nhà cung cấp trả lỗi. Chuyển sang openrouter/free và chạy lại đủ 30 câu qua Gateway, lưu .ops/rag-20261220-190359. Đạt 29/30 (96,67%) theo tiêu chí nguồn và từ khóa hoặc từ chối đúng. Có 24 MODEL, 5 NO_RESULTS và một HTTP 502 sau khoảng 120 giây ở câu 27 về Áo Phông Regular L.4.2797. RULE thử riêng trong lab. Không diễn giải tỷ lệ này thành độ chính xác tuyệt đối của nội dung. Mô hình miễn phí có thể thay đổi hoặc hết hạn mức.

Lần phát lại Kafka thử ban đầu ở lab thiếu eventId, đã sửa script và chạy lại đạt. Lab có dữ liệu thử tồn dư, gồm đơn từ lần chạy gián đoạn. Không dùng lab cho giao dịch thật. Chưa chạy Postman GUI, thanh toán PayOS thật, gửi thư bên ngoài, kiểm thử cưỡng bức lỗi deploy trên hệ chính hay xác nhận tự rollback bằng runner. Phần chọn dịch vụ và reload Nginx khi chỉ Gateway đổi được chỉnh sau lần deploy đầy đủ. Đã kiểm tra cú pháp Nginx. Cần chạy quy trình GitHub theo [CICD](CICD.md) để nghiệm thu từ xa.

[Khởi động](INSTALL.md) · [Demo](DEMO.md) · [Giám sát](MONITORING.md) · [Kiểm thử](TESTING.md) · [RAG](AI_RAG.md) · [Minh chứng](REPORT_EVIDENCE.md)
