# My3D

Ứng dụng dựng hình 3D dành cho tablet Android, giao diện tiếng Việt. Mã nguồn độc lập, lấy cảm hứng từ quy trình làm việc CAD trên tablet.

## Chạy dự án

Yêu cầu Node.js 22 trở lên. Chạy `npm install`, `npm run build:viewport`, rồi `npm start` và mở bằng Expo Go tương thích SDK 58. Để tạo bản Android: cài Android Studio cùng JDK, chạy `npm run android:build`. Bản APK phát hành cần cấu hình khóa ký riêng.

Lần biên dịch đầu cần nhiều GB cho Gradle, Android SDK và NDK. Script đặt bộ nhớ đệm Gradle trong `.gradle-build` của dự án; nếu có SDK cục bộ trong `.android-sdk-work/sdk` thì ưu tiên sử dụng. Hai thư mục này được loại khỏi Git. Có thể chỉ định SDK và bộ nhớ đệm khác bằng `ANDROID_HOME` và `GRADLE_USER_HOME`.

APK mặc định dành cho thiết bị ARM64. Khi cần thêm kiến trúc trình giả lập, chạy `npm run android:build -- -Architectures arm64-v8a,x86_64`. Script giới hạn đường dẫn tệp CMake ở 240 ký tự để tương thích Ninja trên Windows.

Khi thay đổi cấu hình native trong `app.json` hoặc thêm plugin native, chạy thêm cờ `-RegenerateNative` để tạo lại dự án Android. Các thay đổi giao diện và TypeScript thông thường dùng lại dự án native để tận dụng bộ nhớ đệm biên dịch.

## Bản đầu tiên

- Tạo khối hộp và khối trụ theo kích thước milimét.
- Xoay, thu phóng, di chuyển góc nhìn bằng cảm ứng; ba góc nhìn cố định.
- Chọn trên hình hoặc danh sách; sửa kích thước, vị trí, nhân bản và xóa.
- Hoàn tác và làm lại tối đa 50 bước trong phiên.
- Tự lưu một dự án khi chỉnh sửa và khi chuyển nền; mở và xuất bản sao JSON định dạng `.my3d`; xuất STL nhị phân theo trục Z hướng lên.
- Thư viện dựng hình được đóng gói trong ứng dụng, không gọi CDN.

## Chế độ CAD ngoại tuyến

Ứng dụng mở thẳng vào không gian CAD. Chạm tên bản vẽ ở góc trên trái để đổi tên hoặc mở chế độ cơ bản. Trong chế độ cơ bản, nhấn **Mở CAD** để quay lại.

- Thanh công cụ bên trái mở Phác thảo, Thêm, Biến đổi và Công cụ. Khi phác thảo, có thể ẩn bảng thông số để vẽ rộng hơn và mở lại bằng nút Thông số.
- Chạm một mặt khối định hướng ở góc trên phải để đặt góc nhìn. Nút hình ngôi nhà đưa mô hình về góc nhìn vừa khung. Góc dưới phải có thêm lựa chọn góc nhìn và nút bật hoặc tắt lưới.
- Vật thể và Đo lường nằm ở góc dưới trái. Mở Lịch sử hoặc Xuất ở góc trên phải. Bảng Xuất có cả lệnh nhập tệp.

Lần đầu ứng dụng chép các khối cơ bản vào bản CAD riêng nếu có tối đa 128 khối. Những lần sau ứng dụng mở bản CAD đã lưu. Dùng **Chép từ bản cơ bản** để thay thế bản CAD khi cần. Bản cơ bản vẫn dùng lưới tam giác, định dạng .my3d chỉ lưu bản cơ bản.

- Bản CAD dùng OpenCASCADE qua occt-wasm 5.27.0, trục Z hướng lên, đơn vị mm. Thông tin nguồn và giấy phép nằm tại licenses/occt-wasm.
- Chạm mặt cần chỉnh gần cạnh muốn bo hoặc vát. Mặt sáng và cạnh màu cam cho biết lựa chọn. Kiểm tra lựa chọn trước khi áp dụng. Để trừ hai khối, chọn khối đích rồi chọn khối công cụ trong Sửa khối.
- Phác thảo bằng cách chạm các đỉnh trên lưới 1, 5, 10 hoặc 25 mm hoặc nhập tọa độ đa giác. Đùn trên XY, quay trên XZ. Chưa có vẽ tay tự do, Sweep, Loft, IGES hay bản vẽ kỹ thuật hoàn chỉnh.
- Lịch sử tự lưu riêng trên máy. Có thể quay lại một bước, làm lại hoặc sửa độ dịch của phép biến đổi cuối. Mỗi lần dựng lại chạy từ đầu để tránh cộng dồn phép biến đổi. Khi thay bản CAD, lịch sử cũ bị thay thế. Tệp xuất chỉ chứa hình học.
- Nhập STEP, BREP nhị phân và STL tối đa 512 KB mỗi tệp. STL là lưới, không khôi phục mặt giải tích. Xuất tối đa 32 MB. Giới hạn 256 bước, 128 khối và 300.000 tam giác hiển thị. Các giới hạn chưa bảo đảm tương thích mọi máy RAM 4 GB.

## Quy ước

Toàn bộ giao diện, chú thích do nhóm viết và thông điệp commit dùng tiếng Việt. Tên API/thư viện và định danh kỹ thuật giữ theo chuẩn hệ sinh thái. Không đưa khóa ký hoặc thông tin bí mật vào Git.

## Phối hợp Antigravity

Codex phụ trách mã nguồn chính. Nhiệm vụ rà soát ở `ANTIGRAVITY_TASK.md`, đã gửi qua lệnh `antigravity-ide chat`, yêu cầu Antigravity chỉ ghi kết quả vào `ANTIGRAVITY_REVIEW.md`. Chỉ xem là đã rà soát sau khi có tệp kết quả và đã đọc xác nhận. Không để hai tác nhân sửa cùng tệp đồng thời.

Đã nhận và đối chiếu báo cáo Antigravity. Đợt sửa sau rà soát bổ sung xuất STL nhị phân trực tiếp, chuẩn hóa tệp nhập, lưu khi chuyển nền, thông điệp WebView có số thứ tự, góc nhìn mặt trên nhất quán, tái sử dụng hình học và render theo nhu cầu. Giao diện và hiệu năng trên tablet thực tế vẫn cần kiểm tra.

