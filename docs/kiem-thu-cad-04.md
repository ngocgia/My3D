# My3D CAD 04 · Kiểm tra ngày 13/12/2026

Thử nghiệm trên máy ảo Android x86_64 RAM 4 GB, cài cập nhật lên dữ liệu CAD 03. Giao diện hệ thống Android từng báo không phản hồi lúc khởi động máy ảo. Sau khi chọn chờ, My3D mở đúng dự án. Chưa thử trên Xiaomi Pad 6 RAM 8 GB hoặc tablet thật 4 GB.

## Khôi phục dữ liệu · #134

Bản `92526ad` lưu cùng lúc các bước CAD, trạng thái vật thể và phác thảo. Dữ liệu vật thể bao gồm biến, nhóm, góc nhìn và hình dựng phụ. Android ghi các khóa và chỉ mục trong một giao dịch. Sau khi dựng thử thành công, My3D giữ bản hiện tại rồi mới thay bằng bản đã chọn. Bản đời trước chỉ có các bước CAD được ghi rõ trong danh sách. Khi chọn bản đó, các phần chưa có được đặt lại để tránh dùng nhầm dữ liệu của bản mới.

| Trình tự trên máy ảo | Kết quả |
| --- | --- |
| Mở mẫu rộng 40 mm rồi sửa thành 50 mm | [Phiên bản tự động](cad04/CAD04-truoc.png) được tạo trước khi thay đổi. Khóa và ẩn khối BREP. |
| Khôi phục bản tự động | [Khối BREP hiện lại](cad04/CAD04-ban-cu.png), thể tích khối chính trở về 22 424,912 mm³. Danh sách giữ cả bản trước khi khôi phục. |
| Khôi phục bản vừa giữ | [Chiều rộng 50 mm](cad04/CAD04-ban-moi.png), thể tích 28 424,912 mm³, khối BREP bị khóa và ẩn đúng như trước. |
| Tắt hẳn rồi mở lại | [Đúng dự án, kích thước và trạng thái ẩn](cad04/CAD04-khoi-dong.png). |

[Kiểm thử thư viện](../tests/projectLibrary.test.mjs) dùng đồng hồ giả lập để kiểm tra mốc 10 phút, thay đổi riêng phác thảo, biến và hình phụ, bỏ qua bản trùng, dọn đủ ba phần khi quá 10 bản, phục hồi dữ liệu cũ và từ chối bản thiếu dữ liệu. Thử hết chỗ bằng mô phỏng lỗi ghi, chưa làm đầy bộ nhớ máy thật.

## Thư viện và tệp dự án

| Mục | Bằng chứng |
| --- | --- |
| #119, #122 | [Bản sao còn ba bước, bản chính giữ năm bước](cad04/CAD04-nhan-ban.png). Mở lại được từng dự án sau khi khởi động. |
| #123 | Đưa bản sao vào [thùng rác](cad04/CAD04-thung-rac.png), khôi phục, tắt ứng dụng rồi mở lại. [Tên, hình và thứ tự ba bước được giữ](cad04/CAD04-phuc-hoi.png). |
| #124, #125 | [Nhập mẫu](cad04/CAD04-nhap.png), xuất qua bảng chia sẻ vào trình nhận tệp cục bộ dùng riêng trên máy ảo. [Tệp thực tế](cad04/CAD04-xuat.my3d) khớp mẫu về tên, định dạng, phiên bản, đơn vị, năm bước và dữ liệu hai khối, kể cả BREP. [Mở lại thành bản riêng](cad04/CAD04-mo-lai.png), sửa được kích thước. Trình nhận đã được gỡ sau thử nghiệm. |

## Lịch sử và thông số

| Mục | Bằng chứng |
| --- | --- |
| #93 | Sửa chiều rộng hộp từ 40 thành [50 mm](cad04/CAD04-50mm.png), giữ lỗ và cạnh bo. Trên bản sao đã bỏ bước bo và nhập ngoài, đổi đường kính trụ từ 10 thành [15 mm](cad04/CAD04-15mm.png). Sau khoét, thể tích bằng 50 × 30 × 20 − π × 7,5² × 20 ≈ 26 465,708 mm³. |
| #96, #97 | [Tạm tắt khoét](cad04/CAD04-tam-tat.png), bật lại, dừng sau [khối hộp](cad04/CAD04-dung1.png), chuyển đến [trụ khoan](cad04/CAD04-dung2.png) rồi [bỏ điểm dừng](cad04/CAD04-bo-dung.png). Kết quả trở về 28 429,204 mm³. |
| #98 | [Đảo thứ tự trụ và hộp](cad04/CAD04-doi-cho.png) giữ đúng thể tích. [Chặn đưa bước khoét lên trước hộp](cad04/CAD04-chan.png). |
| #101 | [Năm bước ban đầu](cad04/CAD04-lich-su.png) còn [ba bước tác động trực tiếp lên hộp](cad04/CAD04-loc.png). Bộ lọc không liệt kê riêng bước tạo trụ công cụ. |

**Giới hạn phát hiện.** Sau khi sửa kích thước ở bước đầu, nút Hoàn tác gỡ bước cuối lịch sử thay vì phục hồi giá trị thông số vừa sửa. Dùng phiên bản để quay lại trạng thái trước khi sửa. Cần kiểm tra riêng khả năng hoàn tác theo thao tác chỉnh sửa.

## Kiểm tra lại trên CAD 04b · 74af9b1

Bản CAD 04 [chụp ảnh trước khi áp dụng trạng thái ẩn](cad04/CAD04-thu-vien.png). Sau sửa, vùng vẽ nhận thông tin vật thể và hình phụ trước khi chụp. Đóng gói ngoại tuyến, TypeScript và 123/123 bài kiểm thử đều đạt.

| Mục | Kết quả máy ảo |
| --- | --- |
| #120 | Cùng dự án ở ô đầu thư viện, [hiện hai khối](cad04/CAD04-hien.png) rồi [ẩn khối BREP](cad04/CAD04-an.png). Hai dự án bên cạnh giữ ảnh riêng. |
| #121 | Tạo A và B, đưa bản sao vào [A](cad04/CAD04-thu-muc-a.png), đổi tên [A1](cad04/CAD04-doi-ten.png), chuyển sang [B](cad04/CAD04-thu-muc-b.png). Bộ đếm lần lượt là 0 và 1. |
| #126, #129 | Ẩn khối BREP, [thêm cầu](cad04/CAD04-cau.png), đưa hộp và cầu vào cùng nhóm, [ẩn](cad04/CAD04-nhom-an.png) và [hiện nhóm](cad04/CAD04-nhom-hien.png). Khi [mở lại](cad04/CAD04-mo-nhom.png), nhóm còn hai khối và BREP vẫn ẩn. |
| #131 | Tìm [cau](cad04/CAD04-khong-dau.png) trả về Khối cầu 6, tìm [BREP](cad04/CAD04-tim.png) thấy khối ẩn. [Xóa bộ lọc](cad04/CAD04-xoa-loc.png) trả lại ba khối. |
| #132 | [Quét chọn](cad04/CAD04-quet.png) được hai khối đang hiện, không chọn khối ẩn. [Bỏ chọn](cad04/CAD04-bo-chon.png) xóa tô sáng. |
| #133 | Chạm cùng vị trí với bộ lọc [cạnh](cad04/CAD04-canh.png), [mặt](cad04/CAD04-mat.png), [điểm](cad04/CAD04-diem.png) và [khối](cad04/CAD04-khoi.png). Lần lượt nhận cạnh 30 mm, mặt 600 mm², đỉnh gần nhất và toàn khối. |

G1 còn #127, #128 và #130. Trạng thái khóa được lưu đúng, chưa xác minh đủ khả năng chặn chỉnh sửa qua mọi đường vào, đặc biệt là bảng lịch sử.

Bản thử ARM64 `builds/My3D-CAD-04b-arm64.apk` dùng khóa thử nghiệm, chữ ký v2 hợp lệ. SHA-256 của APK là `EEC336AA3699405E6DFAC34D4D43BFACADFC3E832ECF2630F8922F9FBD8E4636`. Nhân WASM trong gói trùng với tệp nguồn đã kiểm thử.
