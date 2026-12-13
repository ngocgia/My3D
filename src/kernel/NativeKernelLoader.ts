import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { readAsStringAsync, EncodingType } from 'expo-file-system/legacy';
import { MAX_KERNEL_BYTES, TRANSFER_CHUNK_BYTES } from './transfer';

type LoaderMessage =
  | { type: 'kernelStart'; token: string; byteLength: number }
  | { type: 'kernelChunk'; token: string; index: number; encoded: string };

export class NativeKernelLoader {
  private token = '';
  private waiting: { index: number; resolve(): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> } | null = null;
  private active = false;
  private readonly send: (message: LoaderMessage) => void;
  private readonly progress: (fraction: number) => void;
  constructor(send: (message: LoaderMessage) => void, progress: (fraction: number) => void) { this.send = send; this.progress = progress; }
  acknowledge(token: string, index: number) {
    if (!this.waiting || token !== this.token || index !== this.waiting.index) return;
    const pending = this.waiting; this.waiting = null; clearTimeout(pending.timer); pending.resolve();
  }
  private packet(message: LoaderMessage, index: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting = null; reject(Error('Nạp công cụ dựng hình quá thời gian chờ.')); }, 20000);
      this.waiting = { index, resolve, reject, timer };
      try { this.send(message); } catch { clearTimeout(timer); this.waiting = null; reject(Error('Không gửi được dữ liệu dựng hình.')); }
    });
  }
  async load(): Promise<void> {
    if (this.active) return;
    this.active = true;
    this.token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const token = this.token;
    try {
      const asset = Asset.fromModule(require('../../assets/kernel/occt-wasm.wasm'));
      await asset.downloadAsync();
      if (this.token !== token) throw Error('Đã dừng nạp công cụ dựng hình.');
      if (!asset.localUri) throw Error('Không tìm thấy công cụ dựng hình trên thiết bị.');
      const file = new File(asset.localUri);
      const byteLength = file.size;
      if (!Number.isSafeInteger(byteLength) || byteLength <= 0 || byteLength > MAX_KERNEL_BYTES) throw Error('Tệp công cụ dựng hình không hợp lệ.');
      await this.packet({ type: 'kernelStart', token, byteLength }, -1);
      let offset = 0, index = 0;
      while (offset < byteLength) {
        if (this.token !== token) throw Error('Đã dừng nạp công cụ dựng hình.');
        const length = Math.min(TRANSFER_CHUNK_BYTES, byteLength - offset);
        // Android đọc và mã hóa từng đoạn, tránh ghép hàng triệu ký tự trong luồng giao diện.
        const encoded = await readAsStringAsync(file.uri, {encoding: EncodingType.Base64, position: offset, length});
        if (this.token !== token) throw Error('Đã dừng nạp công cụ dựng hình.');
        if (encoded.length !== 4*Math.ceil(length/3)) throw Error('Tệp công cụ dựng hình chưa đầy đủ.');
        await this.packet({ type: 'kernelChunk', token, index, encoded }, index);
        offset += length; index++; this.progress(offset / byteLength);
      }
    } finally { this.active = false; }
  }
  cancel() {
    if (this.waiting) { clearTimeout(this.waiting.timer); this.waiting.reject(Error('Đã dừng nạp công cụ dựng hình.')); this.waiting = null; }
    this.token = '';
  }
}
