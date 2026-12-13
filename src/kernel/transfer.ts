// Mã hóa theo từng đoạn nhỏ để không nhân bản toàn bộ tệp WASM qua cầu nối.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export const TRANSFER_CHUNK_BYTES = 196608;
export const MAX_KERNEL_BYTES = 32 * 1024 * 1024;
export function encodeBase64(bytes: Uint8Array): string {
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1] ?? 0, c = bytes[i + 2] ?? 0;
    result += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)]
      + (i + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '=')
      + (i + 2 < bytes.length ? alphabet[c & 63] : '=');
  }
  return result;
}
export function decodeBase64(text: string): Uint8Array {
  if (text.length > 400000 || text.length % 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) throw Error('Đoạn dữ liệu không hợp lệ.');
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const result = new Uint8Array(text.length / 4 * 3 - padding);
  let position = 0;
  for (let i = 0; i < text.length; i += 4) {
    const a = alphabet.indexOf(text[i]), b = alphabet.indexOf(text[i + 1]);
    const c = alphabet.indexOf(text[i + 2]), d = alphabet.indexOf(text[i + 3]);
    if (position < result.length) result[position++] = (a << 2) | (b >> 4);
    if (position < result.length) result[position++] = ((b & 15) << 4) | (c >> 2);
    if (position < result.length) result[position++] = ((c & 3) << 6) | d;
  }
  return result;
}
export class BinaryReceiver {
  private bytes: Uint8Array<ArrayBuffer> | null;
  private offset = 0;
  private sequence = 0;
  readonly length: number;
  constructor(length: number) {
    if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_KERNEL_BYTES) throw Error('Kích thước dữ liệu vượt giới hạn.');
    this.length = length;
    this.bytes = new Uint8Array(length);
  }
  append(sequence: number, encoded: string): boolean {
    if (!this.bytes || sequence !== this.sequence) throw Error('Thứ tự dữ liệu không khớp.');
    const chunk = decodeBase64(encoded);
    if (!chunk.length || this.offset + chunk.length > this.length) throw Error('Độ dài dữ liệu không khớp.');
    this.bytes.set(chunk, this.offset); this.offset += chunk.length; this.sequence++;
    return this.offset === this.length;
  }
  take(): ArrayBuffer {
    if (!this.bytes || this.offset !== this.length) throw Error('Dữ liệu chưa đầy đủ.');
    const buffer = this.bytes.buffer; this.bytes = null; return buffer;
  }
  dispose() { this.bytes = null; }
}
