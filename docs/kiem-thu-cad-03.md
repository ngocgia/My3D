# My3D CAD 03 · Nhật ký kiểm thử 13/12/2026

Mã nguồn `cd3f837` trên nhánh `codex/hinh-hoc-dung-phu`. Trước tích hợp đạt 115 bài. Sau tích hợp đạt 119 bài, gồm ba ca mới trong [kiểm thử dựng hình](../tests/advancedModeling.test.mjs) và một ca [nhân bản dự án](../tests/projectLibrary.test.mjs). TypeScript và đóng gói không gian 3D đạt.

## Máy ảo Android x86_64, 4 GB

Cài đè bản thử lên máy ảo cũ. Trong lúc khởi động, giao diện hệ thống Android báo không phản hồi. Chọn chờ rồi tiếp tục được. Máy ảo đã [mở lại mô hình nhiều khối](cad03/CAD03-du-an-cu.png). Thử trên hai dự án mới.

| Mục | Thao tác và kết quả |
| --- | --- |
| #86 | Tạo trụ Ø40 × 20 mm. Chạm thân và chọn Mặt phẳng tiếp tuyến. [Mặt phẳng hiện tại vị trí chọn](cad03/CAD03-tiep-tuyen.png). Kiểm thử tự động kiểm tra cả trụ nghiêng với pháp tuyến đáy (0, 0.6, 0.8). |
| #88 | Dùng bộ lọc Điểm. Chọn cùng đỉnh hai lần nhận [cảnh báo trùng điểm](cad03/CAD03-trung-diem.png). Đổi sang đỉnh khác thì tạo được [trục phụ thứ hai](cad03/CAD03-hai-truc.png). |
| #89 | Tạo trục trên thân trụ đứng và [thân trụ nằm ngang](cad03/CAD03-truc.png). Kiểm thử nhân CAD xác nhận hướng trục nghiêng. |
| #90 | Ghi nhớ mặt bên của hộp, chọn mặt kề và tạo [giao tuyến dọc cạnh chung](cad03/CAD03-hai-truc.png). Chọn lại mặt đầu thì [bị từ chối](cad03/CAD03-song-song.png). Kiểm thử tự động kiểm tra cả hai mặt song song cách nhau. |
| #91 | Ẩn cả hai hình, hiện lại mặt, tắt hẳn ứng dụng. [Mở lại](cad03/CAD03-mo-lai.png) vẫn giữ trục ẩn và mặt hiện. Phác thảo tròn R5 trên mặt và đùn 20 mm. [Ẩn mặt](cad03/CAD03-dun.png), hoàn tác và làm lại vẫn có thể tích 1 570,796 mm³, khớp 500π mm³. |

## Phạm vi kiểm chứng

- #87 dùng điểm gần nhất trên chuỗi đoạn để xác định vị trí. Với cung tròn, chiếu lại lên đường tròn và tính tiếp tuyến từ bán kính. Với đường cong tự do, hướng lấy theo đoạn gần nhất. Chưa nghiệm thu.
- Hình phụ lưu cố định theo tọa độ lúc dựng. Phiên bản tự động #134 mới lưu các bước CAD. Để giữ cả hình phụ, dùng Lưu tệp My3D.
- Bản thử ARM64 ở `builds/My3D-CAD-03-arm64.apk`, 30 210 093 byte. Chữ ký v2 hợp lệ, dùng khóa thử nghiệm. SHA-256 của nhân WASM trong APK trùng tệp nguồn. SHA-256 của APK là `F8CA4A045E2046305889D875A64D86069E14C78529ACFCACDA6152284B510A0E`.
- Chưa chạy trên Xiaomi Pad 6 8 GB hoặc tablet thật 4 GB. Chưa đo giới hạn mô hình lớn. Kết quả máy ảo chỉ áp dụng cho các ca trên.
