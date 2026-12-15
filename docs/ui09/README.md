# My3D · Giao diện tablet

Bản ngày 15/12/2026 dựa trên mã nguồn 324c2d7. Đối chiếu [bố cục Shapr3D cho iPad](https://support.shapr3d.com/hc/en-us/articles/7873880676508-Shapr3D-modeling-space). Biểu tượng được vẽ riêng cho My3D bằng [mã tạo ảnh](../../scripts/icons.cjs). Chạy `node scripts/icons.cjs` để tạo lại ảnh PNG.

## Kiểm tra trên máy ảo Android 4 GB

| Bố cục | Thao tác đã kiểm tra |
|---|---|
| [Ngang, sáng](sang.png) | Thanh dự án ở giữa phía trên. Nhãn tiếng Việt đặt cạnh biểu tượng. Khối định hướng nằm cạnh cụm góc nhìn. |
| [Bảng Thêm](them.png) | Chạm nhãn Thêm để mở bảng. Nhãn bên cạnh tự ẩn và biểu tượng đang chọn chuyển xanh. |
| [Ngang, tối](toi.png) | Chọn Giao diện tối trong Góc nhìn. Kiểm tra nền, lưới, khối định hướng, nhãn và thanh công cụ. |
| [Thuận tay trái](tay-trai.png) | Đổi tay thuận, kiểm tra vị trí hai nhóm công cụ, khối định hướng và bảng nổi. |
| [Dọc](doc.png) | Xoay màn hình. Nút hai bên thu gọn và tên dự án vẫn ở giữa. |

## Phạm vi

Đây là thay đổi giao diện của trình dựng CAD. Tìm vật thể mở bộ lọc vật thể có sẵn. Mặt cắt mở bảng Góc nhìn có thông số mặt cắt. Thanh trên dùng các lệnh thư viện, dự án và xuất tệp của My3D. Không bổ sung tìm lệnh toàn hệ thống hoặc dịch vụ chia sẻ đám mây.

Ảnh chụp màn hình có kích thước 1600 × 1000 hoặc 1000 × 1600. Chưa kiểm tra trên Xiaomi Pad 6 thật. Cách hiển thị tiếng Việt, biểu tượng tự vẽ, thanh hệ thống Android và nội dung các bảng lệnh có khác biệt với bản iPad.

[Phác thảo trong chủ đề tối](phac-thao.png) đã được kiểm tra lại sau khi giảm chiều cao bảng thông số. Bốn bước lưới 1, 5, 10 và 25 mm đều hiện đầy đủ. Máy ảo có lần báo giao diện hệ thống Android không phản hồi khi khởi động. Chọn chờ và tiếp tục kiểm tra sau khi Android ổn định.

Bản kiểm tra đã đóng gói không gian 3D, qua TypeScript và 163 bài kiểm thử. APK chứa ARM64 và x86_64, ký bằng khóa thử nghiệm, xác minh chữ ký v2 thành công.
