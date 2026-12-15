# My3D CAD 07 · Nghiệm thu 15/12/2026

## #105 · Cảnh báo và sửa tham chiếu

Đã tích hợp phần nhận dạng do Antigravity CLI, Gemini 4 Neon XHigh bàn giao. Cả chạm và nhấn giữ đều lấy dấu từ cạnh hoặc mặt ở vùng vẽ. Tệp lưu vị trí tương đối, hướng, loại hình học và chiều dài hoặc diện tích. Với hai vòng đồng tâm, chỉ chấp nhận chỉ số đã chọn nếu duy nhất một ứng viên khớp tâm và chu vi.

Trên máy ảo Android RAM 4 GB, [mở mẫu](cad07/SongSong.my3d) và [đối chiếu khối](cad07/mo-tep.png). Bật Xoay 180° khiến chỉ số cũ trỏ sang cạnh song song. [Cảnh báo](cad07/canh-bao.png) ghi đúng bước Bo cạnh. [Chọn lại](cad07/chon-lai.png) rồi kiểm tra [kết quả](cad07/da-sua.png) và [khởi động lại ứng dụng](cad07/khoi-dong-lai.png). Cạnh đã sửa và ba bước còn nguyên.

Kiểm thử tự động bổ sung trong tests/topoRef.test.mjs dùng OpenCASCADE cho cạnh song song, dữ liệu mô phỏng cho hai mặt đồng phẳng và đường tròn đồng tâm. Tệp cũ thiếu vị trí vẫn chỉ kiểm tra được dữ liệu đã lưu. Vị trí tương đối phụ thuộc hộp bao và trọng tâm lấy mẫu. Khi hình thay đổi lớn có thể cần chọn lại. Chưa bảo đảm định danh duy nhất cho mọi hình.

## #1–#10 · Phác thảo

[Mẫu sáu nét](cad07/SauNet.my3d) đã mở trên máy ảo. Đối chiếu đường cong [trước](cad07/spline.png) và [sau khi kéo điểm](cad07/keo-diem.png). Các phép thử còn lại dùng tests/sketchDoc.test.mjs, tests/sketchCurves.test.mjs và tests/profiles.test.mjs.

- #1–#2. Sửa đoạn 5 thành 25,5 mm. Dùng đường gấp khúc ba đoạn mở để quét mặt cắt tròn bán kính 2 mm, thể tích 120π mm³. Cho phép chọn đường dẫn đã lưu riêng với mặt cắt, tối đa 64 điểm.
- #3–#4. Cung ba điểm giữ điểm giữa ở cả hai chiều, thử cả cung nhỏ xa gốc và ba điểm thẳng hàng. Cung theo tâm có ô nhập bán kính, góc dương và âm. Độ dài tính bằng bán kính nhân góc theo radian.
- #5–#6. Lưu và mở lại spline sau khi kéo điểm, kiểm tra hai đầu đường Bézier không đổi khi kéo tay nắm.
- #7–#9. Kéo góc chữ nhật vẫn giữ tâm, kiểm tra vuông góc của chữ nhật ba điểm và đổi đa giác năm cạnh thành sáu cạnh bằng nhau.
- #10. Đổi kích thước rãnh nghiêng, kiểm tra bán kính và tiếp tuyến tại bốn điểm nối sau khi mở lại. Biên dạng rãnh và đường cong dùng đường gấp khúc lấy mẫu khi dựng, chưa phải cung BREP giải tích.

## Đóng gói

Đã đóng gói vùng vẽ, kiểm tra TypeScript và chạy đạt 147/147 bài trong thư mục làm việc, gồm tests/cad.test.mjs của Antigravity. APK ARM64 dùng khóa thử, chữ ký v2 hợp lệ, JavaScript và WASM cùng mã băm với bản x86_64 đã thử. SHA-256 của My3D-CAD-07-arm64.apk là BA68C751D47D56BB940095F2370CB8B106146AC6D56CC3A81DF393ACA0F7BB55. Chưa đo hiệu năng trên tablet thật.
