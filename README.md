# My3D

Ứng dụng dựng hình 3D dành cho tablet Android, giao diện tiếng Việt. Mã nguồn độc lập, lấy cảm hứng từ quy trình làm việc CAD trên tablet.

## Chạy dự án

Yêu cầu Node.js 22 trở lên. Chạy `npm install`, `npm run build:viewport`, rồi `npm start` và mở bằng Expo Go tương thích SDK 58. Để tạo bản Android: cài Android Studio cùng JDK, chạy `npm run android:build`. Bản APK phát hành cần cấu hình khóa ký riêng.

Lần biên dịch đầu cần nhiều GB cho Gradle, Android SDK và NDK. Script đặt bộ nhớ đệm Gradle trong `.gradle-build` của dự án; nếu có SDK cục bộ trong `.android-sdk-work/sdk` thì ưu tiên sử dụng. Hai thư mục này được loại khỏi Git. Có thể chỉ định SDK và bộ nhớ đệm khác bằng `ANDROID_HOME` và `GRADLE_USER_HOME`.

## Bản đầu tiên

- Tạo khối hộp và khối trụ theo kích thước milimét.
- Xoay, thu phóng, di chuyển góc nhìn bằng cảm ứng; ba góc nhìn cố định.
- Chọn trên hình hoặc danh sách; sửa kích thước, vị trí, nhân bản và xóa.
- Hoàn tác và làm lại tối đa 50 bước trong phiên.
- Tự lưu một dự án khi chỉnh sửa và khi chuyển nền; mở và xuất bản sao JSON định dạng `.my3d`; xuất STL nhị phân theo trục Z hướng lên.
- Thư viện dựng hình được đóng gói trong ứng dụng, không gọi CDN.

## Giới hạn hiện tại

Đây là bản dựng hình bằng lưới tam giác, chưa phải bộ lõi CAD B-rep như Shapr3D. Chưa có sketch, ràng buộc, đùn biên dạng, Boolean, bo/vát cạnh, STEP, bản vẽ kỹ thuật và hỗ trợ lực bút. Khối trụ có 64 cạnh. Các khối giao nhau xuất STL vẫn là các vỏ riêng. STL không lưu thông tin đơn vị; chọn mm trong phần mềm cắt lớp. Dự án giới hạn 500 vật thể, kích thước 10.000 mm, tọa độ ±100.000 mm. Hiệu năng cần đo trên tablet thực tế.

## Quy ước

Toàn bộ giao diện, chú thích do nhóm viết và thông điệp commit dùng tiếng Việt. Tên API/thư viện và định danh kỹ thuật giữ theo chuẩn hệ sinh thái. Không đưa khóa ký hoặc thông tin bí mật vào Git.

## Phối hợp Antigravity

Codex phụ trách mã nguồn chính. Nhiệm vụ rà soát ở `ANTIGRAVITY_TASK.md`, đã gửi qua lệnh `antigravity-ide chat`, yêu cầu Antigravity chỉ ghi kết quả vào `ANTIGRAVITY_REVIEW.md`. Chỉ xem là đã rà soát sau khi có tệp kết quả và đã đọc xác nhận. Không để hai tác nhân sửa cùng tệp đồng thời.

Đã nhận và đối chiếu báo cáo Antigravity. Đợt sửa sau rà soát bổ sung xuất STL nhị phân trực tiếp, chuẩn hóa tệp nhập, lưu khi chuyển nền, thông điệp WebView có số thứ tự, góc nhìn mặt trên nhất quán, tái sử dụng hình học và render theo nhu cầu. Giao diện và hiệu năng trên tablet thực tế vẫn cần kiểm tra.
