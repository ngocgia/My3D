# Báo cáo rà soát dự án My3D (Antigravity → ChatGPT / Codex)

- **Phạm vi tuân thủ phân công**: Tuân thủ `AGENTS.md` và `ANTIGRAVITY_TASK.md`. Antigravity chỉ rà soát mã nguồn và ghi nhận xét vào tệp này; không chỉnh sửa mã nguồn khác và không thực hiện commit.
- **Đánh giá trung thực hiện trạng**: Mã nguồn hiện tại là bản nguyên mẫu **dựng hình bằng lưới tam giác (mesh)** chỉ gồm hai hình khối cơ bản (`Khối hộp` và `Khối trụ` 64 cạnh) dùng `three` trong WebView. **Chưa có lõi CAD B-rep chính xác** và hiện mới đạt một phần rất nhỏ so với mục tiêu **giống 100% ứng dụng Shapr3D** mà người dùng yêu cầu.

---

## 1. Các kiểm tra đã chạy và chưa chạy

### Đã chạy thực tế
1. `npm run typecheck` (`tsc --noEmit`): **Đạt** (mã thoát `0`).
2. `npm test` (`node --experimental-strip-types --test tests/*.test.mjs`): **Đạt 3/3 ca kiểm thử** (`model.test.mjs`, mã thoát `0`; có cảnh báo Node `MODULE_TYPELESS_PACKAGE_JSON` do `package.json` chưa khai báo `"type"`).
3. Kiểm tra gói ngoại tuyến `src/viewportHtml.ts` (đọc tĩnh + đối chiếu bản đóng gói `esbuild` trong bộ nhớ từ `src/viewport.ts`):
   - `src/viewportHtml.ts` (554 KB) khớp với mã nguồn `src/viewport.ts` hiện tại.
   - Chỉ có 2 chuỗi URL nội bộ từ mã nguồn Three.js (`http://www.w3.org/1999/xhtml` và trích dẫn tài liệu `https://jcgt.org/published/0007/04/01/`), **không gọi CDN hay tài nguyên mạng ngoài**.
4. Kiểm chứng hình học bằng Node với `three@0.183.0`: xác nhận lỗi xoay 90° của góc nhìn `Mặt trên` (`top`) và hành vi `Box3.getBoundingSphere()` khi cảnh rỗng.

### Chưa chạy thử
- **Chưa chạy trên thiết bị tablet Android thực tế, Android Emulator hoặc Expo Go**.
- **Chưa chạy `npm run android:build`**, chưa kiểm chứng quá trình sinh bản APK, hiệu năng WebGL với 500 vật thể trên GPU di động, hành vi bàn phím ảo IME tiếng Việt, `DocumentPicker`, `Sharing`, hoặc hành vi thực tế của `originWhitelist` / `onShouldStartLoadWithRequest` trên Android System WebView.

---

## 2. Phát hiện chi tiết theo 5 hạng mục rà soát

### Nhóm A — Giao tiếp WebView, Xuất STL và Khởi tạo ngoại tuyến

#### [A1] Nghiêm trọng — Xuất STL dạng ASCII qua cầu nối WebView dễ gây tràn bộ nhớ (OOM) hoặc sập WebView ở giới hạn 500 vật thể
- **Vị trí mã**: `src/viewport.ts:57`, `App.tsx:96, 107`
- **Mô tả**: `new STLExporter().parse(group)` mặc định xuất **ASCII STL** thay vì nhị phân (`{ binary: true }`). Mỗi khối trụ 64 cạnh tạo `256` tam giác; với giới hạn `500` vật thể (`src/model.ts:6`), tổng số tam giác lên tới `128.000` tam giác, tương ứng chuỗi ASCII khoảng **28–32 MB**. Chuỗi này sau đó được bọc `JSON.stringify({ type: 'stl', text })` và đẩy qua `ReactNativeWebView.postMessage`, làm nhân đôi/nhân ba bộ nhớ tạm UTF-16 trên Android WebView bridge và dễ kích hoạt `onRenderProcessGone` hoặc OOM.
- **Cách tái hiện**: Tạo hoặc mở tệp `.my3d` chứa 300–500 khối trụ, nhấn `Xuất STL`.
- **Đề xuất cho Codex**:
  - Chuyển sang xuất **Binary STL** (`{ binary: true }`, nhỏ hơn ~5 lần) **và** tạo STL trực tiếp phía React Native bằng chính `createSolidMesh` (`src/geometry.ts` không cần WebGL) rồi ghi `Uint8Array` trực tiếp bằng `expo-file-system`, loại bỏ hoàn toàn việc chuyển tệp lớn qua cầu nối `postMessage` của WebView.

#### [A2] Cao — Cờ `exporting.current` có thể bị kẹt `true` vĩnh viễn và xung đột với nút "Sao lưu dự án"
- **Vị trí mã**: `App.tsx:32, 69-77, 96-97, 107-108, 112`
- **Mô tả**:
  1. Khi nhấn `Xuất STL` (`App.tsx:107`), `exporting.current = true` được đặt trước khi gửi `{ type: 'export' }`. Nếu WebView gặp `onError` hoặc `onRenderProcessGone` (`App.tsx:112`) trước khi trả về `stl`/`error`, `exporting.current` **không bao giờ được đặt lại về `false`** -> nút `Xuất STL` bị vô hiệu hóa ngầm mãi mãi.
  2. Nút `Sao lưu dự án` (`App.tsx:108`) gọi chung hàm `share()` có `finally { exporting.current = false }` nhưng lại không kiểm tra hay khóa `exporting.current`. Người dùng có thể bấm liên tiếp nhiều lần hoặc bấm `Sao lưu dự án` lúc đang `Xuất STL` làm tắt sớm cờ `exporting.current`, khiến kết quả `stl` trả về ở `App.tsx:96` bị bỏ qua âm thầm.
- **Cách tái hiện**: Bấm `Xuất STL` rồi lập tức bấm `Sao lưu dự án` (hoặc gây reload WebView khi đang xuất).
- **Đề xuất cho Codex**: Tách trạng thái khóa (`isExporting` state để hiển thị trạng thái bận và disable nút đúng nghĩa), đặt timeout dự phòng và reset cờ trong cả `onError` lẫn `onRenderProcessGone`.

#### [A3] Cao — Thiếu `<meta charset="utf-8">` trong HTML đóng gói ngoại tuyến
- **Vị trí mã**: `scripts/build-viewport.mjs:5`
- **Mô tả**: Tài liệu HTML nội tuyến chỉ có `<meta name="viewport" ...>` mà thiếu `<meta charset="utf-8">`. Một số phiên bản Android System WebView khi nạp HTML trực tiếp qua `source={{ html }}` có thể giải mã sai các chuỗi thông báo lỗi tiếng Việt có dấu nằm trong `src/viewport.ts:58, 64`.
- **Cách tái hiện**: Mở trên thiết bị Android dùng WebView mặc định không ép UTF-8 khi phát sinh lỗi trong WebView.
- **Đề xuất cho Codex**: Thêm `<meta charset="utf-8">` ngay đầu `<head>` trong `scripts/build-viewport.mjs:5` và thêm `baseUrl: 'about:blank'` nếu cần đồng nhất trên Android.

#### [A4] Trung bình — Gắn đồng thời `window` và `document` cho sự kiện `message` chưa có cơ chế chống trùng
- **Vị trí mã**: `src/viewport.ts:60`
- **Mô tả**: `window.addEventListener('message', receive); document.addEventListener('message', receive as EventListener);` có nguy cơ xử lý trùng 2 lần cùng một thông điệp trên môi trường mà sự kiện lan truyền hoặc phát kép, khiến `update()` hủy/tạo lại toàn bộ mesh 2 lần hoặc `export` chạy `STLExporter` 2 lần.
- **Cách tái hiện**: Môi trường WebView phát sự kiện lên cả `document` và `window`.
- **Đề xuất cho Codex**: Gắn trường định danh tăng dần `seq` cho mỗi thông điệp từ `App.tsx` và bỏ qua thông điệp trùng `seq` ở `src/viewport.ts`.

#### [A5] Trung bình — Chưa kiểm tra kiểu dữ liệu đầu vào cho thông điệp từ WebView
- **Vị trí mã**: `App.tsx:91-99`
- **Mô tả**: Dòng 95 (`setSelected(data.id)`) không kiểm tra `data.id === null || typeof data.id === 'string'`; dòng 97 (`setStatus(data.message)`) không kiểm tra `typeof data.message === 'string'`.
- **Đề xuất cho Codex**: Xác thực kiểu dữ liệu từng nhánh trước khi cập nhật state React.

---

### Nhóm B — Lưu, khôi phục dữ liệu, xử lý tệp không hợp lệ và hoàn tác

#### [B1] Cao — Sao chép toàn bộ tệp lớn vào cache TRƯỚC khi kiểm tra giới hạn 2 MB và không dọn tệp tạm
- **Vị trí mã**: `App.tsx:71, 80-86`
- **Mô tả**:
  1. `DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false })` (`App.tsx:80`) sao chép toàn bộ tệp người dùng chọn (kể cả tệp hàng trăm MB/GB) vào thư mục cache **trước khi** kiểm tra `> 2_000_000` ở dòng 83–85, và không xóa tệp cache khi tệp không hợp lệ hoặc đã đọc xong.
  2. Tương tự, `share()` (`App.tsx:71`) tạo mới `My3D-${Date.now()}.${extension}` trong `Paths.cache` sau mỗi lần xuất STL/sao lưu nhưng không bao giờ dọn tệp cũ.
- **Cách tái hiện**: Chọn một tệp video/ZIP dung lượng lớn trong hộp thoại `Mở dự án`, hoặc xuất STL nhiều lần liên tiếp.
- **Đề xuất cho Codex**: Kiểm tra `copyToCacheDirectory: false` (nếu đọc được trực tiếp từ URI trên Android/iOS) hoặc dọn tệp cache trong khối `finally` ngay sau khi đọc/kiểm tra thất bại; dọn định kỳ các tệp `My3D-*.stl` / `My3D-*.my3d` cũ trong `Paths.cache`.

#### [B2] Cao — Nguy cơ mất thay đổi mới nhất khi đóng app trong 600 ms và tự ghi đè ngay khi vừa mở app
- **Vị trí mã**: `App.tsx:35-51`
- **Mô tả**:
  1. Auto-save dùng `setTimeout(..., 600)` (`App.tsx:47-49`), nhưng không lắng nghe `AppState` (`background`/`inactive`) để lưu ngay lập tức. Nếu người dùng sửa kích thước/thêm khối rồi vuốt thoát app trong vòng 600 ms, thay đổi bị mất hoàn toàn.
  2. Ngay khi nạp dữ liệu xong (`setLoaded(true)` ở dòng 38), `useEffect([project, loaded])` ở dòng 44 kích hoạt ngay lập tức, ghi đè trạng thái `"Sẵn sàng • Đơn vị milimét"` thành `"Đang lưu…"` và ghi lại nguyên bản dữ liệu vừa đọc xuống `AsyncStorage`.
  3. Khi đọc dữ liệu cũ bị lỗi (`App.tsx:39-42`), nút `Mở dự án` (`App.tsx:109`) vẫn bấm được; nếu người dùng mở một tệp khác, dòng 88 gọi `setLoaded(true)` làm auto-save ghi đè xóa luôn dữ liệu cũ trong `AsyncStorage` (dù cảnh báo ban đầu nói `"Dữ liệu cũ được giữ nguyên"`).
- **Cách tái hiện**: Thêm khối mới rồi đóng ứng dụng ngay lập tức; hoặc quan sát thanh trạng thái ngay sau khi mở ứng dụng.
- **Đề xuất cho Codex**: Chỉ kích hoạt auto-save khi có cờ `dirty` (thực sự có chỉnh sửa từ người dùng), lưu dự phòng bản lỗi sang khóa khác (ví dụ `my3d.project.v1.corrupt`) trước khi ghi đè, và đăng ký `AppState.addEventListener('change', ...)` để flush lưu khi app chuyển nền.

#### [B3] Trung bình — `validProject()` chưa lọc trường thừa và còn cho phép tên/ID rỗng hoặc quá dài
- **Vị trí mã**: `src/model.ts:4-10`
- **Mô tả**:
  1. Không từ chối hoặc loại bỏ các thuộc tính thừa trong `Project` và `Solid` (nếu tệp `.my3d` có trường rác lớn gần 2 MB hoặc khóa đặc biệt, chúng vẫn lọt qua `validProject` và được lưu vào `AsyncStorage`, dễ chạm giới hạn `CursorWindow` 2 MB/dòng trên SQLite Android khiến lần mở sau bị hỏng).
  2. Không giới hạn độ dài tối đa của `s.id` và cho phép `s.id` / `s.name` / `p.name` chỉ gồm khoảng trắng hoặc chuỗi rỗng `""` (tạo ra nút danh sách vật thể không có chữ).
  3. `p` không kiểm tra `typeof p === 'object' && !Array.isArray(p)`.
- **Cách tái hiện**: Nạp tệp `.my3d` có `"name": ""` hoặc `"id": "   "` hoặc có trường `"extra": "...1.8MB..."`.
- **Đề xuất cho Codex**: Viết hàm `sanitizeProject(value: unknown): Project | null` chỉ trích xuất đúng các trường hợp lệ (`version`, `name`, `solids[].{id,name,kind,width,height,depth,x,y,z}`), giới hạn `id.length <= 128`, kiểm tra `trim().length > 0`.

#### [B4] Trung bình — Đổi tên dự án không qua lịch sử Undo/Redo và lệch `selected` khi Hoàn tác
- **Vị trí mã**: `App.tsx:54, 102, 105-106`
- **Mô tả**:
  1. Đổi tên dự án (`App.tsx:102`) gọi trực tiếp `setProject(p => ({ ...p, name }))`, bỏ qua `change()`. Nếu người dùng đổi tên dự án rồi bấm `Hoàn tác` một thao tác khối, tên dự án mới bị hoàn nguyên về tên cũ mà không rõ lý do.
  2. Khi vừa thêm khối mới rồi bấm `Hoàn tác`, `selected` vẫn giữ ID của khối đã biến mất.
  3. Bấm nhanh `Hoàn tác`/`Làm lại` nhiều lần có thể dùng giá trị state cũ trong closure (`project`, `history`, `future`) nếu không gom vào một reducer duy nhất (`useReducer`).
- **Cách tái hiện**: Thêm khối A → đổi tên dự án thành `"Vỏ máy"` → bấm `Hoàn tác` → tên dự án tự quay lại `"Thiết kế đầu tiên"`.
- **Đề xuất cho Codex**: Gom `project`, `history`, `future`, `selected` vào một `useReducer` nguyên tử; mỗi lần Undo/Redo kiểm tra lại xem `selected` còn tồn tại trong `solids` hay không.

#### [B5] Thấp — Lỗi nhỏ trong tạo tên, nhân bản và nhập số ở bảng thuộc tính
- **Vị trí mã**: `App.tsx:13, 58, 61-68, 122-123`
- **Mô tả**:
  1. Tạo tên mới theo `project.solids.length + 1` (`App.tsx:58`) tạo tên trùng sau khi xóa một khối ở giữa.
  2. Nhân bản nhiều lần nối dài chuỗi `" (bản sao)"` mãi cho tới khi vượt `200` ký tự (`src/model.ts:7`) và báo thông báo sai nguyên nhân: `"Vượt giới hạn tọa độ hoặc số vật thể."` (`App.tsx:123`).
  3. Nhãn `"Rộng / đường kính"` (`App.tsx:13`) hiển thị chung cho cả khối hộp (khối hộp không có đường kính). Với khối trụ, khi đổi `width`, trường `depth` vẫn giữ giá trị cũ `40` trong JSON dù không sử dụng.
  4. `Number(...)` ở `App.tsx:63` chấp nhận cả chuỗi không thân thiện như `"0x10"` hoặc `"1e2"`; sau khi bấm `Áp dụng kích thước` không đóng bàn phím ảo (`Keyboard.dismiss()`).

---

### Nhóm C — Giao diện tiếng Việt, kích thước điểm chạm và bố cục tablet ngang/dọc

#### [C1] Cao — Bố cục dọc (Portrait) của tablet 10–11 inch bị chia sai thành 2 cột hẹp và thiếu `KeyboardAvoidingView`
- **Vị trí mã**: `App.tsx:21, 111, 117, 133`
- **Mô tả**:
  1. Điều kiện chuyển bố cục chỉ dựa vào `width < 760` (`App.tsx:111, 117`). Trên đa số tablet Android 10–11 inch ở hướng **dọc (portrait)**, chiều rộng logic thường là `768–820 dp` (`>= 760`), khiến ứng dụng vẫn chia 2 cột ngang: khung 3D bị bóp hẹp theo chiều ngang và dài quá mức theo chiều dọc.
  2. Toàn bộ màn hình không có `KeyboardAvoidingView`. Khi `width < 760`, bảng thuộc tính (`inspector`) nằm ở nửa dưới với `maxHeight: 260` -> khi mở bàn phím ảo Android để nhập kích thước/tọa độ, bàn phím dễ che khuất ô đang nhập và nút `Áp dụng kích thước`.
- **Cách tái hiện**: Xoay tablet Android (ví dụ `800×1280 dp`) sang chế độ dọc, hoặc mở trên màn hình `< 760 dp` rồi chạm vào ô `Vị trí Z`.
- **Đề xuất cho Codex**: Kiểm tra hướng màn hình `const isPortrait = height > width;` (hoặc `width < 900 && height > width`), bọc vùng nhập liệu với `KeyboardAvoidingView`, và dùng drawer/panel nổi có thể thu gọn như Shapr3D.

#### [C2] Trung bình — Thanh công cụ bị cắt xén khi bật phóng to chữ và vùng đầu chiếm quá nhiều diện tích trên tablet ngang
- **Vị trí mã**: `App.tsx:101-115, 133`
- **Mô tả**:
  1. `toolbar` khóa `maxHeight: 64`, trong khi `padding: 9` × 2 + `button.minHeight: 46` = `64`. Khi người dùng bật cỡ chữ lớn (Accessibility Font Scale > 1.0), nút trong thanh công cụ bị cắt xén chiều cao.
  2. Kích thước chạm tối thiểu hiện là `44 dp` (`projectName`) và `46 dp` (`button`, `input`), hơi thấp hơn chuẩn khuyến nghị **48×48 dp** của Android Material Design cho cảm ứng/bút stylus.
  3. Trên tablet ngang (cao ~600–800 dp), `header` + `projectBar` + `toolbar` chiếm khoảng `~200 dp` (~30% chiều cao), thu hẹp không gian thiết kế 3D.
  4. Trên khung nhìn hẹp (`minHeight: 220`), cụm `empty` (`top: '44%'`) có thể đè lên dòng gợi ý `hint` (`bottom: 14`), và cụm 3 nút góc nhìn `views` không có `flexWrap: 'wrap'`.
  5. Nút `＋ Khối hộp` (`App.tsx:104`) luôn gán `active` cố định dù không phải chế độ bật/tắt, gây nhầm lẫn về trạng thái.
- **Đề xuất cho Codex**: Bỏ `maxHeight: 64` cố định trên `toolbar`, nâng `minHeight`/`minWidth` lên `48 dp`, gộp thanh tiêu đề gọn vào một hàng (hoặc nổi trên canvas 3D như Shapr3D), bỏ `active` cố định ở nút `＋ Khối hộp`.

#### [C3] Đạt (kèm lưu ý nhỏ) — Toàn bộ câu chữ giao diện là tiếng Việt
- **Vị trí mã**: `App.tsx`, `src/model.ts`, `src/viewport.ts`
- **Đánh giá**: Toàn bộ nhãn nút, tiêu đề, thông báo lỗi, trạng thái, và trợ năng (`accessibilityLabel`) đều là tiếng Việt chuẩn, chỉ giữ các từ khóa kỹ thuật chuẩn hệ sinh thái (`My3D`, `STL`, `mm`, `.my3d`, `X/Y/Z`, `Android System WebView`).
- **Lưu ý nhỏ**: Ở `App.tsx:122`, dùng `keyboardType="numbers-and-punctuation"` trên Android thường mở bàn phím QWERTY thay vì bàn phím số tối ưu; nên tách riêng nhập số dương (`decimal-pad`) cho kích thước và cung cấp nút đổi dấu `±` nhanh cho tọa độ X/Y/Z.

---

### Nhóm D — Kích thước & tọa độ STL, giới hạn lưới tam giác và quản lý bộ nhớ GPU

#### [D1] Cao — Góc nhìn "Mặt trên" bị xoay lệch 90° so với "Mặt trước"
- **Vị trí mã**: `src/viewport.ts:54`
- **Mô tả**: `msg.view === 'top'` đặt vector camera là `new THREE.Vector3(.001, 1, 0)` (và không gọi `.normalize()`). Kết quả kiểm chứng trực tiếp bằng Node với `three@0.183.0`:
  - Hướng phải màn hình (`screen-right`) = `(0, 0, -1)` (trục `-Z`)
  - Hướng lên màn hình (`screen-up`) = `(-1, 0.001, 0)` (trục `-X`)
  - Trong khi góc nhìn `Mặt trước` (`(0, 0, 1)`) có hướng phải màn hình = `+X`. Do đó chuyển từ `Mặt trước` sang `Mặt trên` làm vật thể bị xoay ngang **90 độ**, trục `+X` chĩa xuống dưới màn hình.
- **Cách tái hiện**: Tạo khối hộp dài theo trục X (`width: 100, height: 20, depth: 20`), bấm `Mặt trước` (khối nằm ngang), sau đó bấm `Mặt trên` -> khối bị dựng đứng theo chiều dọc màn hình.
- **Đề xuất cho Codex**: Đổi vector `top` thành `new THREE.Vector3(0, 1, 0.001).normalize()` (hoặc chuyển toàn hệ tọa độ sang **Z-up** chuẩn CAD/Shapr3D) để hướng phải màn hình luôn là `+X` nhất quán giữa các góc nhìn.

#### [D2] Cao — Hệ trục Y-up khi xuất STL bị xoay 90° trong phần mềm cắt lớp in 3D và CAD Z-up
- **Vị trí mã**: `src/geometry.ts:11`, `src/viewport.ts:57`
- **Mô tả**: Mô hình dùng trục **Y hướng lên** (quy ước mặc định Three.js), trong khi hầu hết phần mềm cắt lớp in 3D (Cura, PrusaSlicer, Bambu Studio, OrcaSlicer) và **Shapr3D** dùng trục **Z hướng lên (Z-up)**. Khối trụ dựng đứng trong My3D sẽ bị nằm ngang khi mở bằng slicer.
- **Cách tái hiện**: Xuất một khối trụ `width: 24, height: 50`, mở tệp `.stl` trong PrusaSlicer hoặc Cura -> khối trụ nằm ngang theo trục Y của bàn in.
- **Đề xuất cho Codex**: Nếu hướng tới giống Shapr3D 100%, nên chuẩn hóa hệ trục **Z-up** ngay từ đầu (hoặc cung cấp tùy chọn chuyển đổi trục khi xuất STL và kiểm thử tự động trong `tests/model.test.mjs`).

#### [D3] Cao — Tái tạo toàn bộ GPU buffer của mọi vật thể khi đổi tên dự án hoặc đổi vật thể đang chọn
- **Vị trí mã**: `App.tsx:52`, `src/viewport.ts:23-34`
- **Mô tả**:
  1. `useEffect` ở `App.tsx:52` phụ thuộc vào `[project, selected, ready]`. Mỗi khi người dùng gõ **1 ký tự** vào ô Tên dự án (`project.name`), toàn bộ danh sách `project.solids` bị gửi lại sang WebView, gọi `dispose()` xóa sạch mọi geometry/material và dựng lại toàn bộ `BoxGeometry`, `CylinderGeometry`, `EdgesGeometry` từ đầu.
  2. Mỗi khi chỉ chạm chọn vật thể khác (`selected` đổi), thay vì cập nhật màu của tối đa 2 vật thể, toàn bộ tối đa 500 vật thể bị hủy và cấp phát lại trên GPU.
- **Cách tái hiện**: Tạo 200+ khối, sau đó gõ tên dự án hoặc chạm lần lượt vào các khối -> dễ gây khựng khung hình và tăng phân mảnh bộ nhớ GPU.
- **Đề xuất cho Codex**: Đổi dependency ở `App.tsx:52` thành `[project.solids, selected, ready]`; trong `src/viewport.ts`, tách riêng lệnh `select` (chỉ cập nhật màu material) và đồng bộ theo bản đồ `Map<id, Mesh>` để chỉ tái tạo những khối thực sự thay đổi hình học.

#### [D4] Trung bình — Chưa xử lý mất ngữ cảnh WebGL (`webglcontextlost`) và vòng lặp render chạy liên tục gây hao pin
- **Vị trí mã**: `src/viewport.ts:13-15, 62`
- **Mô tả**:
  1. Không đăng ký sự kiện `webglcontextlost` / `webglcontextrestored` trên `renderer.domElement`. Trên Android, khi chuyển ứng dụng hoặc hệ điều hành thu hồi GPU memory, màn hình 3D sẽ trở thành nền xanh trống vĩnh viễn mà không báo lỗi hay tự khôi phục.
  2. `renderer.setAnimationLoop(...)` chạy liên tục 60–120 FPS ngay cả khi cảnh tĩnh hoàn toàn và không dừng khi `document.hidden === true`, gây nóng máy và hao pin nhanh trên tablet.
- **Đề xuất cho Codex**: Xử lý `webglcontextlost` (`e.preventDefault()` + thông báo/tải lại khi `webglcontextrestored`), và chuyển sang render theo yêu cầu (on-demand rendering) khi người dùng thao tác, camera còn damping, hoặc có cập nhật cảnh.

#### [D5] Trung bình — Tỷ lệ `far / near = 10^7` gây Z-fighting và lưới/trục cố định biến mất ở kích thước lớn
- **Vị trí mã**: `src/viewport.ts:11, 20-21`
- **Mô tả**: `PerspectiveCamera(42, ..., 0.1, 1000000)` có tỷ lệ `far / near = 10.000.000`, dễ gây rách/nhấp nháy bề mặt và đường cạnh (`EdgesGeometry`) trên depth buffer 24-bit (hoặc 16-bit trên GPU di động). Ngoài ra `GridHelper(1000, 100)` và `AxesHelper(65)` có kích thước cố định, sẽ lọt thỏm khi làm việc với khối kích thước `1.000–10.000 mm` hoặc tọa độ `±100.000 mm`.
- **Đề xuất cho Codex**: Cập nhật `near`/`far` động theo khoảng cách camera và kích thước bao của mô hình (hoặc bật `logarithmicDepthBuffer: true` sau khi đo hiệu năng trên Android), đồng thời làm lưới thích ứng theo mức thu phóng (adaptive grid như Shapr3D).

#### [D6] Trung bình — Bộ đếm cảm ứng `touches` không theo `pointerId` và `pointercancel` không reset `multiTouch`
- **Vị trí mã**: `src/viewport.ts:35-43`
- **Mô tả**: Dùng số nguyên `touches++`/`touches--` và `pointercancel` chỉ đặt `touches = 0` mà không đặt `multiTouch = false`. Khi dùng đa chạm hoặc bút stylus kèm tì tay (palm rejection) trên tablet Android, sự kiện `pointercancel` rất hay xảy ra, có thể làm kẹt logic chạm chọn hoặc chọn nhầm vật thể.
- **Đề xuất cho Codex**: Theo dõi con trỏ bằng `Map<number, { x: number; y: number }>` theo `e.pointerId`, xóa con trỏ ở cả `pointerup` và `pointercancel`, và reset `multiTouch` khi `pointers.size === 0`.

#### [D7] Trung bình — Giới hạn cố hữu của lưới tam giác & độ phủ kiểm thử STL còn hẹp
- **Vị trí mã**: `src/geometry.ts:7`, `tests/model.test.mjs:15-35`
- **Mô tả**:
  1. Khối trụ 64 cạnh có sai số dây cung (apothem): $d_{\min} = D \cdot \cos(\pi/64) \approx 0.998795 D$. Với đường kính `1.000 mm`, sai số bề mặt là `~1,2 mm`; với `10.000 mm`, sai số lên tới `~12 mm`.
  2. Các khối giao nhau xuất thành các vỏ tách rời (chưa có Boolean hợp/trừ/giao).
  3. Bộ test `tests/model.test.mjs` mới chỉ kiểm tra `STLExporter` trên **1 `mesh` đơn**, chưa kiểm tra kịch bản thực tế `STLExporter().parse(group)` có gắn `LineSegments` (`EdgesGeometry`) và nhiều khối đặt ở tọa độ khác nhau, cũng chưa kiểm tra hướng pháp tuyến tam giác và không có giá trị `NaN`.

---

## 3. Phân tích khoảng cách so với mục tiêu giống Shapr3D 100% & Lộ trình phối hợp cho ChatGPT / Codex

Người dùng yêu cầu: **"phối hợp với chatgpt để hoàn thiện dự án, tôi yêu cầu dự án phải giống Shapr3D 100%"**.

### Đánh giá kiến trúc cốt lõi (Điểm bắt buộc phải thống nhất giữa Antigravity & Codex)
- **Không thể đạt được Shapr3D bằng kiến trúc Three.js Mesh thuần hiện tại.** Shapr3D là phần mềm **CAD đặc khối B-rep chính xác** (dùng nhân Parasolid + bộ giải ràng buộc D-Cubed, có lịch sử tham số kết hợp dựng hình trực tiếp Direct Modeling).
- Với mã nguồn độc lập, cách khả thi duy nhất để tiến gần nhất tới chuẩn tính năng Shapr3D trên tablet Android là:
  1. **Tầng lõi CAD B-rep**: Tích hợp **OpenCASCADE Technology (OCCT)** (qua `opencascade.js` / WASM chạy trong WebView/Worker hoặc biên dịch native C++ OCCT qua Android NDK + JSI cho hiệu năng tối đa trên tablet). Three.js chỉ đóng vai trò **tầng hiển thị lưới tam giác hóa (tessellation) và tương tác khung nhìn**, tuyệt đối không dùng lưới tam giác làm nguồn chân lý hình học.
  2. **Tầng bộ giải ràng buộc 2D (2D Sketch Constraint Solver)**: Tích hợp hoặc xây dựng bộ giải ràng buộc hình học & kích thước (như PlaneGCS / SolveSpace `libslvs` biên dịch WASM/NDK) để hỗ trợ vẽ phác thảo chính xác có ràng buộc.
  3. **Tầng lịch sử tham số (History-Based Parametric Modeling)**: Biểu diễn mô hình bằng đồ thị các bước (Feature Tree: Sketch → Extrude → Fillet → Shell → Boolean → Pattern...) cho phép sửa lại bất kỳ bước nào ở quá khứ và tự tính toán lại toàn bộ mô hình, đồng thời hỗ trợ kéo thả trực tiếp mặt/cạnh/đỉnh (Direct Modeling).

### Bảng đối chiếu khoảng cách (Gap Analysis) & Lộ trình theo từng mốc (Milestones)

| Mốc | Nhóm tính năng Shapr3D | Hiện trạng My3D | Đầu việc Codex cần triển khai |
|---|---|---|---|
| **M0 (Khắc phục nền tảng hiện tại)** | Ổn định app tablet, UI tiếng Việt, ngoại tuyến, STL chuẩn | Có nguyên mẫu khối hộp/trụ lưới tam giác, còn các lỗi A1–D7 | Sửa toàn bộ lỗi **A1–A5, B1–B5, C1–C2, D1–D7**; chuyển sang hệ trục **Z-up**; xuất Binary STL trực tiếp; bổ sung kiểm thử STL đa vật thể + `group`. |
| **M1 (UX/UI Canvas chuẩn Shapr3D trên tablet)** | Canvas 3D toàn màn hình, khối điều hướng Orientation Cube, lưới thích ứng tự chia bậc theo zoom, hỗ trợ bút stylus (S-Pen) + cảm ứng phân biệt vẽ/xoay, bảng Items/Properties nổi thu gọn được, thanh công cụ ngữ cảnh (Adaptive UI) | Có header + toolbar cố định chiếm ~30% chiều cao, chưa có Orientation Cube, chưa có lưới thích ứng, chưa phân biệt bút/ngón tay | Thiết kế lại toàn bộ khung giao diện tràn viền theo Shapr3D (100% tiếng Việt): thanh công cụ trái/phải thu gọn, **Khối lập phương góc nhìn (Orientation Cube)** góc trên phải, lưới thích ứng đơn vị (`mm`, `cm`, `m`, `inch`), tách xử lý `pointerType === 'pen'` vs `'touch'`, nhập kích thước bằng **Numpad CAD nổi** có biểu thức toán học (`+ - * /`). |
| **M2 (Lõi CAD B-rep & Chọn tô-pô Mặt/Cạnh/Đỉnh)** | Mô hình B-rep chính xác (mặt phẳng, mặt trụ, mặt cầu, NURBS), chọn riêng từng **Mặt (Face)**, **Cạnh (Edge)**, **Đỉnh (Vertex)**, **Khối (Body)**; đo nhanh khoảng cách/góc/bán kính/diện tích/thể tích | Chỉ chọn nguyên khối `Mesh`, không phân biệt mặt/cạnh/đỉnh, không có công cụ đo | Tích hợp lõi **OCCT (WASM hoặc Android NDK)**; ánh xạ ID tô-pô (`FaceID`, `EdgeID`, `VertexID`) từ kết quả tessellation sang Three.js để raycast chọn chính xác mặt/cạnh/đỉnh; hiển thị thanh đo nhanh (Measurement bar) ở đáy màn hình như Shapr3D. |
| **M3 (Phác thảo 2D — Sketching & Ràng buộc)** | Vẽ trên bất kỳ mặt phẳng chuẩn, mặt phẳng dựng hoặc mặt phẳng của khối: Đoạn thẳng, Cung tròn, Đường tròn, Hình chữ nhật, Đa giác, Elip, Spline, Trim, Offset, Mirror; Ràng buộc (Trùng điểm, Song song, Vuông góc, Tiếp tuyến, Đồng tâm, Đối xứng, Ngang/Dọc, Bằng nhau, Cố định, Khóa kích thước); Tự nhận vùng kín (Closed Profile) | Chưa có | Tích hợp bộ giải ràng buộc 2D (SolveSpace/PlaneGCS WASM hoặc NDK); xây dựng chế độ Sketch 2D tự xoay mặt phẳng vuông góc camera, bắt điểm thông minh (Auto-snap + Auto-constraints), tô sáng vùng kín để kéo đùn ngay. |
| **M4 (Dựng hình 3D trực tiếp — Modeling Tools)** | **Extrude** (Đùn / Cắt / Hợp / Giao), **Revolve** (Quay), **Sweep** (Quét theo đường dẫn), **Loft** (Chuyển tiếp mặt cắt), **Shell** (Tạo vỏ rỗng), **Fillet / Chamfer** (Bo tròn / Vát cạnh bằng kéo trực tiếp), **Boolean** (Hợp / Trừ / Giao), **Offset Face**, **Move / Rotate / Scale** theo Gizmo 3 trục, **Mirror**, **Pattern** (Tuyến tính / Tròn), **Split Body**, **Project**, **Replace Face**, **Draft**, **Construction Planes & Axes** | Chỉ có tạo hộp/trụ bằng số cố định | Triển khai lần lượt các toán tử B-rep trên nhân OCCT kèm tay cầm kéo trực tiếp (Interactive 3D Gizmo + nhãn kích thước trực tiếp trên viewport) và xem trước thời gian thực (Live Preview). |
| **M5 (Lịch sử tham số & Quản lý cấu trúc dự án)** | **History Tree** (Sửa bước cũ, bật/tắt tạm bước, sắp xếp lại, biến tham số Variables), **Items Manager** (Thư mục nhóm, ẩn/hiện, khóa, cô lập Isolate, đổi tên), **Section View** (Mặt cắt kiểm tra bên trong) | Chỉ có danh sách phẳng `solids[]` và Undo/Redo 50 bước trong phiên | Xây dựng kiến trúc Feature Graph tuần tự lưu trữ bền vững trong `.my3d` (version 2+), hỗ trợ tái sinh mô hình (Regenerate), bảng `Lịch sử` (History) và `Danh sách vật thể` (Items) dạng cây thư mục, và công cụ `Mặt cắt` (Section View) bằng clipping plane. |
| **M6 (Trao đổi định dạng CAD công nghiệp)** | Nhập/Xuất **STEP (`.stp`/`.step`)**, **IGES**, **X_T** (nếu hỗ trợ), **STL** (nhị phân/ASCII, tùy chọn độ mịn), **3MF**, **OBJ**, **DXF/DWG** (bản vẽ 2D), **SVG**, ảnh tham chiếu nền | Chỉ xuất ASCII STL và JSON `.my3d` | Dùng trực tiếp trình đọc/ghi STEP/IGES/BREP của OCCT, bổ sung xuất 3MF/OBJ/DXF/SVG và hộp thoại cấu hình xuất (đơn vị, độ phân giải lưới). |
| **M7 (Trực quan hóa vật liệu & Bản vẽ kỹ thuật 2D)** | **Visualization** (Thư viện vật liệu PBR kim loại/nhựa/gỗ/kính, môi trường ánh sáng HDRI, chụp ảnh), **2D Technical Drawings** (Tạo trang bản vẽ chiếu 3 góc + chiếu trục đo, ghi kích thước tự động, đường tâm, khung tên, xuất PDF/DXF/DWG) | Chỉ có 1 vật liệu màu trơn | Bổ sung chế độ `Trực quan hóa` (PBR + IBL ngoại tuyến) và mô-đun `Bản vẽ 2D` dùng thuật toán chiếu đường khuất HLR (`HLRBRep_Algo` của OCCT) để tạo bản vẽ kỹ thuật chính xác xuất PDF/DXF. |

---

## 4. Đề xuất quy trình phối hợp vòng tiếp theo giữa ChatGPT (Codex) và Antigravity

Để phối hợp hiệu quả và không xung đột tệp:
1. **Đợt 1 (Codex làm ngay — hoàn thiện M0 trước khi dựng M1/M2)**:
   - Sửa các phát hiện ưu tiên cao trong mục 2: **A1, A2, A3, B1, B2, B3, C1, D1, D2, D3, D4**.
   - Bổ sung kiểm thử đơn vị trong `tests/model.test.mjs` cho: Binary STL, `STLExporter` trên `group` có `LineSegments` và đa vật thể, kiểm tra pháp tuyến, kiểm tra chuẩn hóa `sanitizeProject`, và kiểm tra vector góc nhìn `top`/`front`/`iso`.
   - Chạy đủ 3 bước kiểm tra trước khi bàn giao: `npm run build:viewport`, `npm run typecheck`, `npm test`.
2. **Đợt 2 (Chốt kiến trúc lõi CAD cho M1–M2)**:
   - Codex đề xuất phương án tích hợp **OpenCASCADE** (so sánh `opencascade.js` WASM trong WebView vs OCCT C++ NDK/JSI về kích thước APK, tốc độ tessellation, và khả năng chạy 100% ngoại tuyến trên Android tablet).
   - Antigravity sẽ rà soát thiết kế kiến trúc, kiểm tra hiệu năng bộ nhớ WASM/GPU, độ chính xác hình học B-rep và tính nhất quán giao diện tiếng Việt so với Shapr3D ở từng mốc M1 → M7.
3. **Cập nhật sau mỗi vòng**: Khi Codex hoàn thành đợt sửa đổi, cập nhật lại `ANTIGRAVITY_TASK.md` và gọi Antigravity rà soát vòng tiếp theo vào tệp `ANTIGRAVITY_REVIEW.md` này.
