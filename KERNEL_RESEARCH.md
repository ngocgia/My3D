# Nghiên cứu nhân B-rep cho My3D

Ngày kiểm chứng: 11/12/2026. Phạm vi: nghiên cứu và chạy thử trong RAM; không cài dependency, không sửa CAD/UI. Phiên bản được ghim và kiểm chứng: `occt-wasm@5.27.0`.

## Kết luận triển khai

Dùng `occt-wasm` cho adapter `src/kernel/*` là phương án khả thi cho giai đoạn đầu. Đây là OpenCASCADE B-rep thực thụ, có API TypeScript dễ tích hợp hơn các tên overload `_1`, `_2` của `opencascade.js`. Không dùng kết quả lưới làm dữ liệu gốc: giữ handle B-rep, bản ghi feature và dữ liệu BREP khi lưu dự án.

Đã xác minh npm: `opencascade.js` có `latest=1.1.1`, `beta=2.0.0-beta.b5ff984`; không được dùng tài liệu v2 với gói latest v1. `occt-wasm@5.27.0` có gói unpacked 22.299.796 byte; riêng WASM 21.517.804 byte, glue JS 114.081 byte. Gói JS IIFE thử nghiệm gồm wrapper/glue có 338.871 byte trước minify. Nguồn metadata: https://registry.npmjs.org/occt-wasm/5.27.0 và https://unpkg.com/occt-wasm@5.27.0/?meta.

## Import và khởi tạo ngoại tuyến đã chạy thực tế

Hai đường dẫn sau nằm trong export map chính thức của gói:

```ts
import { OcctKernel } from 'occt-wasm';
import createOcctWasm from 'occt-wasm/dist/occt-wasm.js';

const kernel = await OcctKernel.init({
  wasm: wasmArrayBuffer,
  createModule: options => createOcctWasm({
    ...options,
    locateFile: () => 'occt-wasm.wasm',
  }),
});
```

`wasm` chấp nhận `ArrayBuffer` hoặc `Uint8Array`. Wrapper truyền dữ liệu thành `wasmBinary` của Emscripten và bỏ bước fetch. Ưu tiên `ArrayBuffer`: truyền Uint8Array khiến wrapper slice thêm một bản sao 21 MB. `locateFile` vẫn cần khi bundle IIFE: glue gọi `findWasmBinary()` trước instantiate và nếu thiếu override sẽ dùng `new URL(..., import.meta.url)`, trong khi import.meta bị làm rỗng bởi esbuild IIFE. Đã chạy thành công ngay với IIFE và import.meta rỗng nhờ override trên. Khi bundle browser, đặt `external: ['node:*']` cho các import Node chỉ chạy trong nhánh Node; trong WebView nhánh này không chạy.

Để giữ RN WebView hiện tại: đóng gói WASM như một asset ứng dụng, RN đọc theo từng đoạn, gửi base64 từng chunk khoảng 128–256 KB có seq/offset/ack. WebView cấp phát duy nhất `new Uint8Array(totalBytes)` rồi giải mã từng chunk trực tiếp vào buffer, kiểm tra đủ byte và checksum trước init. Sau init, giải phóng chuỗi/chunk và tham chiếu buffer phía RN. Không đưa toàn bộ WASM/base64 vào viewportHtml.ts hay một thông điệp bridge duy nhất. Cách truyền chunk này chưa chạy trên Android, phải đo thực tế trước khi khẳng định RAM 4 GB.

Phương án bền vững khác: Android WebViewAssetLoader với origin HTTPS nội bộ `https://appassets.androidplatform.net/assets/...`. Tài liệu Android: https://developer.android.com/develop/ui/views/layout/webapps/load-local-content. Chỉ đổi baseUrl không tự tạo máy chủ/tài nguyên. HTML about:blank/file/data hiện tại không bảo đảm fetch WASM hoạt động. Không bật universal file access để lách hạn chế.

## API thực của gói 5.27.0

Nguồn chữ ký: https://unpkg.com/occt-wasm@5.27.0/dist/index.d.ts và https://unpkg.com/occt-wasm@5.27.0/dist/types.d.ts.

```ts
makeBox(dx: number, dy: number, dz: number): ShapeHandle;
makeCylinder(radius: number, height: number): ShapeHandle; // Z hướng lên
makeRectangle(width: number, height: number): ShapeHandle;
makeLineEdge(start: Vec3, end: Vec3): ShapeHandle;
makeWire(edges: ShapeHandle[]): ShapeHandle;
makeFace(wire: ShapeHandle): ShapeHandle;
extrude(shape: ShapeHandle, dx: number, dy: number, dz: number): ShapeHandle;
fuse(a: ShapeHandle, b: ShapeHandle): ShapeHandle;
cut(a: ShapeHandle, b: ShapeHandle): ShapeHandle;
common(a: ShapeHandle, b: ShapeHandle): ShapeHandle;
fillet(solid: ShapeHandle, edges: ShapeHandle[], radius: FilletRadius | readonly FilletRadius[]): ShapeHandle;
chamfer(solid: ShapeHandle, edges: ShapeHandle[], distance: ChamferDistance | readonly ChamferDistance[]): ShapeHandle;
getSubShapes(shape: ShapeHandle, type: 'vertex' | 'edge' | 'wire' | 'face' | 'shell' | 'solid'): ShapeHandle[];
meshShape(shape: ShapeHandle, options?: TessellateOptions): Mesh;
wireframe(shape: ShapeHandle, options?: number | WireframeOptions): EdgeData;
exportStep(shape: ShapeHandle, options?: StepExportOptions): string;
importStep(data: string | ArrayBuffer): ShapeHandle;
exportStl(shape: ShapeHandle, linearDeflection?: number, ascii?: false): Uint8Array;
toBREP(shape: ShapeHandle): string;
fromBREP(data: string): ShapeHandle;
toBREPBinary(shape: ShapeHandle): Uint8Array;
fromBREPBinary(data: Uint8Array): ShapeHandle;
getVolume(shape: ShapeHandle): number;
getSurfaceArea(shape: ShapeHandle): number;
isValid(shape: ShapeHandle): boolean;
release(shape: ShapeHandle): void;
releaseAll(): void;
```

`Vec3` là object `{x,y,z}`. Mesh có positions/normals Float32Array và indices Uint32Array. Để chọn tô-pô, dùng `meshShape`, không chỉ `tessellate`: có `faceGroups` gồm bộ ba `[triStart, triCount, faceHash]` và `faceGroupsIndexed` ánh xạ từng nhóm đến vị trí trong `getSubShapes(shape,'face')`. Trong BufferGeometry, start/count nhóm phải nhân 3. `wireframe(...,{source:'triangulation'})` có points, edgeGroups và edgeGroupsIndexed tương tự. Không dùng faceHash làm ID vĩnh viễn: có khả năng trùng, và tô-pô thay đổi sau Boolean/Fillet. Giữ bảng `bodyId + revision + facePosition -> handle`, rồi xử lý topo naming/history riêng.

Kết quả Boolean có thể là compound. Trước fillet/chamfer cần lấy các solid bằng `getSubShapes(result,'solid')`; không giả định kết quả luôn có đúng một solid. Chỉ khai báo capability thực sự được adapter triển khai và kiểm thử, thao tác chưa có phải trả lỗi tiếng Việt rõ ràng.

## Các phép đã chạy thành công

Đã bundle esbuild IIFE hoàn toàn trong RAM, chạy với global process bị bỏ và window giả để buộc nhánh browser (không phải Node loader):

- Hộp 20×20×20; trụ R5, cao30; translate trụ tới (10,10,-5); Boolean cut: thể tích 6.429,203673205102 mm³.
- `meshShape` kết quả: 120 tam giác, 7 nhóm mặt; `faceGroups` 21 số và `faceGroupsIndexed` 7 số.
- Hộp có 6 mặt, 12 cạnh; fillet 1 cạnh bán kính1 trả hình hợp lệ.
- Xuất STEP 19.029 ký tự rồi nhập lại: thể tích 6.429,203673205047 mm³.
- Mặt chữ nhật10×20 extrude30: thể tích6.000 mm³.
- `releaseAll()` gọi thành công. Handle là số u32 có branded type; không có `.delete()` trên từng handle. `release`/`releaseAll` giải phóng shape trong arena. Bộ nhớ WASM đã grow thường không thu nhỏ về hệ điều hành ngay.

Chưa chạy thực tế: shell, chamfer, sweep, loft, offsetFace, draft, history evolution, HLR, Worker, truyền chunk RN/WebView và mọi thao tác trên tablet Android. Không suy diễn các phép thử Node/browser giả thành kiểm chứng độ ổn định hay bộ nhớ trên Xiaomi Pad 6 hoặc thiết bị RAM4 GB.

## Worker và bộ nhớ

Worker tùy chọn; tất cả phép trên đã chạy không cần Worker. Mỗi worker có riêng WASM instance/arena. Built-in `OcctWorker.spawn` dựa vào URL worker-entry nên bundle IIFE/about:blank cần cấu hình riêng; không thể coi là tự hoạt động. Giai đoạn đầu có thể để kernel trên WebView main thread (RN vẫn là UI riêng), nhưng phép nặng sẽ dừng canvas; tiếp theo nên dùng một worker riêng với ArrayBuffer transferable và không tạo nhiều kernel.

Gói yêu cầu WASM SIMD, tail calls và exception handling. README pinned5.27.0 ghi mức đã kiểm chứng Chrome/Edge114+, Safari17.2+, Firefox121+; vì vậy cần kiểm tra phiên bản Android System WebView, không chỉ phiên bản Android. Thiết bị RAM4 GB chưa được kiểm chứng. Không giữ đồng thời chuỗi base64 WASM nguyên khối, nhiều bản ArrayBuffer, mesh cũ và kernel lặp lại. Nên giới hạn lưới/tác vụ, tái sử dụng một kernel, release shape trung gian trong finally và có lỗi thiếu bộ nhớ rõ ràng.

## Số liệu bộ nhớ đo được

Đã đo trên Node24.21/V8 của máy Windows, bundle IIFE và ép chạy nhánh browser; đây không phải benchmark Android. Thu giữ module qua factory để đọc `module.HEAPF32.buffer.byteLength`; bản này không export `HEAPU8`.

| Thời điểm | Dung lượng heap WASM |
|---|---:|
| Khởi tạo xong | 134.217.728 byte (128 MiB) |
| Sau hộp, trụ, translate và Boolean cut | 128 MiB |
| Sau fillet một cạnh | 128 MiB |
| Sau meshShape, xuất STEP và nhập lại | 128 MiB |
| Sau releaseAll | 128 MiB |

Arena có18 handle trước giải phóng và0 handle sau `releaseAll()`. Heap giữ lại dung lượng đã cấp phát, phù hợp cơ chế WebAssembly; việc release shape không trả toàn bộ128MiB về hệ điều hành. RSS của tiến trình Node trước khởi tạo là136.134.656 byte, sau chuỗi phép thử và release là296.763.392 byte; các số này bao gồm Node, mã biên dịch và các buffer, không tương đương RSS WebView Android. Khởi tạo428,3ms trên máy kiểm chứng. Mesh facePositions trả `[0,1,2,3,4,5,6]`, xác nhận vị trí mặt bắt đầu từ0 trong ca đã thử.

Với mục tiêu RAM4GB: chỉ tạo một kernel, chỉ truyền WASM một lần, bỏ buffer/base64 tạm, hạn chế số tam giác/shape và giải phóng trung gian. Không thể suy từ ca nhỏ này ra bảo đảm chạy được mọi mô hình trên RAM4GB; cần đo PSS/RSS và tình huống Boolean phức tạp trên thiết bị thực. Worker giúp hủy tác vụ kẹt và giữ canvas phản hồi, nhưng không tự giảm heap của kernel.

## Giấy phép và giới hạn

License metadata: `(MIT OR Apache-2.0) AND LGPL-2.1-only WITH OCCT-exception-1.0`. Wrapper/build tooling MIT hoặc Apache; WASM biên dịch từ OCCT chịu LGPL2.1 và exception. Lưu nguyên bản `LICENSE-MIT`, `LICENSE-APACHE`, `LICENSE_LGPL_21.txt`, `OCCT_LGPL_EXCEPTION.txt`, `LICENSE_RAPIDJSON.txt` từ đúng gói5.27.0, kèm URL mã nguồn và phiên bản vào notices. Nguồn dự án: https://github.com/andymai/occt-wasm; license OCCT: https://dev.opencascade.org/resources/licensing. Không diễn giải phần mềm toàn ứng dụng tự động trở thành MIT chỉ vì wrapper là MIT.

Gói này không liên kết TKDEIGES nên không có IGES import/export. Những tính năng của Shapr3D ngoài kernel (giải ràng buộc, lịch sử, tương tác, vật liệu, bản vẽ, định dạng khác) vẫn phải tự triển khai và kiểm chứng. Tích hợp kernel không đồng nghĩa đạt100% Shapr3D.

## Bổ sung: kênh phối hợp Antigravity qua CLI chính thức

Đã kiểm kê chỉ đọc ngày11/12/2026, không gửi prompt, không cài/cập nhật, không mở giao diện hay đọc thông tin đăng nhập:

- `Get-Command agy` không tìm thấy; vị trí Windows chuẩn `%LOCALAPPDATA%\agy\bin\agy.exe` cũng chưa có binary.
- Antigravity App tồn tại trong `C:\Users\LAPTOP_HP\AppData\Local\Programs\antigravity`; resources/bin chỉ thấy `language_server.exe`. Không có bằng chứng đây là public headless CLI, không dùng giao thức nội bộ của nó.
- Launcher IDE `...\Programs\Antigravity IDE\bin\antigravity-ide.cmd` và `resources/app/out/cli.js` hiện tồn tại. Chỉ chạy `--version`: trả1.107.0, x64. Đây là launcher IDE, không đồng nhất với CLI `agy` mới.

Google có [CLI headless chính thức](https://antigravity.google/docs/cli/headless/): `agy -p "nhiệm vụ" --output-format json`; tiếp tục đúng chat bằng `--conversation ID`. Có stdin/stdout NDJSON liên tục qua `--input-format stream-json --output-format stream-json`, đợi sự kiện result trước prompt kế tiếp. Có [ACP qua agy acp](https://antigravity.google/docs/cli/reference/) cho editor/client stdio. Chưa chạy thử các chức năng này vì binary chưa có ở PATH/vị trí chuẩn.

[Hướng dẫn cài chính thức](https://antigravity.google/docs/getting-started/?tab=cli) xác nhận Windows CLI ở `%LOCALAPPDATA%\agy\bin`. Việc cài là bước riêng, chưa được thực hiện trong nghiên cứu này. [SDK Python google-antigravity](https://antigravity.google/docs/sdk/overview/) có API tạo phiên agent riêng, không phải bằng chứng về API gắn trực tiếp vào chat Desktop đang mở.

Kết luận hiện tại: tiếp tục phối hợp bằng COORDINATION.md/CODEX_STATUS.md đã hoạt động; nếu bổ sung CLI chính thức thì dùng API headless/ACP được tài liệu hóa. Không suy đoán app.asar/language_server.exe là kênh gửi tác vụ và không truy cập IPC hoặc credentials nội bộ.
