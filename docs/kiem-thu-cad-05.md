# My3D CAD 05b · Kiểm tra ngày 14/12/2026

Môi trường thử là máy ảo Android x86_64 cấu hình RAM 4 GB, màn hình 1600 × 1000. Bản cài cho máy tính bảng dùng ARM64 và khóa ký thử. Chưa đo hiệu năng trên Xiaomi Pad 6 hoặc máy 4 GB thật.

## Hoàn tác, tên và khóa vật thể

Mở [Giá thử 05](cad05/Thu05.my3d), chọn [khối hộp](cad05/khoi.png) rồi [đặt tên De05](cad05/doi-ten.png). Khối thứ hai là dữ liệu BREP nhập riêng ở bước 5.

- #92. Sửa biến rong từ 40 lên 50. [Kích thước đổi từ 40 × 30 thành 50 × 40 mm](cad05/bien-50.png). [Hoàn tác](cad05/hoan-tac.png) khôi phục 40 × 30 và thể tích 22 424,912 mm³, giữ bước 5. Làm lại khôi phục 38 424,912 mm³. Lịch sử giữ tối đa 64 thay đổi trong phiên và được đặt lại khi chuyển dự án hoặc phục hồi phiên bản. Chưa nghiệm thu mọi loại bước.
- #127. Tên De05 vẫn còn sau dựng lại, hoàn tác, làm lại và xuất [tệp từ Android](cad05/De05.my3d). Kiểm thử tự động cũng kiểm tra tên “Đế giữ ống”.
- #128. [Khóa De05](cad05/khoa.png) rồi thử [hoàn tác](cad05/chan-hoan-tac.png), [dịch 5 mm](cad05/chan-dich.png) và [xóa khối](cad05/chan-xoa.png). Cả ba đều bị chặn. Mở khóa cho phép hoàn tác. Kiểm thử bổ sung kiểm tra thay đổi biến, trụ khoét và các bước phụ thuộc.
- #103 và #104. Tệp lưu biến rong = 40 và các biểu thức rong, rong - 10. Kiểm thử tạo biến, gán hai biểu thức, đọc lại tệp Android, tính lại hai kích thước và từ chối vòng tham chiếu rong ↔ sau.

## Kiểm tra chức năng lịch sử

- #95. Với [Đế có lỗ](cad05/Dun05.my3d), thử bằng OpenCASCADE. Tăng rộng 40 lên 50 mm làm tăng 6 000 mm³. Đổi đường kính cắt xuyên 10 lên 15 mm làm giảm khoảng 1 963,495 mm³. Kiểm tra mặt trụ bán kính bo 1 mm sau khi dựng lại. #94 mới thử biên dạng lưu trong bước đùn.
- #99 và #100. Tạo bản sao của bước tạo hộp, đổi tên thành “Đế đỡ ống”, sửa chiều rộng bản sao rồi lưu và đọc lại. Nhân CAD dựng hai khối có mã riêng và thể tích lần lượt 1 000 và 2 500 mm³. Kiểm tra tự động ở tests/historyOps.test.mjs.

## Kiểm tra tương tác trên CAD 05b

- #127. Khi quay về từ trình chọn tệp, Android thu hồi tiến trình WebView lúc 21:01:55 theo nhật ký máy ảo. CAD 05 từng bị kẹt ở màn hình trắng. CAD 05b tạo lại vùng vẽ, dựng lại mô hình hiện hành và xử lý tiếp tệp đã chọn. [Hai khối khớp](cad05/mo-lai.png) và [tên De05 còn nguyên](cad05/ten-sau-mo.png).
- #130. Lọc và định vị [khối](cad05/khoi.png), [mặt phẳng đã ẩn](cad05/mat-phang.png), [trục Tâm lỗ](cad05/loc-truc.png) và [nét phác thảo](cad05/loc-net.png). [Trục đi qua tâm lỗ](cad05/truc.png). [Đường tròn ở xa gốc](cad05/net-tron.png) được chọn và đặt giữa vùng sửa.
- #94 và #92. Trong bước Đùn cắt xuyên, đổi [đường kính 10 mm](cad05/lo-10.png) lên [15 mm](cad05/lo-15.png). Thể tích từ 22 424,912 còn 20 461,416 mm³. [Hoàn tác về 10 mm](cad05/lo-hoan-tac.png) còn bước bo. Nhập 17 mm rồi Hủy, [làm lại trả về 15 mm](cad05/lo-lam-lai.png). Nghiệm thu #94 theo tiêu chí đường kính biên dạng trong lịch sử. Chưa xác nhận liên kết hai chiều với phác thảo tự do.

## Đóng gói

Đã đóng gói vùng vẽ, kiểm tra TypeScript và chạy 131/131 bài đạt. Gói JavaScript và nhân WASM của bản x86_64 và ARM64 có cùng mã băm tương ứng. My3D-CAD-05b-arm64.apk có chữ ký v2 hợp lệ, SHA-256 820D09AB0BC075CA39CC20F46D370F5676676E11613E8F6269B5144A5DAFF752.
