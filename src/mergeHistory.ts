import type { Step, Summary } from './kernel/replay.ts';
import { encodeBase64, TRANSFER_CHUNK_BYTES } from './kernel/transfer.ts';
import { compareBodies, MAX_LOCAL_CAD_CHARS } from './cadFile.ts';

// Giữ mã gốc để các nhóm, tên, màu và thao tác tiếp theo vẫn nhận đúng vật thể.
export async function mergeHistory(bodies: Summary[], read: (id: string) => Promise<Uint8Array>): Promise<Step[]> {
  if (!bodies.length) throw Error('Không có khối để hợp nhất.');
  const steps: Step[] = [];
  let size = 2;
  for (const [i, body] of bodies.entries()) {
    const bytes = await read(body.bodyId);
    if (!bytes.length || size + Math.ceil(bytes.length / 3) * 4 > MAX_LOCAL_CAD_CHARS)
      throw Error('Dữ liệu BREP rỗng hoặc vượt dung lượng tự lưu. Lịch sử được giữ nguyên.');
    const chunks: string[] = [];
    for (let j = 0; j < bytes.length; j += TRANSFER_CHUNK_BYTES)
      chunks.push(encodeBase64(bytes.subarray(j, j + TRANSFER_CHUNK_BYTES)));
    const step: Step = { id: 'gop' + i, name: body.name.slice(0,120), type: 'import', format: 'brep', outputBodyId: body.bodyId, chunks };
    size += JSON.stringify(step).length + 1;
    if (size > MAX_LOCAL_CAD_CHARS) throw Error('Khối hợp nhất vượt dung lượng tự lưu.');
    steps.push(step);
  }
  return steps;
}

export function checkMerge(before: Summary[], after: Summary[]) {
  const issues = compareBodies(before, after);
  for (const b of before) {
    const a = after.find(x => x.bodyId === b.bodyId);
    if (!a || !(Math.abs(a.surfaceAreaMm2 - b.surfaceAreaMm2) <= 1e-6 * Math.max(1,b.surfaceAreaMm2)))
      issues.push('Diện tích không khớp.');
  }
  if (issues.length) throw Error('Không thể hợp nhất. ' + issues[0]);
}
