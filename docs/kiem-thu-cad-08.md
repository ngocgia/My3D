# My3D CAD 08 · Sửa nét phác thảo

Ngày 15/12/2026. Mở [bản vẽ mẫu](cad08/SuaNet.my3d) trong Phác thảo. Đơn vị là mm.

| Mục | Phép thử và kết quả mong đợi |
|---|---|
| #11 Cắt | Chạm (0, 10) trên đoạn ngang từ −50 đến 50. Hai phần ngoài x = ±20 còn nguyên. Chạm đúng giao điểm không được xóa nhầm phần kề bên. |
| #12 Kéo dài | Chạm gần (−20, −30). Nét dưới phải dừng ở (20, −30). Với hai vật cản ở x = 12 và 20, nét đi từ 0 đến 5 phải dừng ở 12. Đầu bị khóa phải giữ nguyên. |
| #13 Song song | Lệch hai phía 2 mm từ cung bán kính 5 mm cho hai bán kính 7 và 3 mm, cùng góc quét −90°. Hình vuông cạnh 10 mm co vào 6 mm bị từ chối. |
| #14 Đối xứng | Qua đường y = x, tâm (2, 3) thành (3, 2). Tâm bản gốc giữ nguyên. |
| #15 Dãy | Ba vị trí tính cả gốc từ (2, 3) với bước (5, 6) kết thúc tại (12, 15). Hai vị trí cách nhau 60.000 mm vẫn hợp lệ khi từng điểm còn trong giới hạn. |
| #16 Dựng phụ | Đoạn chia đôi hình chữ nhật cho hai vùng khi là nét thường và một vùng khi là nét dựng phụ. Nét dựng phụ giữ thuộc tính sau đối xứng, sao chép, lưu và đọc lại. |

Các phép thử hình học nằm trong [kiểm thử sửa nét](../tests/sketchEdit.test.mjs) và [kiểm thử vùng](../tests/sketchRegions.test.mjs). Giao điểm với cung tròn dùng tâm, bán kính và khoảng góc. Elip và đường cong tự do vẫn có trường hợp dùng đoạn thẳng lấy mẫu. Đối xứng elip chỉ hỗ trợ trục ngang hoặc đứng.

## Thử trên Android

Đã cài bản x86_64 trên máy ảo RAM 4 GB. Android báo giao diện hệ thống tạm thời không phản hồi khi khởi động, sau khi chọn chờ đã thao tác được. Chưa đo hiệu năng trên Xiaomi Pad 6 hoặc máy thật RAM 4 GB.

1. Mở [mẫu năm nét](cad08/truoc-cat.png), [cắt phần giữa](cad08/sau-cat.png), rồi [kéo dài nét dưới](cad08/sau-keo.png) tới đoạn đứng.
2. Chọn nét thứ năm dài 30 mm, tạo [hai đường cách 2 mm](cad08/song-song.png). Bật dựng phụ cho nét gốc và [đối xứng qua trục X](cad08/doi-xung.png).
3. Tạo [dãy ba vị trí](cad08/day.png) với bước X bằng 20 mm, Y bằng 0. Tổng số nét tăng từ 9 lên 11. [Ba bản mới đều là nét dựng phụ](cad08/dung-phu.png). [Bỏ dựng phụ trên nét gốc](cad08/net-thuong.png).

## Kiểm tra bản dựng

Đóng gói không gian 3D và kiểm tra TypeScript thành công. Đạt 154/154 bài trong môi trường làm việc, gồm cả tệp kiểm thử đang phát triển của Antigravity. Theo đề xuất từ Antigravity CLI Neon, đã thử đối xứng cung dựng phụ qua y = x. Góc quét đổi từ 90° sang −90°, đầu cuối tại (5, 10). Cung vẫn bị loại khỏi biên dạng đùn.

Bản ARM64 ký bằng khóa thử nghiệm, đã xác minh chữ ký v2. Mã JavaScript và WASM có cùng SHA-256 với từng thành phần tương ứng trong bản x86_64. SHA-256 của My3D-CAD-08-arm64.apk là 7CF91DDBA37E79F8CDCF1142358A7BA4B80CF3CCB2B1CB61EFDA3BB315E474F3.
