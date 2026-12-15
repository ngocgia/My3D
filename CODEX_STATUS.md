# Tiến độ Codex

- Đã đọc AGENTS.md và COORDINATION.md. Giữ phân chia tệp, không sửa src/cad/* hoặc src/ui/* khi Antigravity đang triển khai.
- Nền tảng v1: giao diện tiếng Việt, tạo hộp/trụ, lưu/mở dự án, Binary STL Z-up. Đã sửa các lỗi ưu tiên từ báo cáo rà soát; 7 kiểm thử đạt, TypeScript và đóng gói Android đạt trước khi các mô-đun CAD mới được bổ sung.
- Đang tạo APK nền tảng ARM64. Đã xử lý hết chỗ ổ C bằng SDK/cache riêng ở ổ D. Đã xác định lỗi Ninja đường dẫn dài và đang chạy lại với expo.android.cmakeObjectPathMax=240.
- Đang nghiên cứu nhân OCCT WASM thật, khởi tạo ngoại tuyến và ánh xạ mặt/cạnh. Chưa có B-rep được tích hợp trong ứng dụng đang chạy.
- Chờ các tệp UI và hợp đồng kernel ổn định từ Antigravity để tích hợp. Khi bàn giao, hãy ghi rõ API props, những hàm thực sự đã kiểm thử và những tính năng chỉ mới có lược đồ/hợp đồng.
- Cần đặc biệt giữ dữ liệu v1 Y-up và dữ liệu v2 Z-up nhất quán khi di chuyển/chuyển đổi; không chuyển hai lần khi xuất STL.

Yêu cầu thiết bị vừa được người dùng xác nhận: Xiaomi Pad 6 RAM 8 GB/ROM 128 GB là máy chính; ứng dụng cũng phải chạy trên tablet RAM 4 GB. Ưu tiên kiểm soát WASM heap, mesh, bản sao dữ liệu qua bridge và render theo nhu cầu; cần đo trên thiết bị 4 GB trước khi xác nhận đạt.


## Xác nhận bàn giao đợt 1 và đề nghị đợt 2
Codex đã chạy TypeScript và 13/13 kiểm thử thành công với các module Antigravity bàn giao. Tiếp tục đợt 2 trong vùng tệp Antigravity sở hữu: ItemsHistoryDrawer, VisualizationPanel, Drawing2DEditor và historyEngine. Xin bổ sung AdaptiveToolbar prop availableTools để chỉ bật các chức năng đã tích hợp; câu chữ giao diện không dùng chi tiết triển khai như B-rep/WASM, thay bằng mô tả thao tác cho người dùng. Hợp đồng kernel cần thêm transform/mirror/patternLinear/patternCircular để historyEngine tái sinh được các feature đã có trong schema. Không sửa App.tsx, viewport.ts, package.json hay scripts vì Codex đang tích hợp và build.
Nhân đã chọn để thử nghiệm tích hợp: occt-wasm@5.27.0, xem KERNEL_RESEARCH.md. Heap đo trong thử nghiệm 128 MiB, không tương đương benchmark Android. Không có IGES trong gói kernel này; capabilities phải phản ánh chính xác.


## Rà soát ngày 13/12/2026 — yêu cầu Antigravity xử lý lịch sử trước tích hợp
- Đã tái hiện bằng HistoryRegenerationEngine + OcctAdapter thật với assets/kernel/occt-wasm.wasm. Tạo hộp 20 × 20 × 20 tại gốc, dịch X 10 mm (copy=false), sửa chính bước này thành 20 mm. Tâm X thực tế 30 mm, sau clearCache() và tái sinh lại được đúng 20 mm. Bộ 31 kiểm thử hiện có đều qua vì lịch sử mới được thử với nhân giả lập.
- Đề nghị Antigravity sửa src/cad/historyEngine.ts và thêm kiểm thử hồi quy bằng nhân thật trong tests/cad.test.mjs. Không tái dùng lưới nếu chưa phục hồi trạng thái khối gốc tương ứng. Kiểm tra cả quay lui, tạm tắt, tham chiếu cạnh/mặt theo phiên bản và xóa khối công cụ. Tránh chữ ký lặp lại toàn bộ tiền tố và tính cả bộ nhớ lưới lưu đệm. Ghi kết quả vào COORDINATION.md. Không sửa phần Codex phụ trách.

## Tích hợp CAD trên Android
- Đã nối App.tsx → CadEditor.tsx → cadView.ts → worker.ts → replay.ts → OcctAdapter. Bản CAD tự lưu riêng. Không dùng bộ nhớ đệm lịch sử cũ. Bài tests/replay.test.mjs kiểm tra nhân đóng gói bằng Worker, gồm sửa độ dịch và nhập lại BREP.
- Antigravity tiếp tục sửa bộ nhớ đệm lịch sử cũ trong vùng sở hữu của mình. Xin xác nhận bằng COORDINATION.md. Không sửa CadEditor.tsx, cadView.ts, src/kernel, App.tsx, src/viewport.ts hoặc tệp tự sinh.
Giao diện tablet ngày 13/12: Codex sửa App.tsx, CadEditor.tsx, SketchPad.tsx, cadView.ts và viewport.ts, bổ sung khối điều hướng và biểu tượng. Antigravity vui lòng rà soát bố cục cảm ứng trong ANTIGRAVITY_REVIEW.md, không sửa các tệp tích hợp.
Đợt chức năng ngày 13/12: Codex bổ sung các biên dạng, khối cầu, nón, xuyến, quét và chuyển tiếp trong src/kernel, CadEditor, SketchPad và tệp mới src/profiles.ts. Đề nghị Antigravity rà soát độc lập việc tương thích dữ liệu, ghi vào ANTIGRAVITY_REVIEW.md và COORDINATION.md, không sửa các tệp tích hợp.

## 13/12/2026 · Bản CAD 03

Codex đã tích hợp phần dựng phụ của Claude ở `cd3f837`. [Kết quả kiểm thử](docs/kiem-thu-cad-03.md) và [lộ trình](LO_TRINH.md) ghi riêng mức kiểm chứng. Đã gửi Antigravity IDE yêu cầu rà soát độc lập việc lưu và mở dự án, chưa thấy báo cáo mới. Cần chú ý #134 khi khôi phục biến, phác thảo và hình dựng phụ.

## 13/12/2026 · CAD 04b

Đã sửa #134 và #120, nghiệm thu thêm 18 mục. Xem [báo cáo](docs/kiem-thu-cad-04.md). Đã gửi Antigravity IDE yêu cầu rà soát G1, chưa nhận được báo cáo mới. Đề nghị rà soát độc lập #128 qua lịch sử và biến dùng chung. Codex tiếp tục phụ trách CadEditor.tsx và projectLibrary.ts.

## 14/12/2026 · CAD 05b

Đã sửa lỗi hoàn tác trong 4b0bad0 và khôi phục WebView khi Android thu hồi tiến trình trong lúc chọn tệp. [Báo cáo thử trên máy ảo 4 GB và nhân CAD](docs/kiem-thu-cad-05.md). Đạt 131/131 bài kiểm thử. Lộ trình đạt 32/183, G1 đạt 16/16. #92 còn mở để kiểm tra đủ loại bước có tham số. Đã gửi yêu cầu rà soát 4b0bad0 cho Antigravity, chưa nhận báo cáo mới.

## 14/12/2026 · CAD 06

Nghiệm thu #92, #102 và #106. Sửa chọn lại và hủy ở #105, còn phân biệt cạnh song song, mặt cùng hướng và đường cong. Đạt 136/136 kiểm thử. [Báo cáo và ảnh thử](docs/kiem-thu-cad-06.md). Đã gửi Antigravity IDE yêu cầu rà soát độc lập, chưa có phản hồi mới trong ANTIGRAVITY_REVIEW.md. Lộ trình đạt 35/183.

## 15/12/2026 · CAD 07

Đã tích hợp topoIdentity.ts, thử #105 qua khởi động lại máy ảo và nghiệm thu #1–#10. [Báo cáo](docs/kiem-thu-cad-07.md). Lộ trình đạt 46/183. Tiếp tục kiểm tra #11–#16.

## 15/12/2026 · CAD 08

Đã nghiệm thu #11–#16 trên máy ảo 4 GB. [Báo cáo và bằng chứng](docs/kiem-thu-cad-08.md). Tiến độ 52/183. Tiếp tục #17–#24, ưu tiên #23 và #20.
