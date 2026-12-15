# Giao việc cho Antigravity: hướng dẫn sử dụng My3D

Người giao: NgocGia (duyệt ngày 15/12/2026). Người viết bản giao việc: Claude.

## Kết quả cần có

- Một tệp `docs/HUONG_DAN_SU_DUNG.md`, hoàn toàn bằng tiếng Việt, viết cho người mới dùng máy tính bảng và chưa biết phần mềm CAD.
- Ảnh minh họa đặt trong `docs/huong-dan/`, tên tệp không dấu, chụp từ My3D đang chạy.

## Phạm vi được sửa

- Chỉ tạo hoặc sửa `docs/HUONG_DAN_SU_DUNG.md` và `docs/huong-dan/*`.
- Không sửa mã nguồn, `LO_TRINH.md`, `package.json` và tệp sinh tự động. Gặp lỗi phần mềm thì ghi vào mục "Lỗi gặp khi viết hướng dẫn" ở cuối tài liệu.
- Không chuyển nhánh trong thư mục `D:\My3D` khi Claude hoặc Codex đang làm việc ở đó. Nếu cần nhánh riêng, dùng một bản sao khác của kho mã.

## Cách lấy thông tin đúng

1. Mã giao diện là nguồn chính: `src/CadEditor.tsx` (bảng và nút), `src/SketchPad.tsx` (lưới phác thảo). Ghi tên nút đúng từng chữ như trên màn hình.
2. `LO_TRINH.md`: danh sách 183 mục. Ô đã đánh dấu là đã nghiệm thu. Nhật ký cuối tệp ghi giới hạn của từng nhóm.
3. `docs/kiem-thu-cad-03.md` đến `docs/kiem-thu-cad-08.md`: kết quả thử trên Android.
4. Mỗi thao tác phải tự làm thử trong ứng dụng trước khi viết. Thao tác chưa thử được thì ghi rõ "Chưa kiểm tra trên máy tính bảng".

## Dàn bài

1. Giới thiệu, yêu cầu máy (máy tính bảng Android, RAM 4 GB) và cách cài tệp APK.
2. Làm quen màn hình: thanh công cụ, vùng vẽ, cử chỉ một ngón, hai ngón, chạm hai lần, nhấn giữ, dùng bút, chế độ tay trái.
3. Bài đầu tiên trong 10 phút: vẽ chữ nhật, đùn khối, khoét lỗ, bo cạnh, lưu, xuất STL.
4. Từng bảng, theo đúng thứ tự trên màn hình: Thêm, Phác thảo, Công cụ, Biến đổi, Lịch sử, Vật thể, Dự án, Nhập và xuất, Góc nhìn, Đo lường.
5. Phác thảo chi tiết: các loại nét, sửa nét, mặt phẳng phác thảo, vùng kín, ràng buộc và kích thước.
6. Dựng khối từ nét: đùn, quay, quét, nối mặt cắt, xoắn ốc, chữ 3D.
7. Sửa khối: bo, vát, tạo vỏ, lỗ, ren, độ dốc, kéo, xóa, thay và chia mặt, hợp, trừ, giao.
8. Sửa lại bước cũ, biến tham số, chọn lại cạnh hoặc mặt bị mất.
9. Ba bài thực hành trọn vẹn: hộp có nắp, giá đỡ có lỗ bắt vít, nắp chai có ren.
10. Câu hỏi thường gặp, cách xử lý khi có thông báo lỗi, bảng thuật ngữ.

Mỗi thao tác viết theo cùng một mẫu: **Dùng khi nào**, **Các bước** (đánh số, một hành động mỗi bước), **Kết quả**, **Giới hạn**.

## Điều không được viết

- Không viết là có tính năng chưa làm: xuất DWG, vật liệu và AR (G7). Đo lường, tô mặt cắt và bản vẽ kỹ thuật đã có, xem mục cuối. Kiểm tra lại trong ứng dụng, vì Claude đang làm các nhóm này.
- Các tệp trong `src/ui/` chỉ được mô tả khi đã gắn vào ứng dụng. Mở `src/CadEditor.tsx` để kiểm tra.
- Không gọi hình lưới tam giác là hình CAD chính xác (theo `AGENTS.md`).
- Không chép lời, ảnh hoặc tên gọi từ tài liệu của phần mềm thương mại khác.

## Giới hạn cần ghi trong hướng dẫn

- Ren tối đa 60 vòng, kết thúc đột ngột, chưa kéo qua đầu trụ đã vát.
- Chữ 3D có một kiểu chữ có chân, tối đa 60 ký tự.
- Đường cong tự do và elip trong phác thảo còn lấy mẫu thành nhiều đoạn ngắn.
- Đường dẫn vẽ tay khi quét nằm trên mặt XZ.

## Xong khi

- Đủ 10 phần theo dàn bài; mọi tên nút khớp màn hình.
- Người mới làm theo phần 3 tạo được một tệp STL mà không cần hỏi thêm.
- Cuối tài liệu có bảng liệt kê thao tác đã tự thử và thao tác chưa thử.

## Bản nháp hiện có và phần cần bổ sung

Lúc 21:54 ngày 15/12/2026 đã có bản nháp `docs/HUONG_DAN_SU_DUNG.md` gồm 14 mục. Giữ bản này và làm tiếp, không viết lại từ đầu:

- Thêm bài đầu tiên trong 10 phút, ba bài thực hành, bảng thuật ngữ, ảnh minh họa và bảng thao tác đã thử hoặc chưa thử.
- Sửa liên kết mục lục: GitHub giữ dấu tiếng Việt trong mã tiêu đề, nên liên kết không dấu sẽ không nhảy tới đúng mục.
- Chuyển phần chạy phát triển và biên dịch APK xuống phụ lục, vì người dùng phổ thông không cần.
- Bổ sung năm thao tác mới của nhánh `claude/bo-sung-thao-tac`:
  1. Ràng buộc tiếp tuyến giữa đoạn thẳng và cung, và giữa hai cung.
  2. Chạm biểu tượng vàng trên lưới để xem, tô cam phần liên quan và xóa ràng buộc.
  3. Chạm nhãn số đo màu xanh của nét đang chọn để nhập kích thước.
  4. Chạm hai lần để chọn cả khối cơ bản, kéo mũi tên xanh để đổi kích thước, hoặc chạm mũi tên để nhập số.
  5. Biến đổi → "Căn hai mặt hoặc hai trục trụ".
- Bổ sung phần đo lường của nhánh `claude/do-luong`, ghi rõ là chưa thử trên máy tính bảng:
  1. Đo lường: chạm đối tượng thứ nhất rồi thứ hai để xem khoảng cách, góc, tâm đến tâm; chạm một đường tròn để xem bán kính và đường kính.
  2. "Ghim" giữ số đo trong không gian và lưu cùng dự án; "Bỏ ghim" để xóa.
  3. "Đo nhiều khối" và "Đo nhóm" cho từng khối, tổng thể tích và hộp bao chung.
  4. Đơn vị hiển thị mm, cm, m, in, ft. Ô nhập kích thước vẫn theo mm.
  5. Góc nhìn → Mặt cắt xem trước: phần tô cam là vật liệu bị cắt, có kèm diện tích.
- Bổ sung phần bản vẽ của nhánh `claude/ban-ve-trang` (Nhập và xuất → Lập bản vẽ), ghi rõ là chưa thử trên máy tính bảng:
  1. Trang: thêm, đổi thứ tự, xóa; khổ A4 đến A1, tỷ lệ, góc chiếu, khung tên.
  2. Chạm một hình hoặc số đo để chọn rồi kéo để dời; hai ngón để thu phóng; "Hoàn tác" ở hàng trên cùng.
  3. Kích thước ngang, đứng, thẳng, góc, Ø, R; chọn số đo rồi bấm "Dung sai"; độ nhám và ghi chú.
  4. "Cắt đứng", "Cắt ngang", "Trích chi tiết" và "Thêm trục đo".
  5. Xuất PDF mọi trang, SVG trang đang mở, DXF 1:1 của hình đang chọn.
