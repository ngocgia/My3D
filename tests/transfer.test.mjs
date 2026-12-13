import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { BinaryReceiver, decodeBase64, encodeBase64, TRANSFER_CHUNK_BYTES, MAX_KERNEL_BYTES } from '../src/kernel/transfer.ts';

test('Đoạn dữ liệu mã hóa tương thích Base64 chuẩn, giữ đúng byte và phần đệm', () => {
  for (const length of [0, 1, 2, 3, 17, 196608]) {
    const bytes = randomBytes(length);
    assert.equal(encodeBase64(bytes), bytes.toString('base64'));
    assert.deepEqual(decodeBase64(bytes.toString('base64')), new Uint8Array(bytes));
  }
  for (const text of ['@@@=', 'AA=A', 'A', 'AAAA=', '  AA']) assert.throws(() => decodeBase64(text));
});
test('Truyền tệp theo thứ tự và xác nhận đủ dữ liệu trước khi giao bộ đệm', () => {
  const bytes = randomBytes(1024 * 1024 + 2);
  const receiver = new BinaryReceiver(bytes.length);
  assert.throws(() => receiver.take());
  assert.throws(() => receiver.append(1, 'AAAA'));
  let sequence = 0;
  for (let offset = 0; offset < bytes.length; offset += TRANSFER_CHUNK_BYTES) {
    const chunk = bytes.subarray(offset, offset + TRANSFER_CHUNK_BYTES);
    assert.equal(receiver.append(sequence++, encodeBase64(chunk)), offset + chunk.length === bytes.length);
  }
  assert.deepEqual(new Uint8Array(receiver.take()), new Uint8Array(bytes));
  assert.throws(() => receiver.take());
  assert.throws(() => receiver.append(sequence, 'AAAA'));
});
test('Giới hạn kích thước và hủy truyền giải phóng bộ đệm', () => {
  for (const length of [0, -1, NaN, Infinity, MAX_KERNEL_BYTES + 1]) assert.throws(() => new BinaryReceiver(length));
  const receiver = new BinaryReceiver(2);
  assert.throws(() => receiver.append(0, 'AAAA'));
  receiver.dispose();
  assert.throws(() => receiver.append(0, 'AAA='));
});
