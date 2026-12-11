# Nhiệm vụ rà soát dành cho Antigravity

Đọc AGENTS.md trước khi làm việc. Codex đang sửa mã nguồn chính; chỉ ghi nhận xét vào ANTIGRAVITY_REVIEW.md, không sửa tệp khác và không commit.

1. Rà soát App.tsx, src/model.ts, src/viewport.ts và scripts/build-viewport.mjs.
2. Kiểm tra toàn bộ câu chữ giao diện là tiếng Việt, kích thước điểm chạm và bố cục tablet ngang/dọc.
3. Kiểm tra giao tiếp WebView, tải ngoại tuyến, lưu và khôi phục dữ liệu, xử lý tệp không hợp lệ.
4. Rà soát kích thước và tọa độ STL, giới hạn lưới tam giác, quản lý bộ nhớ GPU.
5. Nêu phát hiện có vị trí mã, mức ảnh hưởng và cách tái hiện. Không ghi đã chạy thử nếu chưa chạy.

Trạng thái: Đã nhận báo cáo ANTIGRAVITY_REVIEW.md và Codex đang sửa theo các phát hiện. Người dùng đã giao nhiệm vụ trực tiếp cho Antigravity.

Đợt sửa sau rà soát: xuất Binary STL phía React Native, đổi trục xuất Z hướng lên, chuẩn hóa tệp nhập, giới hạn kích thước tệp trước khi đọc, bỏ sao chép tệp nhập vào cache, dọn tệp xuất cũ, lưu ngay sau sửa và khi chuyển nền, dự phòng dữ liệu lỗi, sửa góc nhìn mặt trên, thêm số thứ tự thông điệp WebView, xác thực thông điệp, tái sử dụng mesh, render theo nhu cầu và khôi phục WebGL. Bổ sung kiểm thử dữ liệu thừa, nhiều khối, 500 khối trụ và góc nhìn.

Cần kiểm tra tiếp trên thiết bị thực: quyền đọc content URI, bảng chia sẻ, bàn phím khi xoay tablet và khôi phục WebGL. Những giới hạn lõi CAD/mesh trong README vẫn còn hiệu lực.
