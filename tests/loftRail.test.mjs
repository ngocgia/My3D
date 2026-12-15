import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { OcctAdapter } from '../src/kernel/OcctAdapter.ts';
import { replay } from '../src/kernel/replay.ts';
import { parseMy3dFile, serializeCadDocument } from '../src/cadFile.ts';

let kernel;
before(async () => {
  const bytes = await readFile('assets/kernel/occt-wasm.wasm');
  kernel = new OcctAdapter({ wasm: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
  await kernel.initialize();
});
after(() => kernel.dispose());
const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} khác ${b}`);
const disc = (r, x = 0) => ({ kind: 'circle', points: [[x, 0], [x + r, 0]] });
const rect = (x, y, u, v) => ({ kind: 'rectangle', points: [[x, y], [u, v]] });
const loft = (sections, more) => ({ id: 'l', type: 'loft', name: 'Nối', ruled: false, sections, ...more });
const run = async step => (await replay(kernel, [step]))[0];
const verts = b => Array.from({ length: b.positions.length / 3 }, (_, i) => b.positions.slice(3 * i, 3 * i + 3));
const arc = { path: [[0, 0], [30 - 30 * Math.SQRT1_2, 30 * Math.SQRT1_2], [30, 30]], curve: 'arc' };

test('Nối mặt cắt theo đường tâm cong', async () => {
  const pipe = await run(loft([{ outline: disc(4), z: 0 }, { outline: disc(4), z: 10 }], { centre: arc }));
  near(pipe.volumeMm3, Math.PI * 16 * Math.PI * 15, Math.PI * 16 * Math.PI * 15 * 1e-3);
  // Mọi điểm trên thành cách đường tâm đúng bán kính.
  for (const [x, y, z] of verts(pipe)) { const d = Math.hypot(Math.hypot(x - 30, z) - 30, y); assert.ok(d < 4.02, String(d)); }
  // Thu nhỏ dần từ bán kính 6 xuống 2: diện tích trung bình theo quãng đường.
  const horn = await run(loft([{ outline: disc(6), z: 0 }, { outline: disc(2), z: 10 }], { centre: arc }));
  const want = Math.PI * (36 + 12 + 4) / 3 * Math.PI * 15; near(horn.volumeMm3, want, want * 2e-3);
  const caps = horn.faces.filter(f => f.planeFrame).map(f => f.areaMm2).sort((a, b) => a - b); near(caps[0], Math.PI * 4, .01); near(caps[1], Math.PI * 36, .01);
  const bar = await run(loft([{ outline: rect(-3, -3, 3, 3), z: 0 }, { outline: rect(-2, -5, 2, 5), z: 5 }, { outline: rect(-3, -3, 3, 3), z: 10 }], { centre: { path: [[0, 0], [8, 20], [0, 40]], curve: 'spline' } }));
  assert.equal(bar.faces.length, 6); assert.ok(bar.volumeMm3 > 1400 && bar.volumeMm3 < 1900, String(bar.volumeMm3));
  // Tròn sang chữ nhật.
  const mixed = await run(loft([{ outline: rect(-4, -4, 4, 4), z: 0 }, { outline: disc(4), z: 10 }], { centre: arc }));
  assert.ok(mixed.volumeMm3 > Math.PI * 16 * 47 && mixed.volumeMm3 < 64 * 47.2);
  await assert.rejects(run(loft([{ outline: disc(2), z: 0 }, { outline: disc(2), z: 5 }], { centre: { path: [[0, 0], [0, 10], [10, 10]] } })), /đường cong trơn/);
});

test('Mép khối bám đường dẫn phụ', async () => {
  const sections = [{ outline: rect(-10, -5, 10, 5), z: 0 }, { outline: rect(-10, -5, 10, 5), z: 40 }];
  // Cung qua (10,0), (16,20), (10,40).
  const guide = { path: [[10, 0], [16, 20], [10, 40]], curve: 'arc' }, R = (36 + 400) / 12, at = z => 16 - R + Math.sqrt(R * R - (z - 20) ** 2);
  const body = await run(loft(sections, { guides: [guide] }));
  const edge = (b, z, pick) => { const xs = verts(b).filter(v => Math.abs(v[2] - z) < .6).map(v => v[0]); return pick(...xs); };
  for (const [x, , z] of verts(body)) assert.ok(x < at(z) + .03 && x > -10.001, `${x} ở ${z}`);
  let deviation = 0; for (const [i, [x, , z]] of verts(body).entries()) if (body.normals[3 * i] > .5) deviation = Math.max(deviation, Math.abs(x - at(z)));
  assert.ok(deviation < .03, 'lệch ' + deviation);
  let area = 0; for (let i = 0; i < 4000; i++) area += (at((i + .5) / 100) + 10) / 100;
  near(body.volumeMm3, area * 10, 1);
  const twin = await run(loft(sections, { guides: [guide, { path: [[-10, 0], [-6, 20], [-10, 40]], curve: 'arc' }] }));
  assert.ok(edge(twin, 20, Math.min) > -6.2 || twin.boundingBox.min[0] > -10.01); assert.ok(twin.volumeMm3 < body.volumeMm3 - 500);
  await assert.rejects(run(loft(sections, { guides: [{ path: [[14, 0], [14, 40]] }] })), /chạm mép mặt cắt/);
  await assert.rejects(run(loft(sections, { guides: [{ path: [[10, 0], [10, 30]] }] })), /chạy suốt/);
  await assert.rejects(run(loft(sections, { guides: [guide, { path: [[10, 0], [10, 40]] }] })), /mỗi đường cho một mép/);
  const round = await run(loft([{ outline: disc(10), z: 0 }, { outline: disc(10), z: 40 }], { guides: [guide] }));
  for (const [x, , z] of verts(round)) assert.ok(x < at(z) + .03);
});

test('Lưu và mở lại đường dẫn của bước nối', () => {
  const sections = [{ outline: disc(4), z: 0 }, { outline: disc(4), z: 10 }], open = steps => parseMy3dFile(serializeCadDocument({ name: 'Nối', unit: 'mm', steps, bodies: [] }));
  for (const more of [{ centre: arc }, { guides: [{ path: [[4, 0], [4, 10]] }, arc] }]) assert.deepEqual(JSON.parse(JSON.stringify(open([loft(sections, more)]).document.steps[0])), loft(sections, more));
  assert.throws(() => open([loft(sections, { centre: { path: [[0, 0]] } })]), /Nét dẫn/);
});
