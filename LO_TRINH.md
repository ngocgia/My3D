# My3D • Lộ trình và checklist 183 hạng mục

**Cập nhật 15/12/2026** · [Nhật ký bàn giao](#ban-giao)

Mốc ban đầu là mã nguồn `4ba92ca`, bản My3D-CAD-02 và 39 bài kiểm thử. Các màu dưới đây phản ánh mốc đó. Những mục đã có mã nhưng còn chờ thử nghiệm được ghi riêng trong nhật ký. Số ô đã tích chỉ tính các mục đã nghiệm thu.

## Bắt đầu phiên tiếp theo

1. Đọc [quy ước](AGENTS.md), [phân công](COORDINATION.md) và [trạng thái](CODEX_STATUS.md). Chạy `git status --short` và `node scripts/kiem-tra-lo-trinh.mjs`. Giữ nguyên các tệp đang làm dở của bên khác.
2. **Đối chiếu CAD 07.** Xem [báo cáo](docs/kiem-thu-cad-07.md) và thử lại #105 trên máy thật với các cạnh song song.
3. **Kiểm tra tiếp G2.** Ưu tiên #17–#24, bắt đầu từ lưu phác thảo độc lập và kéo đỉnh. Xem [báo cáo CAD 08](docs/kiem-thu-cad-08.md). Thử lại #134 với biến trên tablet thật.
4. **Đối chiếu #86–#91 trên máy thật.** Chạm thân trụ nghiêng để tạo trục tâm và mặt tiếp tuyến. Chọn hai đỉnh để dựng trục, thử cả hai điểm trùng nhau. Ghi nhớ mặt đầu rồi chọn mặt thứ hai để dựng giao tuyến, thử cả hai mặt song song. Thử mặt vuông góc trên đoạn thẳng, cung tròn và đường cong tự do. Trong Vật thể, đổi tên, ẩn, hiện, dùng để phác thảo hoặc xoay. Mở lại dự án và so sánh. Với #87, cần lấy tiếp tuyến trực tiếp từ đường cong tại tham số gần điểm chạm để thay phần xấp xỉ.
5. Ghi kết quả máy ảo và hai máy thật riêng rẽ vào nhật ký. Chỉ đánh dấu khi có bằng chứng theo tiêu chí bên dưới.

## Cách đọc và cập nhật

- Mỗi mã được ghi đúng một lần trong checklist. Giữ nguyên mã khi đổi thứ tự ưu tiên. Mỗi dòng có tên việc và một phép thử tối thiểu.
- Trạng thái **lúc lập danh sách** theo lần rà soát trước gồm 🔴 chưa có (117), 🟠 có một phần (23), 🔵 đã có mã liên quan, cần kiểm tra và tích hợp (43). Màu không thay thế kết quả thử trên ứng dụng.
- Trạng thái **hiện tại** dùng `[ ]` cho việc còn mở và `[x]` khi đã tích hợp, kiểm thử đạt và có bằng chứng trong nhật ký. Nếu lỗi tái xuất, mở lại ô. Chạy `node scripts/kiem-tra-lo-trinh.mjs` để xem số đã xong theo giai đoạn và phát hiện thiếu hoặc trùng mã.
- Mọi giai đoạn đều kiểm tra giao diện tiếng Việt, dữ liệu cũ, trải nghiệm cảm ứng và bộ nhớ. Phân biệt hình học B-rep với lưới hiển thị. Một số mục là đề xuất mở rộng My3D, không phải xác nhận Shapr3D có đủ mọi mục.

## Thứ tự triển khai

| Giai đoạn | Ưu tiên | Mã gốc | Số mục |
|---|---|---|---:|
| [G1 · Dự án và an toàn dữ liệu](#g1) | Rất cao | 124–125, 119–123, 134, 126–133 | 16 |
| [G2 · Phác thảo và ràng buộc](#g2) | Rất cao | 1–24, 25–41 | 41 |
| [G3 · Thao tác trực tiếp trên tablet](#g3) | Rất cao | 69–81, 42, 169–183 | 29 |
| [G4 · Lịch sử và tham số](#g4) | Rất cao | 92–106 | 15 |
| [G5 · Dựng hình nâng cao](#g5) | Cao | 82–91, 43–68 | 36 |
| [G6 · Đo và bản vẽ kỹ thuật](#g6) | Cao | 107–118, 135–153 | 31 |
| [G7 · Vật liệu, kết xuất và định dạng](#g7) | Sau nhóm cốt lõi | 154–168 | 15 |
| [G8 · Đồng bộ, cộng tác và kiểm thử phát hành](#g8) | Sau lưu cục bộ | Ngoài 183 | 0 |
| **Tổng** | | | **183** |

<a id="g1"></a>

## G1 · Dự án và an toàn dữ liệu

Lưu, mở, nhân bản và phục hồi thiết kế mà không ghi đè dự án khác. Làm phần quản lý phác thảo và trục của #130 khi các loại đó đã có ở G2 và G5.

### Sao lưu và mở bản CAD

- [x] **#124** 🔴 **Lưu toàn bộ lịch sử CAD vào tệp My3D** — Xuất tệp có phiên bản, tên, đơn vị, các bước, tham chiếu và dữ liệu nhập cần thiết.
- [x] **#125** 🔴 **Mở lại tệp My3D đầy đủ CAD** — Nhập thành dự án riêng, dựng lại và sửa tiếp được, tệp hỏng không làm mất bản đang mở.

### Thư viện dự án

- [x] **#119** 🔴 **Màn hình quản lý nhiều dự án** — Tạo A và B, chỉnh riêng, khởi động lại và mở đúng từng dự án.
- [x] **#120** 🔴 **Ảnh thu nhỏ xem trước dự án** — Lưu lại sau khi đổi hình, ảnh đúng dự án và cập nhật.
- [x] **#121** 🔴 **Thư mục dự án** — Tạo, đổi tên và chuyển dự án giữa hai thư mục.
- [x] **#122** 🔴 **Nhân bản dự án** — Bản sao có mã riêng, sửa hoặc xóa bản sao không ảnh hưởng gốc.
- [x] **#123** 🔴 **Thùng rác và khôi phục dự án** — Đưa vào thùng rác rồi khôi phục đủ tên, hình và lịch sử.

### Khôi phục phiên bản

- [x] **#134** 🔴 **Sao lưu tự động nhiều phiên bản** — Tạo ít nhất hai phiên bản, phục hồi bản trước mà vẫn giữ bản mới.

### Quản lý vật thể và lựa chọn

- [x] **#126** 🔵 **Thư mục nhóm vật thể** — Chuyển hai khối vào nhóm và ẩn hiện cả nhóm.
- [x] **#127** 🔴 **Đổi tên từng vật thể** — Tên tồn tại qua dựng lại, hoàn tác và mở tệp.
- [x] **#128** 🔵 **Khóa vật thể chống chỉnh sửa** — Chặn sửa, dịch và xóa đến khi mở khóa.
- [x] **#129** 🟠 **Lưu trạng thái ẩn hiện vật thể** — Ẩn một khối, dựng thêm khối khác và mở lại vẫn giữ trạng thái.
- [x] **#130** 🔵 **Quản lý riêng khối, phác thảo, trục và mặt phẳng** — Lọc theo loại, chọn và định vị đúng phần tử trong vùng vẽ.
- [x] **#131** 🔴 **Tìm kiếm vật thể theo tên** — Tìm theo một phần tên tiếng Việt, xóa bộ lọc để hiện đủ.
- [x] **#132** 🔴 **Chọn nhiều vật thể bằng vùng quét** — Kéo vùng, kiểm tra tập được chọn và khả năng bỏ chọn.
- [x] **#133** 🔴 **Lọc lựa chọn theo mặt, cạnh, điểm và khối** — Mỗi bộ lọc chỉ cho chọn đúng loại hình học.

<a id="g2"></a>

## G2 · Phác thảo và ràng buộc

Ưu tiên #23, #1, #2, #20 rồi #25–41. Kết nối nét với vùng kín và dựng khối. #19 dùng lại mặt phẳng từ G5, #24 cần kiểm thử bút cùng G3.

### Phác thảo 2D

- [x] **#1** 🔴 **Vẽ đoạn thẳng độc lập** — Chọn hai điểm, lưu một đoạn mở và sửa chiều dài.
- [x] **#2** 🟠 **Vẽ đường liên tục không khép kín** — Kết thúc chuỗi ba đoạn mà không nối hai đầu, dùng lại làm đường dẫn.
- [x] **#3** 🔴 **Cung tròn qua ba điểm** — Cung đi qua cả ba điểm, báo lỗi khi chúng thẳng hàng.
- [x] **#4** 🔴 **Cung tròn theo tâm và bán kính** — Nhập tâm, bán kính và góc quét, kiểm tra hai chiều quay.
- [x] **#5** 🔵 **Đường cong Spline** — Vẽ qua các điểm, kéo điểm và dựng lại đúng đường cong sau khi mở tệp.
- [x] **#6** 🔴 **Đường cong bằng điểm điều khiển** — Kéo tay nắm để đổi độ cong mà vẫn giữ hai đầu.
- [x] **#7** 🔴 **Chữ nhật từ tâm** — Điểm đầu là tâm, thay rộng và cao vẫn giữ nguyên tâm.
- [x] **#8** 🔴 **Chữ nhật theo ba điểm** — Hai điểm định hướng cạnh, điểm thứ ba xác định chiều cao vuông góc.
- [x] **#9** 🔴 **Đa giác đều theo số cạnh** — Đổi từ 5 sang 6 cạnh và kiểm tra các cạnh bằng nhau.
- [x] **#10** 🔴 **Rãnh dài hai đầu tròn** — Hai cung tiếp tuyến với hai cạnh, sửa được bề rộng và chiều dài.
- [x] **#11** 🔵 **Cắt đoạn thừa (Trim)** — Chạm phần giữa hai giao điểm, chỉ phần đó bị xóa.
- [x] **#12** 🔴 **Kéo dài đường (Extend)** — Kéo tới giao điểm hợp lệ gần nhất, báo khi không giao.
- [x] **#13** 🔵 **Tạo đường song song (Offset)** — Nhập độ lệch hai phía, kiểm tra khoảng cách và góc nối.
- [x] **#14** 🔵 **Đối xứng phác thảo** — Chọn trục và phản chiếu các nét, giữ đúng khoảng cách đến trục.
- [x] **#15** 🔴 **Sao chép phác thảo theo dãy** — Đổi số lượng và bước, không nhân đôi nét gốc.
- [x] **#16** 🔴 **Đường dựng phụ** — Bật tắt tính chất dựng phụ, nét phụ không chia vùng đùn.
- [ ] **#17** 🔴 **Chiếu cạnh 3D lên mặt phẳng** — Chọn cạnh và mặt phẳng, dùng nét chiếu để dựng hình mới.
- [ ] **#18** 🔴 **Phác thảo trên mặt vật thể** — Vẽ trên mặt nghiêng, đùn theo đúng pháp tuyến của mặt.
- [ ] **#19** 🔴 **Phác thảo trên mặt phẳng tùy chỉnh** — Lưu hệ trục cục bộ, mở lại vẫn đúng hướng và vị trí.
- [ ] **#20** 🔴 **Kéo điểm chỉnh sửa biên dạng** — Kéo một đỉnh, các đoạn nối cập nhật và hoàn tác được.
- [ ] **#21** 🔵 **Chọn nhiều vùng kín trong một phác thảo** — Tô sáng từng vùng và đùn đúng các vùng đã chọn.
- [ ] **#22** 🔵 **Nhận diện biên dạng có lỗ** — Đùn hai vòng tròn đồng tâm thành ống rỗng, kiểm tra thể tích.
- [ ] **#23** 🔴 **Lưu và sửa phác thảo độc lập** — Đóng ứng dụng trước khi đùn, mở lại và sửa được từng nét.
- [ ] **#24** 🔴 **Nhận dạng hình vẽ bằng bút** — Vẽ gần tròn hoặc thẳng, cho phép nhận hoặc bỏ gợi ý chuẩn hóa.

### Ràng buộc và kích thước

- [ ] **#25** 🔵 **Ràng buộc nằm ngang** — Kéo một đầu đoạn, hai đầu vẫn cùng tọa độ Y.
- [ ] **#26** 🔵 **Ràng buộc thẳng đứng** — Kéo một đầu đoạn, hai đầu vẫn cùng tọa độ X.
- [ ] **#27** 🔵 **Ràng buộc song song** — Xoay đoạn thứ nhất, đoạn còn lại vẫn song song.
- [ ] **#28** 🔵 **Ràng buộc vuông góc** — Thay đổi một cạnh, góc vẫn bằng 90°.
- [ ] **#29** 🔵 **Ràng buộc tiếp tuyến** — Đổi bán kính, đường và cung vẫn tiếp xúc không cắt nhau.
- [ ] **#30** 🔵 **Ràng buộc đồng tâm** — Dịch vòng ngoài, vòng trong giữ cùng tâm.
- [ ] **#31** 🔵 **Ràng buộc trùng điểm** — Kéo một điểm, điểm ghép di chuyển cùng nó.
- [ ] **#32** 🔵 **Ràng buộc bằng nhau** — Sửa một kích thước, phần tử ghép nhận cùng giá trị.
- [ ] **#33** 🔵 **Ràng buộc trung điểm** — Đổi chiều dài đoạn, điểm ghim vẫn chia đoạn thành hai phần bằng nhau.
- [ ] **#34** 🔵 **Ràng buộc đối xứng** — Kéo một bên, bên kia phản chiếu qua trục đã chọn.
- [ ] **#35** 🔵 **Khóa và mở khóa hình học** — Khóa chặn kéo điểm, mở khóa cho phép chỉnh lại.
- [ ] **#36** 🔴 **Tự động tạo ràng buộc khi vẽ** — Gợi ý khi gần ngang hoặc đứng, tắt được và không ép khi người dùng bỏ qua.
- [ ] **#37** 🔴 **Biểu tượng ràng buộc trên hình** — Chọn biểu tượng để xem quan hệ, xóa đúng quan hệ đó.
- [ ] **#38** 🔴 **Phân biệt phác thảo đủ và thiếu ràng buộc** — Báo đúng trạng thái khi thêm rồi gỡ kích thước cuối.
- [ ] **#39** 🔴 **Cảnh báo xung đột ràng buộc** — Chỉ ra hai giá trị mâu thuẫn, giữ hình hợp lệ trước đó.
- [ ] **#40** 🔴 **Nhập kích thước trực tiếp trên đường vẽ** — Chạm nhãn chiều dài, nhập 25,5 mm và kiểm tra độ dài.
- [ ] **#41** 🟠 **Đổi kích thước và tự cập nhật hình học** — Đổi kích thước một cạnh, hình vẫn kín và các ràng buộc vẫn đúng.

<a id="g3"></a>

## G3 · Thao tác trực tiếp trên tablet

Bắt đầu với #69, #70 và #80. Thử trên cả màn hình ngang và dọc. #81 cần chọn nhiều ở G1. #75 mở rộng khi có trục G5.

### Di chuyển và biến đổi

- [ ] **#69** 🔴 **Tay nắm di chuyển XYZ (Gizmo)** — Kéo từng mũi tên, chỉ tọa độ theo trục đó thay đổi.
- [ ] **#70** 🔴 **Vòng xoay trực tiếp trên vật thể** — Kéo vòng xoay và chốt góc 45° quanh trục chọn.
- [ ] **#71** 🔴 **Kéo mũi tên thay đổi kích thước** — Kéo đổi chiều dài, khóa được giá trị bằng bàn phím số.
- [ ] **#72** 🔴 **Thay đổi tâm xoay trực tiếp** — Bắt tâm vào một đỉnh, xoay và kiểm tra đỉnh đứng yên.
- [ ] **#73** 🔴 **Căn chỉnh hai vật thể (Align)** — Ghép hai mặt phẳng hoặc hai trục trụ và đảo hướng được.
- [ ] **#74** 🔴 **Di chuyển từ điểm đến điểm (Translate)** — Điểm nguồn trùng điểm đích sau khi dịch.
- [ ] **#75** 🔴 **Xoay quanh cạnh hoặc trục tùy chọn** — Xoay quanh một cạnh nghiêng, các điểm trên trục giữ nguyên.
- [ ] **#76** 🔴 **Đổi tỷ lệ riêng từng trục** — Nhân đôi X, giữ Y và Z, kiểm tra kích thước sau khi lưu.
- [ ] **#77** 🟠 **Đối xứng qua mặt vật thể bất kỳ** — Chọn trực tiếp mặt phẳng nghiêng của khối làm mặt gương.
- [ ] **#78** 🔵 **Sao chép theo nhiều phương** — Tạo dãy 2 × 3 với hai bước độc lập, đủ sáu vị trí kể cả gốc.
- [ ] **#79** 🔵 **Sao chép vòng tròn theo góc tùy chỉnh** — Tạo dãy 180° và 360°, không trùng bản đầu khi đủ vòng.
- [ ] **#80** 🔴 **Xem trước biến đổi trước khi xác nhận** — Hủy trả nguyên trạng, xác nhận chỉ thêm một bước.
- [ ] **#81** 🔴 **Chọn và biến đổi nhiều vật thể** — Dịch cả nhóm một lần, giữ nguyên khoảng cách tương đối.

### Kéo mặt

- [ ] **#42** 🔴 **Kéo mặt khối để đùn** — Kéo theo pháp tuyến, xem trước và nhập chính xác độ dài trước khi áp dụng.

### Cảm ứng, bút và giao diện

- [ ] **#169** 🔴 **Tối ưu Xiaomi Smart Pen** — Thử chọn cạnh nhỏ, kéo điểm và viết bằng bút thật trên Xiaomi Pad 6.
- [ ] **#170** 🔴 **Chống chạm lòng bàn tay** — Tì tay khi vẽ bằng bút, không phát sinh nét hoặc xoay ngoài ý muốn.
- [ ] **#171** 🔴 **Phân biệt thao tác bút và ngón tay** — Cùng một vị trí, nhận diện đúng loại đầu vào và thực hiện đúng lệnh.
- [ ] **#172** 🔴 **Dùng bút vẽ và ngón tay xoay mô hình** — Đổi qua lại không làm mất nét hoặc thêm đỉnh ngoài ý muốn.
- [ ] **#173** 🔴 **Chạm hai lần chọn cả vật thể** — Chạm hai lần lên mặt, chọn toàn khối thay vì một mặt.
- [ ] **#174** 🔴 **Nhấn giữ mở trình đơn ngữ cảnh** — Hiện lệnh theo đối tượng, hủy không thay đổi hình.
- [ ] **#175** 🟠 **Thanh công cụ thích ứng theo lựa chọn** — Chọn điểm, cạnh, mặt, khối và nhóm, chỉ bật lệnh áp dụng được.
- [ ] **#176** 🔴 **Chuyển thanh công cụ sang phải cho người thuận tay trái** — Đổi bên, mở lại và xoay tablet vẫn giữ bố cục.
- [ ] **#177** 🟠 **Giao diện sáng và tối** — Chuyển chủ đề ngay trong CAD, kiểm tra độ tương phản chữ, lưới và vùng chọn.
- [ ] **#178** 🔴 **Phím tắt bàn phím ngoài** — Kiểm tra hoàn tác, làm lại, xóa và hủy, không chiếm phím khi nhập chữ.
- [ ] **#179** 🔴 **Lưu góc nhìn tùy chỉnh** — Lưu và gọi lại đúng vị trí, hướng, độ phóng đại và phép chiếu.
- [ ] **#180** 🔴 **Phóng vừa vật thể được chọn** — Căn khung theo riêng vật chọn dù có khối khác ở xa.
- [ ] **#181** 🟠 **Kéo xoay khối định hướng** — Kéo trên khối để xoay liên tục, chạm mặt vẫn chuyển góc chuẩn.
- [ ] **#182** 🔴 **Hiển thị kích thước cạnh vật thể** — Nhãn bám đúng đối tượng khi đổi góc nhìn, không che tay nắm.
- [ ] **#183** 🔴 **Ẩn toàn bộ giao diện khi xem sản phẩm** — Ẩn các thanh công cụ, phục hồi được bằng thao tác rõ ràng.

<a id="g4"></a>

## G4 · Lịch sử và tham số

Dùng dự án mẫu từ G1, phác thảo từ G2. Chỉ bật tính lại từng phần sau khi đối chiếu hình học với dựng từ đầu và thử mất tham chiếu.

### Chỉnh sửa và tính lại

- [x] **#92** 🟠 **Chỉnh thông số mọi bước lịch sử** — Mở và sửa từng loại bước có tham số, hủy không đổi kết quả.
- [x] **#93** 🟠 **Sửa kích thước khối đã tạo** — Đổi chiều rộng hộp và đường kính trụ đã lưu mà không dựng lại bằng tay.
- [x] **#94** 🔴 **Sửa phác thảo gốc và cập nhật khối 3D** — Đổi đường kính phác thảo từ 10 thành 15 mm, khối đùn đổi theo.
- [x] **#95** 🟠 **Tự cập nhật bước phụ thuộc** — Sửa bước đầu, kiểm tra đùn, cắt và bo phía sau vẫn đúng.
- [x] **#96** 🔵 **Tạm vô hiệu hóa bước (Suppress)** — Tắt và bật lại một bước, khôi phục đúng kết quả ban đầu.
- [x] **#97** 🟠 **Chèn điểm dừng lịch sử (Breakpoint)** — Đặt, dịch và bỏ điểm dừng mà không mất bước phía sau.
- [x] **#98** 🔴 **Sắp xếp lại bước lịch sử** — Cho đổi thứ tự hai bước độc lập, chặn đảo quan hệ phụ thuộc.
- [x] **#99** 🔴 **Sao chép bước lịch sử** — Bản sao có mã riêng, sửa nó không thay đổi bước gốc.
- [x] **#100** 🔴 **Đổi tên bước lịch sử** — Tên tiếng Việt còn nguyên sau khi mở lại.
- [x] **#101** 🔴 **Lọc lịch sử theo vật thể** — Chọn một khối và chỉ hiển thị các bước liên quan.
- [x] **#102** 🔴 **Hợp nhất lịch sử thiết kế** — Giữ hình học và thông báo tác động trước khi gộp.
- [x] **#103** 🔵 **Biến tham số dùng chung** — Tạo biến, dùng ở hai kích thước và đổi giá trị một lần.
- [x] **#104** 🟠 **Liên kết kích thước bằng công thức** — Lưu biểu thức theo biến, tự tính lại và từ chối vòng phụ thuộc.
- [x] **#105** 🟠 **Cảnh báo và sửa lỗi mất tham chiếu** — Chỉ rõ bước lỗi, cho chọn lại mặt hoặc cạnh, không âm thầm đổi đích.
- [x] **#106** 🟠 **Chỉ tính lại các bước bị ảnh hưởng** — So sánh với dựng từ đầu, sửa dịch 10 thành 20 mm phải ra 20 mm, không ra 30 mm.

<a id="g5"></a>

## G5 · Dựng hình nâng cao

Làm mặt phẳng và trục trước. Kiểm tra thể tích, độ kín, hoàn tác, lưu và mở lại với mỗi lệnh mới. Hoàn tất các mục phụ thuộc G5 của G1–G3.

### Mặt phẳng, trục và hình học dựng phụ

- [ ] **#82** 🔴 **Mặt phẳng cách một mặt có sẵn** — Chọn mặt gốc, nhập độ lệch âm hoặc dương, đo lại.
- [ ] **#83** 🔴 **Mặt phẳng qua ba điểm** — Chứa cả ba điểm và từ chối ba điểm thẳng hàng.
- [ ] **#84** 🔴 **Mặt phẳng giữa hai mặt** — Với hai mặt song song, kiểm tra khoảng cách hai bên bằng nhau.
- [ ] **#85** 🔴 **Mặt phẳng nghiêng theo góc** — Chọn bản lề, nhập góc và đo góc nhị diện.
- [x] **#86** 🔴 **Mặt phẳng tiếp tuyến** — Dựng tiếp tuyến với mặt trụ qua vị trí đã chọn.
- [ ] **#87** 🔴 **Mặt phẳng vuông góc đường cong** — Pháp tuyến trùng hướng tiếp tuyến đường cong tại điểm chọn.
- [x] **#88** 🔴 **Trục qua hai điểm** — Trục đi qua hai điểm và từ chối điểm trùng.
- [x] **#89** 🔴 **Trục tâm hình trụ** — Chọn mặt trụ, dựng đúng đường tâm kể cả khi trụ nghiêng.
- [x] **#90** 🔴 **Trục giao hai mặt phẳng** — Dựng giao tuyến và báo khi hai mặt song song.
- [x] **#91** 🔴 **Quản lý và ẩn hiện hình học dựng phụ** — Ẩn từng trục hoặc mặt phẳng, các bước phụ thuộc vẫn hoạt động.

### Chỉnh sửa và tạo khối

- [ ] **#43** 🔴 **Đùn đến một mặt khác** — Mặt cuối trùng mặt đích, cập nhật khi đích dịch chuyển.
- [ ] **#44** 🔴 **Đùn xuyên toàn bộ vật thể** — Tăng độ dày khối đích, lỗ vẫn xuyên hết.
- [ ] **#45** 🔴 **Đùn có góc nghiêng** — Đổi dấu góc, kiểm tra tiết diện đầu và cuối.
- [ ] **#46** 🔵 **Đùn hai phía với khoảng cách khác nhau** — Đùn 10 mm và 4 mm về hai phía, đo tổng 14 mm.
- [ ] **#47** 🔴 **Quay tạo hình xoắn ốc** — Đặt bước và số vòng, đo đúng chiều cao và chiều xoắn.
- [ ] **#48** 🟠 **Quét theo đường cong bất kỳ (Sweep)** — Quét qua cung và spline, kiểm tra khối kín không bị xoắn ngoài ý muốn.
- [ ] **#49** 🔴 **Quét theo cạnh vật thể 3D** — Chọn chuỗi cạnh nối tiếp làm đường dẫn, báo khi chuỗi bị đứt.
- [ ] **#50** 🟠 **Nối mặt cắt theo đường dẫn phụ (Loft)** — Chọn đường cắt qua các tiết diện và kiểm tra biên kết quả bám đường.
- [ ] **#51** 🔴 **Nối mặt cắt theo đường tâm** — Dẫn các tiết diện theo một đường tâm cong.
- [ ] **#52** 🔴 **Nối mặt cắt trên các mặt phẳng không song song** — Nối hai tiết diện nghiêng thành khối hợp lệ.
- [ ] **#53** 🟠 **Bo nhiều cạnh cùng lúc** — Bo ít nhất hai cạnh trong một bước, hoàn tác cùng lúc.
- [ ] **#54** 🔴 **Bo cạnh với bán kính thay đổi** — Gán hai bán kính đầu và cuối, kiểm tra mặt chuyển tiếp.
- [ ] **#55** 🔴 **Bo cạnh liên tục theo tiếp tuyến** — Tự chọn chuỗi tiếp tuyến và dừng tại góc gãy.
- [ ] **#56** 🔵 **Vát cạnh với hai khoảng cách khác nhau** — Nhập 2 và 3 mm, đổi phía và đo lại.
- [ ] **#57** 🟠 **Khoét vỏ với nhiều mặt mở** — Bỏ hai mặt đối diện, kiểm tra thành còn lại đúng độ dày.
- [ ] **#58** 🔵 **Khoét vỏ hướng ra ngoài** — Giữ kích thước trong và tăng kích thước ngoài đúng độ dày.
- [ ] **#59** 🔵 **Tạo độ dốc (Draft)** — Chọn mặt, hướng và mặt trung hòa, xác nhận góc sau khi dựng.
- [ ] **#60** 🔴 **Thay thế mặt (Replace Face)** — Kéo dài hoặc cắt gọn mặt đến mặt đích và giữ khối kín.
- [ ] **#61** 🔴 **Xóa mặt và phục hồi hình học** — Xóa mặt lỗ đơn giản, tự vá kín và kiểm tra thể tích.
- [ ] **#62** 🔴 **Chia mặt (Split Face)** — Chiếu đường chia, chọn riêng được hai vùng trên cùng một khối.
- [ ] **#63** 🔴 **Chia khối bằng mặt cong** — Dùng mặt cong chia khối, tổng thể tích hai phần bằng ban đầu.
- [ ] **#64** 🟠 **Hợp, trừ, giao nhiều khối cùng lúc** — Cho phép chọn nhiều khối công cụ và kiểm tra kết quả từng phép.
- [ ] **#65** 🔵 **Giữ vật thể gốc sau phép Boolean** — Bật và tắt tùy chọn, đối chiếu số khối và lịch sử.
- [ ] **#66** 🔴 **Tạo chữ và đùn chữ 3D** — Dựng chữ có dấu tiếng Việt và giữ lỗ bên trong ký tự.
- [ ] **#67** 🔴 **Tạo lỗ theo thông số** — Chọn vị trí, đường kính, chiều sâu hoặc xuyên hết và sửa lại được.
- [ ] **#68** 🔴 **Tạo ren và đường xoắn tham số** — Đổi bước, chiều xoắn và chiều dài rồi kiểm tra số vòng.

<a id="g6"></a>

## G6 · Đo và bản vẽ kỹ thuật

Bắt đầu với chọn hai đối tượng và đơn vị. Đo lại trên bản vẽ sau chỉnh sửa mô hình. Kiểm tra tệp xuất bằng trình đọc độc lập.

### Đo lường và kiểm tra

- [ ] **#107** 🔵 **Đo khoảng cách giữa hai điểm** — Đo tam giác vuông có cạnh 3 và 4 mm, kết quả 5 mm.
- [ ] **#108** 🔵 **Đo khoảng cách giữa hai mặt** — Chọn hai mặt song song, đo đúng khoảng cách vuông góc.
- [ ] **#109** 🔵 **Đo khoảng cách nhỏ nhất giữa hai khối** — Đo khe hở chuẩn, trả 0 khi hai khối chạm.
- [ ] **#110** 🔴 **Đo khoảng cách tâm đến tâm** — Chọn hai lỗ tròn và kiểm tra khoảng cách giữa hai tâm.
- [ ] **#111** 🔵 **Đo góc giữa hai cạnh** — Chọn hai cạnh vuông góc và kiểm tra 90°.
- [ ] **#112** 🔵 **Đo góc giữa hai mặt** — Chọn mặt nghiêng và mặt chuẩn, đối chiếu góc thiết kế.
- [ ] **#113** 🔵 **Đo trực tiếp bán kính và đường kính** — Chọn đường tròn R5, hiển thị R5 và Ø10 mm.
- [ ] **#114** 🔴 **Ghim kích thước trong không gian 3D** — Xoay và thu phóng, nhãn vẫn bám đúng đối tượng.
- [ ] **#115** 🟠 **Kích thước XYZ theo lựa chọn** — Đổi đối tượng hoặc chọn nhóm, hộp bao và ba số đo cập nhật.
- [ ] **#116** 🔵 **Đổi đơn vị mm, cm, m, inch, feet** — Đổi 25,4 mm thành 1 inch và ngược lại, không đổi hình học.
- [ ] **#117** 🔴 **Đo nhiều đối tượng cùng lúc** — Chọn hai khối, xem từng số đo và tổng thể tích.
- [ ] **#118** 🟠 **Tô kín phần vật liệu của mặt cắt** — Mặt cắt qua ống chỉ tô vành vật liệu, không tô lòng rỗng.

### Bản vẽ 2D

- [ ] **#135** 🔴 **Ghi kích thước chiều dài** — Đặt kích thước giữa hai điểm và giữ đúng giá trị khi đổi tỷ lệ giấy.
- [ ] **#136** 🔴 **Ghi kích thước góc** — Chọn hai cạnh, đặt cung kích thước và xuất đúng góc.
- [ ] **#137** 🔴 **Ghi đường kính và bán kính** — Đặt nhãn Ø và R cho hình tròn và cung.
- [ ] **#138** 🔴 **Ghi dung sai kích thước** — Thể hiện đúng giới hạn trên, dưới và dấu ± khi xuất.
- [ ] **#139** 🔴 **Ký hiệu độ nhám bề mặt** — Đặt ký hiệu và trị số trên cạnh, kiểm tra trên PDF.
- [ ] **#140** 🔴 **Đường tâm và dấu tâm** — Đặt dấu tâm lỗ tròn và đường tâm trục theo hình chiếu.
- [ ] **#141** 🔴 **Hình cắt kỹ thuật có gạch vật liệu** — Đặt đường cắt, gạch đúng phần đặc và chừa lỗ trống.
- [ ] **#142** 🔴 **Hình trích phóng to chi tiết** — Khoanh vùng, chọn tỷ lệ riêng và nối đúng ký hiệu tham chiếu.
- [ ] **#143** 🔴 **Hình chiếu trục đo 3D** — Thêm hình trục đo vào trang và xuất được cùng các hình khác.
- [ ] **#144** 🔴 **Di chuyển tự do hình chiếu** — Kéo hình trên trang, giữ vị trí sau khi mở lại.
- [ ] **#145** 🔴 **Ghi chú và đường dẫn chú thích** — Gõ tiếng Việt có dấu, mũi tên giữ đúng điểm neo khi di chuyển.
- [ ] **#146** 🔵 **Tùy chỉnh khung tên bản vẽ** — Sửa tên dự án, người vẽ, vật liệu, phiên bản và kiểm tra bản xuất.
- [ ] **#147** 🔵 **Khổ giấy A2 và A1** — Chọn từng khổ và kiểm tra kích thước trang PDF theo mm.
- [ ] **#148** 🟠 **Tùy chỉnh tỷ lệ bản vẽ** — Đặt 1:2 hoặc 2:1, kiểm tra chiều dài trên giấy và số đo thực.
- [ ] **#149** 🔵 **Chuyển phép chiếu góc thứ nhất và thứ ba** — Chuyển quy ước, các hình bằng và cạnh đổi vị trí tương ứng.
- [ ] **#150** 🔴 **Quản lý nhiều trang bản vẽ** — Thêm, đổi thứ tự và xuất đủ trang theo đúng thứ tự.
- [ ] **#151** 🔴 **Tự cập nhật bản vẽ khi mô hình thay đổi** — Đổi kích thước khối, hình chiếu và số đo liên kết cập nhật.
- [ ] **#152** 🔴 **Xuất bản vẽ DWG** — Mở tệp bằng trình đọc độc lập, kiểm tra lớp và tỷ lệ.
- [ ] **#153** 🟠 **DXF giữ cung tròn và đường cong** — Kiểm tra thực thể CIRCLE, ARC hoặc SPLINE khi phù hợp thay cho chuỗi đoạn thẳng.

<a id="g7"></a>

## G7 · Vật liệu, kết xuất và định dạng

Đo chi phí bộ nhớ khi bật từng hiệu ứng. Tách hiển thị vật liệu khỏi dữ liệu hình học. Định dạng bổ sung nằm ở phần ngoài danh sách.

### Trình bày sản phẩm

- [ ] **#154** 🔵 **Thư viện vật liệu** — Chọn vật liệu từ danh mục và lưu lựa chọn với dự án.
- [ ] **#155** 🔵 **Nhôm, thép, đồng, inox** — Thử cả bốn mẫu, xác nhận bề mặt hiển thị khác nhau dưới cùng ánh sáng.
- [ ] **#156** 🔵 **Gỗ, nhựa, kính, cao su** — Áp từng mẫu, kiểm tra màu, vân và độ trong theo loại.
- [ ] **#157** 🔴 **Kéo thả vật liệu lên vật thể** — Thả trúng khối để gán, thả ra ngoài không đổi vật liệu.
- [ ] **#158** 🔴 **Gán vật liệu riêng cho từng mặt** — Gán hai vật liệu khác nhau trên cùng khối và mở lại.
- [ ] **#159** 🔵 **Đổi màu vật thể** — Chọn màu riêng, bỏ chọn và kiểm tra màu vẫn giữ.
- [ ] **#160** 🔴 **Điều chỉnh độ bóng và phản xạ** — Thay thông số, kiểm tra phản sáng dưới ánh sáng cố định.
- [ ] **#161** 🔴 **Điều chỉnh độ trong suốt** — Nhìn thấy vật phía sau và trả lại trạng thái đục được.
- [ ] **#162** 🔴 **Hướng và tỷ lệ vân vật liệu** — Xoay vân 90° và đổi tỷ lệ độc lập với kích thước khối.
- [ ] **#163** 🔴 **Ánh sáng môi trường HDRI** — Đổi và xoay môi trường, phản chiếu thay đổi tương ứng.
- [ ] **#164** 🔴 **Bóng đổ thời gian thực** — Xoay nguồn sáng, bóng cập nhật và tắt được trên máy yếu.
- [ ] **#165** 🔴 **Kết xuất chân thực** — Tạo ảnh mẫu có vật liệu, ánh sáng và bóng, đối chiếu ảnh chuẩn đã duyệt.
- [ ] **#166** 🔴 **Nền và môi trường sản phẩm** — Đổi nền và lưu thiết lập theo dự án.
- [ ] **#167** 🔴 **Chụp ảnh sản phẩm độ phân giải cao** — Xuất đúng kích thước điểm ảnh đã chọn, không lẫn thanh công cụ.
- [ ] **#168** 🔴 **Xem mô hình trong thực tế tăng cường (AR)** — Đặt mô hình đúng tỷ lệ trên máy hỗ trợ, báo rõ khi máy không hỗ trợ.

<a id="g8"></a>

## G8 · Đồng bộ, cộng tác và kiểm thử phát hành

Kiểm tra khôi phục ngoại tuyến và xung đột phiên bản trước khi đồng bộ. Dùng các đầu việc ngoài danh sách bên dưới, không cấp lại mã 1–183.

### Ngoài 183 mục

Giữ riêng các nhóm sau để tránh tăng mẫu số hoặc đếm trùng. Các việc đã có mã dùng lại đúng mã gốc.

| Nhóm | Việc cần lập kế hoạch riêng |
|---|---|
| Định dạng, G7 | Nhập DXF, DWG, ảnh nền có hiệu chuẩn, PDF, SVG. Đánh giá IGES, X_T, X_B, SLDPRT, SLDASM, OBJ, 3MF, GLB, glTF và USDZ theo từng chiều nhập/xuất, giấy phép và chi phí SDK. Xuất riêng từng khối và tùy chỉnh chất lượng STL. |
| Dung lượng, xuyên suốt | Đo trước khi nâng các giới hạn hiện tại gồm 512 KB mỗi tệp nhập, 32 MB xuất CAD, 256 bước, 128 khối và 300.000 tam giác hiển thị. Kiểm tra khi thiếu bộ nhớ và phục hồi sau lỗi. |
| Đồng bộ và cộng tác, G8 | Đồng bộ nhiều thiết bị, sao lưu Google Drive, phiên bản, liên kết chia sẻ, xem trên trình duyệt, bình luận, không gian nhóm và quyền truy cập. Kiểm tra thu hồi quyền và xung đột ngoại tuyến. |
| Hiệu năng, xuyên suốt | Đo thời gian mở, RAM của ứng dụng và WebView, dựng lại lịch sử, tải mô hình lớn, chất lượng hiển thị thích ứng, chuyển nền, khôi phục và thử liên tục nhiều giờ. |

## Kiểm tra trước khi đánh dấu hoàn thành

Chạy từ thư mục gốc bằng PowerShell. Nếu một lệnh thất bại, sửa và chạy lại trước khi commit.

```powershell
git status --short
node scripts/kiem-tra-lo-trinh.mjs
npm.cmd run build:viewport
npm.cmd run typecheck
npm.cmd test
```

Khi thay đổi ứng dụng, đóng gói bằng `npm.cmd run android:build` và kiểm tra chức năng trên Android. Ghi riêng kết quả máy ảo 4 GB, tablet thật 4 GB và Xiaomi Pad 6 RAM 8 GB. Không dùng số đo trên máy ảo để kết luận cho máy thật. Không sửa trực tiếp các tệp sinh tự động `src/viewportHtml.ts` và `src/kernel/workerSource.ts`.

<a id="ban-giao"></a>

## Nhật ký bàn giao

| Ngày | Mã việc | Kết quả và bằng chứng | Phần còn lại hoặc bước kế tiếp |
|---|---|---|---|
| 13/12/2026 | Khởi tạo | Đã phân 183 mục theo 8 giai đoạn, giữ mã gốc. Mốc ứng dụng `4ba92ca`. | Bắt đầu #124 và #125. Chưa có kết quả trên hai tablet thật. |
| 13/12/2026 | #124, #125 | Claude, nhánh `claude/luu-mo-tep-cad`. Thêm `src/cadFile.ts` (định dạng `my3d-cad` phiên bản 1) và nút Lưu tệp, Mở tệp, Khôi phục bản trước khi mở trong mục Dự án của CAD. `tests/cadFile.test.mjs` dựng mẫu hộp, lỗ tròn, bo cạnh và khối nhập BREP bằng nhân thật, lưu, mở lại, so khớp số khối, mã khối, hộp bao, thể tích, sửa một bước rồi hoàn tác. Từ chối tệp bị cắt, rỗng, phiên bản lạ, đơn vị lạ, số vô hạn, tham chiếu sai, trùng mã, quá 256 bước, quá 32 MB. Mở được tệp cơ bản cũ. 42/42 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet: mở tệp, khởi động lại, tệp hỏng không đổi bản đang mở. Mở tệp hiện thay bản CAD đang mở và giữ bản cũ để khôi phục; mở thành dự án riêng sẽ hoàn tất cùng #119. |
| 13/12/2026 | #119, #122 | Claude, nhánh `claude/thu-vien-du-an` (nối tiếp `claude/luu-mo-tep-cad`). Thêm `src/projectLibrary.ts`: chỉ mục `my3d.library.v1`, mỗi dự án lưu bước ở khóa riêng, tự chuyển bản CAD tự lưu cũ thành dự án đầu tiên và giữ khóa cũ, dựng lại chỉ mục hỏng từ các khóa còn trên máy. Màn hình `src/ProjectLibraryScreen.tsx`: mở, tạo, đổi tên, nhân bản, xóa (chặn xóa dự án đang mở), mở tệp .my3d thành dự án mới. `tests/projectLibrary.test.mjs`: tạo A và B, chỉnh riêng, khởi động lại mở đúng; bản sao có mã riêng, sửa và xóa bản sao không đổi gốc; chuyển dữ liệu cũ, chỉ mục hỏng. 45/45 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Mở tệp .my3d nay tạo dự án riêng, hoàn tất phần còn lại của #125 về mặt mã. Kế tiếp: #123, #134, #120, #121. |
| 13/12/2026 | #123, #134 | Claude, nhánh `claude/thung-rac-phien-ban` (nối tiếp `claude/thu-vien-du-an`). Thùng rác: bỏ dự án vào thùng rác chỉ đánh dấu, khôi phục đủ tên, bước và phiên bản; xóa vĩnh viễn và dọn sạch có xác nhận, xóa cả khóa phiên bản. Phiên bản: tự giữ trạng thái trước khi lưu khi bản gần nhất cũ hơn 10 phút, nút Lưu phiên bản ngay, khôi phục giữ trạng thái hiện tại thành phiên bản mới; tối đa 10 bản và 1,5 MB mỗi dự án, bỏ qua bản trùng. 47/47 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. #123 chưa kiểm tra ảnh thu nhỏ vì #120 chưa làm. Kế tiếp: #120, #121. |
| 13/12/2026 | #120, #121 | Claude, nhánh `claude/anh-thu-muc-du-an` (nối tiếp `claude/thung-rac-phien-ban`). Ảnh xem trước: vùng vẽ chụp JPEG 320 điểm ảnh sau mỗi lần dựng (đã thử trong Chromium: nhận đúng mã dự án, ảnh 9,6 KB có khối), lưu theo dự án, đi theo bản sao, xóa cùng dự án, từ chối dữ liệu không phải ảnh hoặc quá 96 KB. Thư mục: tạo, đổi tên, xóa (dự án bên trong chuyển ra ngoài), chuyển dự án giữa thư mục, lọc theo thư mục trong màn hình Dự án của tôi. 49/49 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. #123 cần thử lại phần ảnh sau khi khôi phục. Kế tiếp: #126–#133. |
| 13/12/2026 | #126, #127, #128, #129, #131 | Claude, nhánh `claude/quan-ly-vat-the` (nối tiếp `claude/anh-thu-muc-du-an`). Thêm `src/itemState.ts` và lưu theo dự án (`.items`), kèm trong tệp .my3d: đổi tên vật thể theo mã khối, khóa chặn sửa, dịch, xóa (vẫn cho sao chép), ẩn hiện được lưu, nhóm vật thể với ẩn hiện cả nhóm, tìm theo một phần tên có hoặc không dấu. `tests/itemState.test.mjs` 5 ca. 54/54 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Kế tiếp: #130 (cần phác thảo, trục, mặt phẳng ở G2/G5), #132, #133 (chọn trong vùng vẽ). |
| 13/12/2026 | #132, #133 | Claude, nhánh `claude/chon-vung-loc` (nối tiếp `claude/quan-ly-vat-the`). Thêm `src/pickFilter.ts`: bộ lọc chọn Tất cả, Khối, Mặt, Cạnh, Điểm (đánh dấu điểm bằng chấm cam), chọn vùng quét (trái sang phải chọn khối nằm trọn, phải sang trái chọn khối chạm vùng), chạm để thêm hoặc bỏ khối khi đang chọn nhiều; thanh thao tác ẩn, khóa, mở khóa, xóa nhiều khối. `tests/pickFilter.test.mjs` 3 ca. 57/57 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet; chưa chạy thử vùng quét với nhân dựng hình trong trình duyệt. Kế tiếp: G2 (#23, #1, #2, #20). |
| 13/12/2026 | #1, #2, #16, #20, #23 | Claude, nhánh `claude/phac-thao-net` (nối tiếp `claude/chon-vung-loc`). Thêm `src/sketchDoc.ts`: phác thảo nhiều nét lưu theo dự án (`.sketch`) và trong tệp .my3d; đoạn thẳng độc lập tự lưu khi đủ hai điểm, sửa chiều dài giữ điểm đầu; đường gấp khúc mở dùng làm đường dẫn quét; nét dựng phụ không thành biên dạng; chọn nét và kéo điểm để sửa, các đoạn nối cập nhật, hoàn tác nét. `SketchPad.tsx` vẽ các nét đã lưu và tay nắm kéo. `tests/sketchDoc.test.mjs` 5 ca. 62/62 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. #23 mới lưu nét và hình học; ràng buộc chưa gắn vào nét. Kế tiếp: #3, #4, #7–#10 (thêm loại nét), #36–#41 (ràng buộc). |
| 13/12/2026 | #3, #4, #7, #8, #9, #10 | Claude, nhánh `claude/net-cung-hinh` (nối tiếp `claude/phac-thao-net`). Thêm loại nét: cung ba điểm (báo lỗi thẳng hàng, xác định chiều theo điểm giữa), cung theo tâm với góc quét dương hoặc âm, chữ nhật từ tâm (giữ tâm, biên dạng chữ nhật chính xác), chữ nhật ba điểm (chiều cao vuông góc), đa giác đều đổi số cạnh, rãnh hai đầu tròn sửa bề rộng và chiều dài. Cung là nét mở dùng làm đường dẫn; rãnh và cung được lấy mẫu thành đa giác khi dựng khối, không phải đường cong giải tích. 67/67 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Kế tiếp: ràng buộc #36–#41. |
| 13/12/2026 | #25–#41 | Claude, nhánh `claude/rang-buoc-phac-thao` (nối tiếp `claude/net-cung-hinh`). Thêm `src/sketchConstraints.ts`: gắn ràng buộc vào nét đoạn thẳng, gấp khúc, đa giác, đường tròn và giải bằng bộ giải có sẵn ở `src/cad/sketch.ts` (không sửa tệp đó). Có nằm ngang, thẳng đứng, song song, vuông góc, tiếp tuyến (đoạn với đường tròn, hai đường tròn), đồng tâm, trùng điểm, bằng nhau, trung điểm, đối xứng, khoảng cách, góc, bán kính; khóa điểm; kéo điểm giữ ràng buộc; tự thêm ngang hoặc đứng khi đoạn lệch dưới 3° (tắt được); bậc tự do tính theo hạng Jacobian nên báo đúng đủ hay thiếu ràng buộc; ràng buộc mâu thuẫn bị từ chối, giữ hình cũ và nêu ràng buộc xung đột; đổi kích thước rồi giải lại. Ràng buộc và điểm khóa lưu trong phác thảo của dự án và tệp .my3d. `tests/sketchConstraints.test.mjs` 6 ca. 73/73 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Còn thiếu: tiếp tuyến với cung (cung chưa tham gia ràng buộc), chạm biểu tượng trên lưới để xóa (hiện xóa từ danh sách), nhập kích thước ngay trên nhãn của đường vẽ (hiện nhập ở bảng). |
| 13/12/2026 | #11, #12, #13, #14, #15 | Claude, nhánh `claude/sua-net-phac-thao` (nối tiếp `claude/rang-buoc-phac-thao`). Thêm `src/sketchEdit.ts`: cắt đoạn thừa giữa hai giao điểm gần chỗ chạm (đoạn, gấp khúc, đa giác và các dạng chữ nhật thành đường gấp khúc mở, đường tròn thành cung, cung thành các cung nhỏ; không giao thì xóa cả nét), kéo dài đầu đoạn tới nét gần nhất phía trước và báo khi không có, đường song song nối góc nhọn một hoặc hai phía (đường tròn và cung đổi bán kính), đối xứng qua trục X, Y hoặc một đoạn thẳng (chữ nhật thành đa giác khi trục nghiêng, cung theo tâm đảo chiều quét), sao chép theo dãy theo số bản và bước X, Y không nhân đôi nét gốc. Giao với cung, rãnh, elip của nét khác dùng đa giác lấy mẫu. `tests/sketchEdit.test.mjs` 5 ca. 78/78 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Chưa cắt hoặc tạo đường song song cho elip và rãnh; đối xứng và dãy hiện áp cho một nét đang chọn. |
| 13/12/2026 | #21, #22 | Claude, nhánh `claude/vung-kin-lo` (nối tiếp `claude/sua-net-phac-thao`). Thêm `src/sketchRegions.ts`: tìm vùng kín từ mọi nét bằng bộ tìm vùng có sẵn ở `src/cad/sketch.ts` (đoạn rời ghép thành vòng, nét cắt nhau chia vùng, nét dựng phụ không chia vùng, vòng trong vòng thành lỗ). Chạm để chọn nhiều vùng, viền xanh lá, đùn hoặc quay tất cả vùng đã chọn trong một bước. Bước đùn và quay có thêm `regions` (lưu trong tệp .my3d, được kiểm tra khi mở). Biên ngoài là đường tròn giữ đường tròn chính xác; lỗ là đa giác, lỗ tròn lấy mẫu 48 cạnh. Đã đùn hai vòng tròn đồng tâm bằng nhân dựng hình: ra ống rỗng, thể tích khớp trong 0,1%. `tests/sketchRegions.test.mjs` 3 ca. 81/81 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Lỗ tròn chưa phải đường cong giải tích; vùng chồng lấn được đùn thành các khối riêng. |
| 13/12/2026 | #5, #6, #24 | Claude, nhánh `claude/spline-but` (nối tiếp `claude/vung-kin-lo`). Thêm nét spline đi qua 2 đến 64 điểm (Catmull-Rom hướng tâm, kéo từng điểm, mở tệp dựng lại giống hệt) và đường cong điều khiển bậc ba (kéo hai tay nắm đổi độ cong, hai đầu giữ nguyên); cả hai là nét mở dùng làm đường dẫn quét. Thêm `src/sketchRecognize.ts`: vẽ tay một nét, nhận dạng gần thẳng thành đoạn thẳng, gần tròn và khép kín thành đường tròn, còn lại gợi ý spline qua điểm rút gọn; người dùng chọn Nhận gợi ý, Giữ nét tay hoặc Bỏ. `tests/sketchCurves.test.mjs` 3 ca. 84/84 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Spline và đường cong được lấy mẫu thành đường gấp khúc khi dựng khối, chưa phải NURBS giải tích. Nhận dạng dùng chung cho ngón tay và bút, chưa phân biệt bút cảm ứng; cần thử bút trên tablet (#24). |
| 13/12/2026 | #17, #18, #19, #82, #83, #84, #85 | Claude, nhánh `claude/mat-phang-phac-thao` (nối tiếp `claude/spline-but`). Thêm `src/sketchPlane.ts`: phác thảo lưu mặt phẳng cục bộ (gốc, pháp tuyến, trục X) trong phác thảo, bước đùn hoặc quay và tệp .my3d. Chọn mặt phẳng XY, XZ, YZ; chạm một mặt phẳng của khối rồi Phác thảo trên mặt này; dời mặt phẳng theo pháp tuyến (âm hoặc dương); mặt phẳng qua ba điểm (nhập hoặc lấy điểm đã chọn, từ chối thẳng hàng); mặt phẳng giữa hai mặt song song (ghi nhớ mặt thứ nhất); nghiêng quanh trục X hoặc Y của mặt gốc theo góc. Chiếu cạnh đã chọn lên mặt phẳng phác thảo thành nét mới. Đã đùn bằng nhân dựng hình trên mặt trên của hộp (khối mới nằm đúng trên mặt) và trên mặt nghiêng 30° (thể tích và khung bao khớp), quay trên mặt YZ. `tests/sketchPlane.test.mjs` 3 ca. 87/87 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Lưới phác thảo vẫn là màn 2D phẳng, chưa xoay camera về mặt phẳng; quét và nối tầng chưa dùng mặt phẳng tùy chỉnh; cạnh cong được chiếu thành đường gấp khúc. #86, #87 (tiếp tuyến, vuông góc đường cong) chưa làm. |
| 13/12/2026 | #69, #70, #72, #74, #76, #78, #79, #80, #81 | Claude, nhánh `claude/bien-doi-truc-tiep` (nối tiếp `claude/mat-phang-phac-thao`). Thêm `src/transformMath.ts` (ma trận theo đúng thứ tự của nhân, kéo theo trục, góc trên vòng xoay, chốt 45°) và `src/gizmo.ts`: ba mũi tên dịch và ba vòng xoay hiện tại tâm xoay của khối đang biến đổi, bỏ qua tay nắm nhìn thẳng cạnh. Bảng biến đổi xem trước trực tiếp trong vùng vẽ, Hủy trả nguyên trạng, Xác nhận thêm đúng một bước. Tâm xoay: tâm khối, gốc tọa độ hoặc chạm một đỉnh; di chuyển từ điểm đến điểm bằng hai lần chạm đỉnh; tỷ lệ riêng từng trục (bước mới `transformAxes`, nhân dùng biến đổi tổng quát nên mặt trả về dạng B-spline); biến đổi, đối xứng và dãy áp cho mọi khối đang chọn nhiều; dãy thẳng thêm hướng thứ hai; dãy tròn theo góc tùy chọn. Đã kiểm bằng nhân dựng hình: nhân đôi X sau khi lưu và mở tệp, đỉnh làm tâm đứng yên khi xoay 90°, hai khối dịch cùng giữ khoảng cách, lưới 2 × 3 đủ sáu vị trí, dãy 360° không trùng bản đầu, dãy 180° có bản đối xứng. `tests/transform.test.mjs`, `tests/gizmo.test.mjs` 4 ca. 91/91 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Tay nắm mới kiểm bằng phép chiếu tia trong Node, chưa xem trên màn hình thật. Chưa làm #71, #73, #75, #77. |
| 13/12/2026 | #42, #71, #73, #75, #77 | Claude, nhánh `claude/keo-mat-can-chinh` (nối tiếp `claude/bien-doi-truc-tiep`). Kéo mặt: chọn một mặt phẳng thì hiện mũi tên cam theo pháp tuyến tại tâm mặt, kéo để đổi khoảng (xem trước mặt dời màu cam), nhập số chính xác rồi Áp dụng kéo mặt (bước dịch mặt của nhân). Bảng biến đổi thêm: chọn cạnh thẳng làm trục và xoay theo góc (xem trước), căn hai mặt (mặt cần ghép úp vào mặt đích, Đảo hướng để cùng chiều), đối xứng qua bất kỳ mặt phẳng nào chạm vào. Bước `transformAxes` nhận thêm trục xoay; ma trận đồng dạng dùng phép biến đổi giữ mặt phẳng và mặt trụ giải tích, chỉ tỷ lệ riêng trục mới chuyển sang B-spline. Đã kiểm bằng nhân dựng hình: kéo mặt trên thêm 5 mm, xoay quanh cạnh giữ hai đầu cạnh và mặt phẳng, căn khối nhỏ úp sát mặt bên khối lớn, đối xứng qua mặt nghiêng 45°. `tests/alignPush.test.mjs` 3 ca. 94/94 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. #71 được đáp ứng qua mũi tên kéo mặt và ô nhập số; chưa có mũi tên đổi kích thước riêng cho khối cơ bản. Căn hai trục hình trụ (#73) chưa làm. |
| 13/12/2026 | #170, #171, #172, #173, #174, #176, #178, #179, #180, #183 | Claude, nhánh `claude/giao-dien-cam-ung` (nối tiếp `claude/keo-mat-can-chinh`). Thêm `src/gestures.ts` (chạm, chạm hai lần, nhấn giữ, phân biệt bút và ngón tay, bỏ qua lòng bàn tay khi bút đang tì và 0,4 giây sau khi nhấc bút, bỏ qua vùng tiếp xúc rộng), `src/shortcuts.ts`, `src/uiPrefs.ts`. Vùng vẽ bắt sự kiện trước bộ điều khiển xoay: bút chạm để chọn, kéo để quét vùng; ngón tay xoay và thu phóng; tùy chọn chỉ chọn bằng bút. Chạm hai lần chọn cả khối. Nhấn giữ mở trình đơn theo đối tượng (chọn, phóng vừa, phác thảo hoặc kéo mặt, biến đổi, ẩn, khóa, xóa; chỗ trống: phóng vừa tất cả, lưu góc nhìn, hiện mọi khối), Hủy không đổi hình. Thuận tay trái đưa thanh công cụ và bảng sang phải, lưu trên máy. Phím tắt Ctrl+Z, Ctrl+Y, Delete, Esc, F, A, H, bỏ qua khi đang gõ. Lưu và gọi lại góc nhìn (vị trí, điểm nhìn, độ phóng, phép chiếu), lưu cùng dự án và trong tệp. Phóng vừa riêng vật đang chọn. Ẩn toàn bộ giao diện, hiện lại bằng nút nổi, nút Quay lại hoặc phím H. Đã thử vùng vẽ trong trình duyệt bằng sự kiện con trỏ giả lập: chạm chọn khối, lòng bàn tay bị bỏ qua khi bút tì, phím tắt, lưu và gọi lại góc nhìn trực giao. `tests/gestures.test.mjs` 4 ca. 98/98 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Chưa thử bút thật (#169). Phím tắt chỉ nhận khi vùng vẽ đang có tiêu điểm bàn phím. |
| 13/12/2026 | #177, #181, #182 | Claude, nhánh `claude/khoi-dinh-huong-kich-thuoc` (nối tiếp `claude/giao-dien-cam-ung`). Khối định hướng: kéo trên khối để xoay liên tục quanh điểm nhìn (giữ khoảng cách, không lật qua đỉnh), chạm không kéo vẫn chuyển góc chuẩn. Nhãn kích thước (`src/dimLabels.ts`): chọn cạnh hiện chiều dài ở giữa cạnh, chọn cả khối hiện ba kích thước hộp bao; nhãn chiếu lại mỗi khung hình nên bám vật khi đổi góc nhìn hoặc xem trước biến đổi, và bị đẩy ra ngoài vùng tay nắm. Giao diện sáng và tối (`src/theme.ts`): bảng màu cho thanh công cụ, bảng, ô nhập, biểu tượng, nền và lưới vùng vẽ; lưu trên máy cùng tùy chọn bật tắt nhãn. Đã thử vùng vẽ trong trình duyệt: kéo khối định hướng xoay đúng khoảng cách 240 mm, chạm chuyển góc chuẩn, nền và lưới đổi màu khi chọn giao diện tối. Kiểm thử tương phản: chữ, biểu tượng và chữ trên nút ≥ 4,5:1 ở cả hai chủ đề. `tests/viewLabels.test.mjs` 3 ca. 101/101 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Bảng phác thảo, thư viện dự án và bàn phím số vẫn dùng nền sáng. #175 chờ thành phần thanh công cụ thích ứng Antigravity đang làm. |
| 13/12/2026 | #92, #93, #96, #97, #98, #99, #100, #101 | Claude, nhánh `claude/lich-su-tham-so` (nối tiếp `claude/khoi-dinh-huong-kich-thuoc`). Thêm `src/historyOps.ts`: suy ra phụ thuộc từ mã vật thể (khối mới luôn mang mã của bước tạo ra nó), tạm tắt bước kèm tự bỏ qua bước phụ thuộc, điểm dừng (bước mới chèn ngay sau điểm dừng, hoàn tác và làm lại tại điểm dừng), đổi thứ tự chỉ khi hai bước độc lập, sao chép bước với mã riêng, đổi tên, lọc bước theo vật đang chọn, sửa thông số số của mọi loại bước có thông số (khối cơ bản, đùn, quay, bo, vát, vỏ, dịch mặt, biến đổi, dãy) với kiểm tra số nguyên và giới hạn. Bảng Lịch sử viết lại: chạm bước để sửa thông số, đổi tên, tạm tắt, đặt điểm dừng, lên, xuống, sao chép, xóa (chặn khi bước sau còn dùng khối của nó). Bộ dựng chỉ chạy các bước đang bật. Cờ tạm tắt, điểm dừng và tên bước lưu trong tệp. Đã kiểm bằng nhân dựng hình: tạm tắt khối a thì bước dịch a tự bỏ qua, điểm dừng chỉ dựng bước đầu, đổi chiều rộng hộp 10 thành 25 mm thì bước dịch phía sau vẫn áp đúng một lần, cờ còn nguyên sau khi lưu và mở tệp. `tests/historyOps.test.mjs` 4 ca. 105/105 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Sửa phác thảo gốc (#94), biến và công thức (#103, #104), mất tham chiếu (#105) và tính lại từng phần (#106) làm ở nhóm sau. |
| 13/12/2026 | #94, #95, #103, #104 | Claude, nhánh `claude/bien-cong-thuc` (nối tiếp `claude/lich-su-tham-so`). Thêm `src/paramVars.ts`: biến dùng chung của dự án (lưu trong `items.variables`, cùng dự án và trong tệp), tính theo thứ tự phụ thuộc, từ chối vòng phụ thuộc và tên trùng hoặc tên dành riêng (pi, mm, cm, m, in, ft); ô thông số của bước nhận số hoặc công thức (dùng bộ tính biểu thức an toàn của `src/cad/units.ts`, có đổi đơn vị như `2 in`), công thức lưu trong `exprs` của bước còn giá trị số luôn được tính sẵn; đổi biến thì tính lại mọi công thức và dựng lại; chặn xóa biến đang dùng. Bước đùn và quay có thêm thông số biên dạng: đường kính tròn, rộng cao chữ nhật, trục elip, đường kính vùng tròn. Đã kiểm bằng nhân dựng hình: đường kính 10 thành 15 mm thì thể tích và bề rộng khối đùn đổi đúng; hộp theo biến bị khoét trụ rồi dịch, đổi biến 20 thành 30 thì thể tích, bề rộng và vị trí sau dịch đều đúng (bước phụ thuộc tự cập nhật vì lịch sử dựng lại từ đầu). `tests/paramVars.test.mjs` 4 ca. 109/109 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Sửa biên dạng sửa bản lưu trong bước, chưa mở lại được phác thảo gốc để vẽ thêm nét. Biên dạng đa giác và nhiều vùng không tròn chưa có thông số kích thước. |
| 13/12/2026 | #105 | Claude, nhánh `claude/mat-tham-chieu` (nối tiếp `claude/bien-cong-thuc`). Thêm `src/topoRef.ts`: bước bo, vát, khoét vỏ, dịch mặt và kéo mặt lưu dấu nhận dạng của cạnh (hướng hai đầu) hoặc mặt (pháp tuyến) lúc chọn. Khi dựng lại, chỉ số không còn tồn tại hoặc trỏ sang đối tượng khác hướng thì báo mất tham chiếu đúng bước, không áp lên đích khác; đổi kích thước giữ nguyên hướng nên vẫn khớp. Mọi lỗi dựng giờ mang mã bước và tên bước (bộ dựng, cầu nối và vùng vẽ chuyển tiếp `stepId`, `lost`). Mất tham chiếu thì giữ mô hình hiện tại, đề nghị Chọn lại: lịch sử dừng ngay trước bước lỗi, người dùng chạm cạnh hoặc mặt mới của đúng vật thể, bước được cập nhật và bỏ điểm dừng. Đã kiểm bằng nhân dựng hình: đổi chiều rộng hộp vẫn bo đúng cạnh đứng; xoay hộp 90° thì báo đúng bước "Bo cạnh đứng" mất tham chiếu; bán kính bo quá lớn báo đúng bước nhưng không coi là mất tham chiếu; dấu còn nguyên sau khi lưu và mở tệp. `tests/topoRef.test.mjs` 2 ca. 111/111 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Bước tạo trước nhánh này không có dấu nên chỉ được kiểm phạm vi chỉ số. Cạnh cong khép kín không có hướng nên chỉ kiểm phạm vi. |
| 13/12/2026 | #43, #44, #46, #53, #56, #57, #58, #64, #65 | Claude, nhánh `claude/dung-hinh-nang-cao` (nối tiếp `claude/mat-tham-chieu`). Đùn có bốn kiểu kết thúc: khoảng cách, hai phía khác nhau (`second`), xuyên hết (`through`, tính lại theo hộp bao vật thể đích mỗi lần dựng) và tới một mặt phẳng song song (`until`, có dấu nhận dạng mặt, tự cập nhật khi mặt đích dịch chuyển, báo lỗi rõ khi không song song). Bộ chọn nhiều cạnh hoặc mặt trên cùng khối: bo, vát nhiều cạnh và khoét vỏ nhiều mặt mở trong một bước (`more`), mỗi chỗ đều được kiểm mất tham chiếu. Vát hai khoảng (`value2`), khoét vỏ ra ngoài (`outward`). Hợp, trừ, giao với nhiều khối công cụ và tùy chọn giữ khối gốc. Đã kiểm bằng nhân dựng hình: 10 + 4 mm cho tổng 14 mm; lỗ xuyên vẫn xuyên khi hộp dày 20 lên 50 mm; đùn tới mặt cao 30 rồi dời mặt lên 50 thì khối đùn cao 50; bo hai cạnh mất đúng gấp đôi một cạnh; vát 2 và 3 mm mất đúng 60 mm³; khoét vỏ bỏ mặt trên dưới dày 2 mm còn đúng bốn thành; khoét ra ngoài cho ngoài 24 mm; hợp ba khối dài 50 mm, giữ khối gốc cho bốn khối; các tùy chọn còn nguyên sau khi lưu và mở tệp. `tests/advancedModeling.test.mjs` 4 ca. 115/115 kiểm thử đạt. | Giữ ô trống đến khi thử trên tablet. Đùn có góc nghiêng (#45) chưa làm vì nhân hiện chưa hỗ trợ; khoét ra ngoài bo tròn các cạnh ngoài theo cách bù khoảng cách của nhân. |
| 13/12/2026 | #86, #88, #89, #90, #91 | Codex tiếp nối 21 commit của Claude đến `ba62d98` và phần dựng phụ dở dang. Commit `cd3f837`. Đóng gói ngoại tuyến, TypeScript và 119/119 kiểm thử đạt. Máy ảo Android x86_64 RAM 4 GB mở dự án cũ, tạo trụ Ø40 × 20 mm, dựng trục và mặt tiếp tuyến, khởi động lại giữ trạng thái ẩn. Đùn tròn R5 dài 20 mm trên mặt đó đạt 1 570,796 mm³, ẩn mặt rồi hoàn tác và làm lại. Dựng trục thứ hai trên trụ nằm ngang. Thử hai đỉnh, giao hai mặt hộp, từ chối điểm trùng và pháp tuyến song song. Xem [bằng chứng](docs/kiem-thu-cad-03.md). | Đã tích theo ca thử tối thiểu. Chưa thử trên tablet thật 4 GB và Xiaomi Pad 6 8 GB. Hình phụ lưu vị trí lúc dựng, chưa tự bám theo khi sửa khối nguồn. |
| 13/12/2026 | #87, #124, #125, #134 | #87 đã có lệnh dựng vuông góc cạnh. #124 và #125 đã giữ mặt phác thảo chưa có nét và hình phụ trong tệp. Đã thử xuất nhập bằng mã, nhân bản và mở lại thư viện. | #87 còn xấp xỉ trên đường cong tự do. Cần thử chia sẻ và nhập tệp thật qua Android. Ưu tiên #134 để đồng bộ dữ liệu phụ khi phục hồi. |
| 13/12/2026 | #134, #119–#126, #129, #131–#133 | Codex sửa sao lưu ở `92526ad` và ảnh thu nhỏ ở `74af9b1`. Nghiệm thu 13 mục G1 trên máy ảo 4 GB và bằng kiểm thử tự động. [Báo cáo CAD 04](docs/kiem-thu-cad-04.md). | Còn #127, #128, #130. Chưa thử trên tablet thật. |
| 13/12/2026 | #93, #96–#98, #101 | Sửa hộp và trụ, tắt bước, di chuyển điểm dừng, đổi thứ tự và lọc lịch sử. [Bằng chứng](docs/kiem-thu-cad-04.md). 123/123 kiểm thử đạt. | Ưu tiên #92 vì hoàn tác sau sửa thông số đang gỡ bước cuối lịch sử. |
| 14/12/2026 | #92, #94, #95, #99, #100, #103, #104, #127, #128, #130 | Nghiệm thu 9 mục, hoàn tất G1 theo tiêu chí thử. Sửa hoàn tác và lỗi mất vùng vẽ khi mở tệp. [Báo cáo CAD 05b](docs/kiem-thu-cad-05.md). | #92 còn phải kiểm tra mọi loại bước có tham số. Chưa thử máy thật. |
| 14/12/2026 | #92, #102, #105, #106 | Nghiệm thu 3 mục. Kiểm tra 15 loại bước, hợp nhất BREP và tính lại theo đầu vào. Sửa chọn lại cạnh phụ, mặt đích đùn và hủy xem trước. [Báo cáo CAD 06](docs/kiem-thu-cad-06.md). | #105 còn trường hợp cùng hướng và đường cong. Chưa thử máy thật. |
| 15/12/2026 | #1–#10, #105 | Nghiệm thu 11 mục, tích hợp nhận dạng của Neon, thử tệp trên máy ảo 4 GB. [Báo cáo CAD 07](docs/kiem-thu-cad-07.md). | Tệp cũ thiếu dấu vị trí và đường cong lấy mẫu còn giới hạn. |
| 15/12/2026 | #11–#16 | Đạt sáu thao tác sửa nét trên máy ảo 4 GB, 154 bài kiểm thử đạt. [Báo cáo CAD 08](docs/kiem-thu-cad-08.md). | Cần thử trên máy thật. Elip và đường cong tự do còn dùng lấy mẫu. |
| 15/12/2026 | #45, #54, #55, #59, #61, #67 | Claude, nhánh `claude/lo-do-doc-chuoi-canh` (nối tiếp `codex/hinh-hoc-dung-phu`). Đùn có góc nghiêng (`taper`), bo bán kính thay đổi trên một cạnh (`value2`), chọn chuỗi cạnh tiếp tuyến tô cam trên mô hình, tạo độ dốc quanh mặt trung hòa (`draft`), xóa mặt và vá kín (`removeFace`), lỗ theo vị trí, đường kính, chiều sâu hoặc xuyên hết (`hole`). Các bước sửa lại được trong Lịch sử, lưu trong tệp và chọn lại được khi mất tham chiếu. Đã kiểm bằng nhân dựng hình: thể tích chóp cụt khớp công thức với góc ±5°; chuỗi tiếp tuyến đi hết vòng 8 cạnh và dừng tại góc vuông; mặt dốc đo đúng 5°; lỗ Ø6 vẫn xuyên khi hộp dày 20 lên 60 mm; xóa mặt lỗ trả lại đủ 8.000 mm³. `tests/faceFeatures.test.mjs` 6 ca, 160/160 kiểm thử đạt. Đã xem vùng vẽ trong trình duyệt. | Chưa thử trên Android nên giữ ô trống. Góc nghiêng chỉ dùng khi đùn một phía. Bo bán kính thay đổi nhận một cạnh mỗi bước. Mặt bo này là B-spline. |
| 15/12/2026 | #47, #48, #49, #52, #68 | Claude, nhánh `claude/quet-xoan-oc-ren` (nối tiếp `claude/lo-do-doc-chuoi-canh`). Quay xoắn ốc theo bước, số vòng, chiều trái hoặc phải (`helix`); quét qua cung tròn giải tích và đường cong trơn (`curve`); quét theo chuỗi cạnh vật thể, báo khi đứt hoặc rẽ nhánh (`edges`); nối mặt cắt trên mặt phẳng nghiêng (`plane` của từng tầng); ren 60° ngoài và trong trên mặt trụ (`thread`). Đã kiểm bằng nhân dựng hình: thể tích ống qua cung khớp công thức, rãnh ren lệch dưới 0,2%, ren không ăn vào vai trục. Đã xem cả bốn loại khối trong vùng vẽ trên trình duyệt; 166 bài kiểm thử đạt. | Bảng điều khiển mới chỉ kiểm tra kiểu, chưa thử trên Android nên chưa đánh dấu. Ren kết thúc đột ngột, chưa có đoạn thoát dao và không kéo qua cạnh vát đầu trục; tối đa 60 vòng, ren dài có thể chậm trên máy 4 GB. Đường dẫn vẽ trong phác thảo chỉ dùng mặt XZ mặc định. Còn #50, #51. |
| 15/12/2026 | #60, #62, #63, #66 | Claude, nhánh `claude/chia-mat-chu-3d` (nối tiếp `claude/quet-xoan-oc-ren`). Thay mặt phẳng tới mặt đích phẳng, nghiêng hoặc cong (`replaceFace`); chia mặt bằng nét phác thảo, kéo riêng được từng vùng (`splitFace`); chia khối bằng nét cong hoặc mặt cong của khối khác (`splitBy`); chữ 3D có dấu tiếng Việt, giữ lỗ trong ký tự, hợp hoặc khắc lên khối (`text`, phông Gentilis theo giấy phép OFL). Thể tích khớp công thức trong kiểm thử; 171 bài kiểm thử đạt. Đã xem chia khối, chia mặt và chữ nổi trong vùng vẽ trên trình duyệt. | Bảng điều khiển mới chỉ kiểm tra kiểu, chưa thử trên Android nên chưa đánh dấu. Thay mặt kéo thành bên theo pháp tuyến, chưa nối dài theo thành nghiêng. Chữ chỉ có một phông có chân, tối đa 60 ký tự; chữ nổi 10 ký tự mất khoảng 2 giây trên máy tính. |
| 15/12/2026 | #50, #51 | Claude, nhánh `claude/noi-theo-duong-dan` (nối tiếp `claude/chia-mat-chu-3d`). Nối mặt cắt dọc đường tâm cong (`centre`) và nối có một hoặc hai đường dẫn mép (`guides`), chuyển dần giữa các biên dạng khác nhau. Mép khối lệch đường dẫn dưới 0,03 mm, thể tích ống cong lệch dưới 0,1% trong kiểm thử; 174 bài kiểm thử đạt. Đã xem cả hai trong vùng vẽ trên trình duyệt. | Bảng điều khiển mới chỉ kiểm tra kiểu, chưa thử trên Android nên chưa đánh dấu. Mặt bên là mặt nội suy qua 25 mặt cắt, không phải mặt giải tích. Đường dẫn phải nằm trên mặt XZ và đường dẫn mép chỉ điều khiển phương X. |
| 15/12/2026 | #29, #37, #40, #71, #73 | Claude, nhánh `claude/bo-sung-thao-tac` (nối tiếp `claude/noi-theo-duong-dan`). Cung tham gia ràng buộc: tiếp tuyến với đoạn thẳng và cung khác, bán kính, đồng tâm, điểm trên đường tròn. Chạm biểu tượng trên lưới để xem, tô cam phần liên quan và xóa đúng ràng buộc. Chạm số đo của nét để nhập giá trị (`src/sketchLabels.ts`). Mũi tên xanh đổi kích thước năm khối cơ bản, chạm để nhập số (`src/primitiveHandles.ts`). Căn hai mặt trụ cho trùng trục, đảo hướng được (`alignAxes`). Đã xem mũi tên và nhãn lưới trên trình duyệt. | Chưa thử trên Android, nên chưa đánh dấu hoàn thành. Mũi tên kích thước ẩn khi khối đã bị dời, xoay hoặc kích thước theo công thức. Hai đường tròn rời chỉ tiếp xúc ngoài. |
| 15/12/2026 | #107, #108, #109, #110, #111, #112, #113, #114, #115, #116, #117, #118 | Claude, nhánh `claude/do-luong` (nối tiếp `claude/bo-sung-thao-tac`). Bảng Đo lường nhận hai lần chạm: khoảng cách nhỏ nhất, vuông góc, tâm đến tâm, góc, bán kính và đường kính (`src/measure.ts`). Ghim tối đa 32 số đo, lưu cùng dự án, tự tính lại khi sửa mô hình và báo khi mất đối tượng. Đo nhiều khối hoặc cả nhóm: từng khối, tổng thể tích, hộp bao chung. Đơn vị mm, cm, m, in, ft cho phần hiển thị. Mặt cắt tô phần vật liệu từ giao tuyến của nhân (`sectionCaps`). Đã xem nhãn ghim, hộp bao nhóm, mặt cắt ống trên trình duyệt. | Bảng điều khiển mới chỉ kiểm tra kiểu, chưa thử trên Android nên chưa đánh dấu. Ô nhập kích thước vẫn theo mm. Tổng thể tích cộng từng khối, không trừ phần chồng nhau. Khoảng cách nhỏ nhất chỉ có số, không có đoạn chỉ vị trí. |
| 15/12/2026 | #135, #136, #137, #138, #139, #140, #141, #142, #143, #144, #145, #146, #147, #148, #149, #150, #151, #153 | Claude, nhánh `claude/ban-ve-trang` (nối tiếp `claude/do-luong`). Bản vẽ nhiều trang lưu cùng dự án (`src/sheets.ts`), khổ A4 đến A1, tỷ lệ tự nhập, khung tên, góc chiếu thứ nhất và thứ ba, hình trục đo, hình cắt có gạch vật liệu, hình trích. Kích thước, góc, Ø, R, dung sai, độ nhám, ghi chú gắn với cạnh và đỉnh của mô hình nên tự cập nhật, báo khi mất liên kết. PDF nhiều trang, SVG; DXF R2000 giữ CIRCLE, ARC, ELLIPSE, SPLINE. Đã bấm thử màn hình bản vẽ và mở tệp PDF trên trình duyệt. | Chưa thử trên Android nên chưa đánh dấu. #152 (DWG) chưa làm: định dạng nhị phân độc quyền, cần chọn thư viện. Tệp DXF chưa mở bằng phần mềm CAD độc lập. Chữ trong PDF là đường bao, không chọn được; DXF chỉ có nét của một hình, không có số đo. |
