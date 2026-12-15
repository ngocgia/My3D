import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { OcctAdapter } from '../src/kernel/OcctAdapter.ts';
import { replay } from '../src/kernel/replay.ts';
import { ReplayCache } from '../src/kernel/replayCache.ts';
import { parseMy3dFile, serializeCadDocument, sanitizeStep } from '../src/cadFile.ts';
import { paramsOf, withParams } from '../src/historyOps.ts';
import { targetSignature } from '../src/topoRef.ts';
import { repairReference } from '../src/repairReference.ts';

let kernel;
before(async () => {
  const bytes = await readFile('assets/kernel/occt-wasm.wasm');
  kernel = new OcctAdapter({ wasm: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
  await kernel.initialize();
});
after(() => kernel.dispose());
const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} khác ${b}`);
const tan = deg => Math.tan(deg * Math.PI / 180);
// Thể tích chóp cụt đáy vuông cạnh a và b.
const frustum = (a, b, h) => h / 3 * (a * a + b * b + a * b);
const box = (size = [20, 20, 20]) => ({ id: 'a', type: 'primitive', name: 'Hộp', suppressed: false, kind: 'box', width: size[0], depth: size[1], height: size[2], position: [0, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: 'a' });
const run = async (...steps) => (await replay(kernel, steps))[0];
const face = (b, normal) => b.faces.findIndex(f => f.planeFrame && f.planeFrame.normal.every((v, i) => Math.abs(v - normal[i]) < 1e-9));
const pickF = (b, i) => ({ index: i, ref: targetSignature(b, 'face', i) });
const vertical = b => b.edges.flatMap((e, i) => Math.abs(e.points.at(-1) - e.points[2]) > 1 && Math.hypot(e.points.at(-3) - e.points[0], e.points.at(-2) - e.points[1]) < 1e-6 ? [i] : []);
// Tâm hộp quy về hệ trục của mặt trên.
const centerOn = (b, i) => { const { origin, xAxis, normal } = b.faces[i].planeFrame, y = [normal[1] * xAxis[2] - normal[2] * xAxis[1], normal[2] * xAxis[0] - normal[0] * xAxis[2]]; const d = [-origin[0], -origin[1]]; return [d[0] * xAxis[0] + d[1] * xAxis[1], d[0] * y[0] + d[1] * y[1]]; };

test('Đùn có góc nghiêng: tiết diện cuối đúng theo dấu góc, hướng đùn và biên dạng tròn', async () => {
  const square = { id: 'e', type: 'extrude', name: 'Đùn', kind: 'rectangle', points: [[-10, -10], [10, 10]], value: 20 };
  for (const [value, taper] of [[20, 5], [20, -5], [-20, 5]]) {
    const end = 20 - 2 * 20 * tan(taper), b = await run({ ...square, value, taper });
    near(b.volumeMm3, frustum(20, end, 20));
    near(b.boundingBox.max[0], Math.max(10, end / 2));
  }
  const r = 5 - 10 * tan(5), c = await run({ ...square, kind: 'circle', points: [[0, 0], [5, 0]], value: 10, taper: 5 });
  near(c.volumeMm3, Math.PI * 10 / 3 * (25 + r * r + 5 * r));
  await assert.rejects(run({ ...square, taper: 40 }), /Bước "Đùn"/);
  await assert.rejects(run({ ...square, taper: 5, symmetric: true }), /một phía/);
});

test('Bo bán kính thay đổi có hai đầu khác nhau, sửa lại được và từ chối nhiều cạnh', async () => {
  const b = await run(box()), [e, e2] = vertical(b);
  const step = { id: 'f', type: 'fillet', name: 'Bo', bodyId: 'a', index: e, value: 2, value2: 4 };
  const v = await run(box(), step);
  // Phần bị cắt nằm giữa bo đều 2 mm và bo đều 4 mm.
  const cut = r => r * r * (1 - Math.PI / 4) * 20;
  assert.ok(8000 - v.volumeMm3 > cut(2) && 8000 - v.volumeMm3 < cut(4));
  // Cung bo ở hai mặt đầu có đúng bán kính 2 và 4: mép còn lại dài 18 và 16 mm.
  const straight = v.edges.filter(x => x.curveType === 'line').map(x => Math.round(x.lengthMm * 1e4) / 1e4);
  assert.equal(straight.filter(x => x === 18).length, 2); assert.equal(straight.filter(x => x === 16).length, 2);
  assert.deepEqual(paramsOf(step).map(p => p.path), ['value', 'value2']);
  near((await run(box(), withParams(step, { value: 3, value2: 3 }))).volumeMm3, 8000 - cut(3), 1e-2);
  await assert.rejects(run(box(), { ...step, more: [{ index: e2 }] }), /một cạnh/);
});

test('Chuỗi cạnh tiếp tuyến đi hết vòng bo tròn và dừng tại góc gãy', async () => {
  const plain = await run(box()), vert = vertical(plain);
  assert.deepEqual(kernel.tangentChain('a', vert[0]), [vert[0]], 'cạnh hộp vuông không nối tiếp tuyến');
  const top = b => b.edges.findIndex(e => e.curveType === 'line' && e.points[2] > 19.99 && e.points.at(-1) > 19.99);
  // Bo cả bốn cạnh đứng: mép trên là vòng tám cạnh tiếp tuyến.
  const all = { id: 'f', type: 'fillet', name: 'Bo', bodyId: 'a', index: vert[0], more: vert.slice(1).map(index => ({ index })), value: 4 };
  const round = await run(box(), all), loop = kernel.tangentChain('a', top(round));
  assert.equal(loop.length, 8);
  assert.ok(loop.every(i => Math.abs(round.edges[i].points[2] - 20) < 1e-6));
  // Chỉ bo một cạnh đứng: chuỗi gồm hai đoạn thẳng và cung giữa, dừng ở hai góc vuông.
  const one = await run(box(), { ...all, more: undefined });
  const arc = one.edges.findIndex(e => e.curveType === 'circle' && e.points[2] > 19.99);
  assert.equal(kernel.tangentChain('a', arc).length, 3);
});

test('Tạo độ dốc giữ tiết diện tại mặt trung hòa và đúng góc sau khi dựng', async () => {
  const b = await run(box()), bottom = face(b, [0, 0, -1]), top = face(b, [0, 0, 1]);
  const sides = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]].map(n => pickF(b, face(b, n)));
  const step = { id: 'd', type: 'draft', name: 'Dốc', bodyId: 'a', ...sides[0], more: sides.slice(1), value: 5, neutral: pickF(b, bottom) };
  for (const value of [5, -5]) near((await run(box(), { ...step, value })).volumeMm3, frustum(20, 20 - 40 * tan(value), 20));
  const down = await run(box(), { ...step, neutral: pickF(b, top) });
  near(down.boundingBox.max[0], 10); near(down.volumeMm3, frustum(20, 20 - 40 * tan(5), 20));
  const one = await run(box(), { ...step, more: undefined });
  assert.ok(one.faces.some(f => f.planeFrame && Math.abs(Math.asin(f.planeFrame.normal[2]) * 180 / Math.PI - 5) < 1e-6), 'mặt nghiêng đúng 5°');
  await assert.rejects(run(box(), { ...step, neutral: sides[0] }), /trung hòa/);
  // Chọn lại riêng mặt trung hòa (nằm sau bốn mặt nghiêng).
  const fixed = repairReference(step, 4, { bodyId: 'a', face: top, edge: -1, length: 0, area: 0, faceRef: targetSignature(b, 'face', top) });
  assert.equal(fixed.neutral.index, top); assert.equal(fixed.more.length, 3);
});

test('Lỗ theo thông số: sâu hữu hạn, xuyên hết, sửa được; xóa mặt lỗ trả lại khối đặc', async () => {
  const b = await run(box()), top = face(b, [0, 0, 1]);
  const step = { id: 'h', type: 'hole', name: 'Lỗ', bodyId: 'a', ...pickF(b, top), at: centerOn(b, top), diameter: 6, value: 5 };
  near((await run(box(), step)).volumeMm3, 8000 - Math.PI * 9 * 5);
  near((await run(box(), withParams(step, { diameter: 8, value: 7 }))).volumeMm3, 8000 - Math.PI * 16 * 7);
  for (const h of [20, 60]) near((await run(box([20, 20, h]), { ...step, ref: undefined, through: true })).volumeMm3, 400 * h - Math.PI * 9 * h, 1e-3);
  await assert.rejects(run(box(), { ...step, at: [500, 0] }), /ngoài vật thể/);
  const holed = await run(box(), { ...step, through: true });
  const wall = holed.faces.findIndex(f => f.surfaceType === 'cylinder');
  const healed = await run(box(), { ...step, through: true }, { id: 'x', type: 'removeFace', name: 'Xóa', bodyId: 'a', ...pickF(holed, wall) });
  near(healed.volumeMm3, 8000); assert.equal(healed.faces.length, 6); assert.equal(healed.bodyId, 'a');
  await assert.rejects(run(box(), { id: 'x', type: 'removeFace', name: 'Xóa', bodyId: 'a', index: 0 }), /Không vá kín/);
});

test('Bước mới còn nguyên sau khi lưu, mở tệp và dùng được bộ nhớ dựng lại', async () => {
  const b = await run(box()), top = pickF(b, face(b, [0, 0, 1])), side = pickF(b, face(b, [1, 0, 0]));
  const hole = { id: 'h', type: 'hole', name: 'Lỗ', bodyId: 'a', ...top, at: centerOn(b, top.index), diameter: 6, value: 5, through: true };
  const steps = [box(), hole];
  const extra = [
    { id: 'd', type: 'draft', name: 'Dốc', bodyId: 'a', ...side, value: 5, neutral: top },
    { id: 'r', type: 'removeFace', name: 'Xóa', bodyId: 'a', ...top, more: [side] },
    { id: 'f', type: 'fillet', name: 'Bo', bodyId: 'a', index: 0, value: 1, value2: 2 },
    { id: 'e', type: 'extrude', name: 'Đùn', kind: 'circle', points: [[0, 0], [5, 0]], value: 10, taper: -3 },
  ];
  const doc = parseMy3dFile(serializeCadDocument({ name: 'Mặt và lỗ', unit: 'mm', steps: [...steps, ...extra], bodies: [] }));
  assert.ok(doc.ok, doc.error);
  assert.deepEqual(doc.document.steps, JSON.parse(JSON.stringify([...steps, ...extra]))); // JSON đổi -0 thành 0
  assert.throws(() => sanitizeStep({ ...hole, diameter: 0 }), /Đường kính lỗ/);
  assert.throws(() => sanitizeStep({ ...extra[0], value: 0 }), /Góc dốc/);
  const cache = new ReplayCache();
  const first = await replay(kernel, steps, cache), again = await replay(kernel, steps, cache);
  assert.equal(cache.hits, 2); near(first[0].volumeMm3, again[0].volumeMm3);
});
