# Nhiệm vụ rà soát dành cho Antigravity

Đọc AGENTS.md trước khi làm việc. Codex đang sửa mã nguồn chính; chỉ ghi nhận xét vào ANTIGRAVITY_REVIEW.md, không sửa tệp khác và không commit.

1. Rà soát App.tsx, src/model.ts, src/viewport.ts và scripts/build-viewport.mjs.
2. Kiểm tra toàn bộ câu chữ giao diện là tiếng Việt, kích thước điểm chạm và bố cục tablet ngang/dọc.
3. Kiểm tra giao tiếp WebView, tải ngoại tuyến, lưu và khôi phục dữ liệu, xử lý tệp không hợp lệ.
4. Rà soát kích thước và tọa độ STL, giới hạn lưới tam giác, quản lý bộ nhớ GPU.
5. Nêu phát hiện có vị trí mã, mức ảnh hưởng và cách tái hiện. Không ghi đã chạy thử nếu chưa chạy.

Trạng thái: CLI đã được gọi nhưng UI báo No Model Selected; hai mô hình hiển thị đều bị vô hiệu hóa. Chưa có kết quả rà soát từ Antigravity.
