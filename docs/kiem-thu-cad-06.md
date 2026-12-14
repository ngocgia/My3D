# My3D CAD 06 · Lịch sử và tham số

Ngày thử 14/12/2026. Kiểm thử hình học dùng OpenCASCADE WASM. Đối chiếu với mã ở tests/advancedModeling.test.mjs và tests/profiles.test.mjs.

## #92 · Chỉnh thông số

Kiểm tra 15 loại bước qua cùng hàm xử lý dữ liệu nhập của trình sửa. Tạo bản nháp, kiểm tra bước gốc không đổi, ghi bản sửa ra tệp, đọc lại và dựng bằng nhân CAD. So sánh thể tích, số khối hoặc hộp bao trước và sau.

- Khối cơ bản, đùn, quay, chuyển tiếp mặt cắt và quét.
- Bo, vát, khoét vỏ và dịch mặt.
- Biến đổi đều, biến đổi từng trục, dãy thẳng, dãy tròn, đối xứng và tách khối.

Đã thêm cao độ và kích thước mặt cắt, tọa độ đường dẫn quét, gốc mặt phẳng, tâm biến đổi và gốc trục. Chỉ ghi các ô đã sửa để tránh làm tròn những ô khác. Các bước không có tham số số như xóa và hợp khối không hiện trình sửa kích thước.

## #102 · Hợp nhất lịch sử

Mỗi khối được lưu bằng BREP nhị phân với mã gốc. Cảnh báo trước về khối ẩn, bước tạm tắt, điểm dừng và công thức. Nếu có khối khóa, dữ liệu vượt ngân sách tự lưu hoặc kết quả dựng lại không khớp mã khối, thể tích, diện tích và hộp bao, thao tác bị chặn. Kiểm tra hai khối trong [tệp CAD 05](cad05/De05.my3d), mở lại, xóa riêng một khối, đối chiếu với mô hình ban đầu. Hoàn tác trong phiên theo cơ chế chung.

## #105 · Sửa tham chiếu

[Mẫu Thử chọn lại](cad06/Thu06.my3d) có một bước xoay tạm tắt trước bước bo. Bật xoay làm đổi hướng cạnh. Phần xem trước chỉ dùng những bước trước bước lỗi và không ghi vào thư viện. Kiểm thử riêng cạnh phụ thứ hai, từ chối chọn trùng hoặc sai vật thể và sửa mặt đích của lệnh đùn. Dấu nhận dạng dựa trên hướng cạnh và pháp tuyến mặt phẳng. Chưa phân biệt được mọi cặp cạnh song song, mặt đồng hướng hoặc đường cong không có dấu nhận dạng.

## #106 · Tính lại theo đầu vào

Giữ kết quả BREP của từng bước theo nội dung và phiên bản các khối đầu vào, ngân sách 4 MiB cho dữ liệu và khóa bộ nhớ đệm. Khi sửa dịch 10 thành 20 mm, chỉ phép dịch và bo phụ thuộc cần tính lại. Hai bước độc lập được dùng lại. Tọa độ X của hộp rộng 20 mm từ 10 đến 30, tâm ở 20. Thử tiếp với phép khoét đổi đường kính và bộ nhớ đệm chỉ 1 byte. Các kết quả khớp khi dựng từ đầu. Vẫn phải đọc lại BREP và tạo lưới hiển thị, chưa đo mức tăng tốc trên máy thật.

## Bằng chứng trên máy ảo Android 4 GB

- #102. Với [ba bước ban đầu](cad06/truoc-gop.png), My3D [cảnh báo trước khi hợp nhất](cad06/canh-bao-gop.png). [Sau khi gộp](cad06/sau-gop.png), khối còn 20 461,416 mm³ và 5 780,035 mm² như trước. [Hoàn tác](cad06/hoan-tac-gop.png) khôi phục ba bước.
- #105. Bật [Xoay thử](cad06/truoc-xoay.png) làm xuất hiện [cảnh báo đúng bước và cạnh](cad06/mat-tham-chieu.png). Từ [màn hình chọn lại](cad06/chon-lai.png), [Hủy](cad06/huy-chon.png) giữ nguyên ba bước và trạng thái tạm tắt. Bật lại và [chọn cạnh khác](cad06/sau-chon.png) cho phép dựng tiếp. Giữ ô mở cho trường hợp cùng hướng.
- #92. Nhập Dịch X = 10 mm rồi [Hủy](cad06/huy-sua.png). [Mở lại vẫn là 0](cad06/sau-huy-sua.png). Thử giao diện trực tiếp trên bước biến đổi, các loại khác kiểm tra bằng mã và các đợt trước.
- #106. Dịch từ [10 mm](cad06/dich-10.png) lên [20 mm](cad06/dich-20.png), [hoàn tác về 10 mm](cad06/ve-10.png), [làm lại thành 20 mm](cad06/lam-lai-20.png). Bước bo cạnh vẫn còn.

## Bản cài

Đã đóng gói không gian 3D, kiểm tra TypeScript và chạy đạt 136/136 bài. Bản thử x86_64 và ARM64 có cùng mã băm tương ứng cho gói JavaScript và nhân WASM. APK ARM64 ký bằng khóa thử, chữ ký v2 hợp lệ. SHA-256 của My3D-CAD-06-arm64.apk là 71340702E27C5DF3B181375A4F4A0D8DFAD603553460361BF7B6999338D380C1. Chưa thử trên Xiaomi Pad 6 và tablet 4 GB thật.
