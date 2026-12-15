import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { OcctAdapter } from '../src/kernel/OcctAdapter.ts';
import { replay } from '../src/kernel/replay.ts';
import { ReplayCache } from '../src/kernel/replayCache.ts';
import { parseMy3dFile, serializeCadDocument } from '../src/cadFile.ts';
import { readsOf, withParams } from '../src/historyOps.ts';
import { targetSignature } from '../src/topoRef.ts';
import { textRegions, regionOutline } from '../src/textOutline.ts';
import { glyphs } from '../src/vietnameseFont.ts';

let kernel;
before(async () => {
  const bytes = await readFile('assets/kernel/occt-wasm.wasm');
  kernel = new OcctAdapter({ wasm: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
  await kernel.initialize();
});
after(() => kernel.dispose());
const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} khác ${b}`);
const solid = (id, kind, size, position = [0, 0, 0], rotationDeg = [0, 0, 0]) => ({ id, type: 'primitive', name: id, suppressed: false, kind, width: size[0], depth: size[1], height: size[2], position, rotationDeg, outputBodyId: id });
const box = solid('a', 'box', [20, 20, 20]);
const all = (...steps) => replay(kernel, steps);
const sum = list => list.reduce((s, b) => s + b.volumeMm3, 0);
const faceBy = (b, axis, sign) => b.faces.findIndex(f => f.planeFrame && f.planeFrame.normal[axis] * sign > .99);
const pickF = (b, i) => ({ index: i, ref: targetSignature(b, 'face', i) });
const wave = { path: [[-15, -5], [-5, 5], [5, -5], [15, 5]], curve: 'spline' };

test('Chia mặt: hai vùng chọn riêng được trên cùng một khối', async () => {
  const [b] = await all(box), top = pickF(b, faceBy(b, 2, 1));
  const step = cutter => ({ id: 'c', type: 'splitFace', name: 'Chia mặt', bodyId: 'a', ...top, cutter });
  for (const [cutter, areas] of [[{ path: [[-20, 3], [20, 3]] }, [140, 260]], [wave, [200, 200]], [{ outline: { kind: 'circle', points: [[0, 0], [5, 0]] } }, [Math.PI * 25, 400 - Math.PI * 25]]]) {
    const [r, ...none] = await all(box, step(cutter));
    assert.equal(none.length, 0); near(r.volumeMm3, 8000, 1e-3); assert.equal(r.faces.length, b.faces.length + 1);
    const tops = r.faces.filter(f => f.planeFrame?.normal[2] > .99).map(f => f.areaMm2).sort((x, y) => x - y);
    assert.equal(tops.length, 2); near(tops[0], areas[0], .05); near(tops[1], areas[1], .05);
  }
  // Vùng vừa chia dùng được như một mặt thường: kéo riêng vùng tròn lên 5 mm.
  const round = step({ outline: { kind: 'circle', points: [[0, 0], [5, 0]] } }), [r] = await all(box, round);
  const disc = r.faces.findIndex(f => f.planeFrame?.normal[2] > .99 && f.areaMm2 < 100);
  const [pulled] = await all(box, round, { id: 'p', type: 'offsetFace', name: 'Kéo', bodyId: 'a', ...pickF(r, disc), value: 5 });
  near(pulled.volumeMm3, 8000 + Math.PI * 125, .01);
  await assert.rejects(all(box, step({ path: [[-5, 0], [5, 0]] })), /chưa chia được/);
  await assert.rejects(all(box, step({ path: [[40, 0], [40, 5]] })), /chưa chia được/);
});

test('Chia khối bằng đường cong và bằng mặt cong của khối khác, giữ tổng thể tích', async () => {
  const byWave = await all(box, { id: 'c', type: 'splitBy', name: 'Chia', bodyId: 'a', cutter: wave });
  assert.equal(byWave.length, 2); near(sum(byWave), 8000, 1e-2); assert.ok(byWave.every(b => b.volumeMm3 > 100));
  const pin = solid('t', 'cylinder', [16, 16, 40], [10, 0, -10]), tool = (await all(pin))[0], side = tool.faces.findIndex(f => f.surfaceType === 'cylinder');
  const step = { id: 'c', type: 'splitBy', name: 'Chia', bodyId: 'a', tool: { bodyId: 't', ...pickF(tool, side) } };
  const parts = (await all(box, pin, step)).filter(b => b.bodyId !== 't');
  assert.equal(parts.length, 2); near(sum(parts), 8000, 1e-2); near(Math.min(...parts.map(b => b.volumeMm3)), Math.PI * 64 / 2 * 20, .01);
  assert.deepEqual(readsOf(step).sort(), ['a', 't']);
  await assert.rejects(all(box, solid('t', 'cylinder', [16, 16, 40], [90, 0, 0]), { ...step, tool: { bodyId: 't', index: side } }), /chưa cắt ngang/);
  // Bộ nhớ đệm: dùng lại bước chia không để sót khối gốc; đổi khối công cụ thì tính lại.
  const cache = new ReplayCache(), run = steps => replay(kernel, steps, cache);
  const first = await run([box, pin, step]), again = await run([box, pin, step]);
  assert.deepEqual(again.map(b => b.bodyId).sort(), first.map(b => b.bodyId).sort()); near(sum(again), sum(first), 1e-6);
  const moved = await run([box, { ...pin, position: [8, 0, -10] }, { ...step, tool: { bodyId: 't', index: side } }]);
  assert.ok(Math.abs(Math.min(...moved.filter(b => b.bodyId !== 't').map(b => b.volumeMm3)) - Math.PI * 640) > 50);
});

test('Thay mặt: kéo dài, cắt gọn, mặt nghiêng cắt chéo và mặt cong', async () => {
  const [b] = await all(box), top = pickF(b, faceBy(b, 2, 1));
  const replace = async (other, find) => {
    const t = (await all(other))[0], index = t.faces.findIndex(find);
    const step = { id: 'r', type: 'replaceFace', name: 'Thay mặt', bodyId: 'a', ...top, toFace: { bodyId: other.id, ...pickF(t, index) } };
    return (await all(box, other, step)).find(x => x.bodyId === 'a');
  };
  const up = f => f.planeFrame?.normal[2] > .99;
  near((await replace(solid('t', 'box', [5, 5, 30], [50, 0, 0]), up)).volumeMm3, 12000, 1e-3);
  near((await replace(solid('t', 'box', [5, 5, 12], [50, 0, 0]), up)).volumeMm3, 4800, 1e-3);
  // Mặt nghiêng 30° đi qua độ cao tùy vị trí: thể tích bằng diện tích đáy nhân độ cao tại tâm.
  const tilt = solid('t', 'box', [10, 10, 25], [0, 0, 0], [0, 30, 0]), r = await replace(tilt, f => f.planeFrame && Math.abs(f.planeFrame.normal[2] - Math.cos(Math.PI / 6)) < 1e-6);
  near(r.volumeMm3, 400 * 25 / Math.cos(Math.PI / 6), .01);
  assert.ok(r.faces.some(f => f.planeFrame && Math.abs(Math.abs(f.planeFrame.normal[0]) - .5) < 1e-6));
  // Mặt trụ nằm ngang bán kính 40, trục ở Z = 70: khối được kéo lên chạm mặt dưới của trụ.
  const curved = await replace(solid('t', 'cylinder', [80, 80, 60], [-30, 0, 70], [0, 90, 0]), f => f.surfaceType === 'cylinder');
  let want = 0; for (let i = 0; i < 2000; i++) { const y = -10 + (i + .5) / 100; want += (70 - Math.sqrt(1600 - y * y)) * 20 / 100; }
  near(curved.volumeMm3, want, .05); assert.ok(curved.faces.some(f => f.surfaceType === 'cylinder'));
  await assert.rejects(replace(solid('t', 'box', [5, 5, 30], [50, 0, 0]), f => f.planeFrame?.normal[0] > .99), /vuông góc/);
});

test('Chữ 3D: đủ dấu tiếng Việt, giữ lỗ trong ký tự, hợp và khắc', async () => {
  for (const c of 'ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ') assert.ok(glyphs[c] && glyphs[c.toUpperCase()], c);
  assert.equal(textRegions('o', 10)[0].holes.length, 1); assert.equal(textRegions('B', 10)[0].holes.length, 2);
  assert.equal(textRegions('ộ', 10).length, 3, 'thân chữ, dấu mũ và dấu nặng');
  const h = textRegions('H', 10).flatMap(regionOutline).map(p => p[1]); near(Math.max(...h) - Math.min(...h), 10, .3);
  assert.deepEqual(textRegions('ệ', 5), textRegions('ệ', 5), 'dấu tổ hợp được chuẩn hóa');
  assert.throws(() => textRegions('漢', 5), /chưa có ký tự/); assert.throws(() => textRegions('  ', 5), /Hãy nhập/);
  const step = { id: 'w', type: 'text', name: 'Chữ', text: 'Đồ gỗ Việt', size: 10, value: 3, at: [0, 0] };
  const [word, ...none] = await all(step);
  assert.equal(none.length, 0); near(word.boundingBox.max[2] - word.boundingBox.min[2], 3, 1e-3);
  // Thể tích bằng diện tích mặt đáy nhân chiều dày, và mặt đáy nhỏ hơn biên ngoài vì có lỗ.
  const base = word.faces.filter(f => f.planeFrame?.normal[2] < -.99).reduce((s, f) => s + f.areaMm2, 0); near(word.volumeMm3, base * 3, .01);
  const [o] = await all({ ...step, text: 'o' }), ring = regionOutline(textRegions('o', 10)[0]);
  const full = Math.abs(ring.reduce((s, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return s + x * v - u * y; }, 0)) / 2 * 3;
  assert.ok(o.volumeMm3 < full * .7, 'lỗ của chữ o được giữ');
  near((await all(withParams({ ...step, text: 'o' }, { size: 20 })))[0].volumeMm3, o.volumeMm3 * 4, .01);
  const plate = solid('a', 'box', [80, 30, 5]), put = { ...step, at: [-35, -4], target: 'a' };
  const [raised] = await all(plate, { ...put, mode: 'union', z: 5 }), [carved] = await all(plate, { ...put, mode: 'subtract', z: 5, value: -2 });
  near(raised.volumeMm3, 12000 + word.volumeMm3, .05); near(carved.volumeMm3, 12000 - word.volumeMm3 * 2 / 3, .05);
});

test('Lưu và mở lại các bước chia, thay mặt, chữ', () => {
  const other = solid('t', 'cylinder', [16, 16, 40]), steps = [box, other,
    { id: 'c', type: 'splitFace', name: 'Chia mặt', bodyId: 'a', index: 1, more: [{ index: 2 }], cutter: wave },
    { id: 'r', type: 'replaceFace', name: 'Thay', bodyId: 'a', index: 1, toFace: { bodyId: 't', index: 0 } },
    { id: 'w', type: 'text', name: 'Chữ', text: 'Đồ gỗ\nViệt', size: 10, value: -3, at: [1, 2], z: 4 },
    { id: 's', type: 'splitBy', name: 'Chia', bodyId: 'a', tool: { bodyId: 't', index: 0 } },
    { id: 'q', type: 'splitBy', name: 'Chia tiếp', bodyId: 's:body:1', cutter: { outline: { kind: 'circle', points: [[0, 0], [5, 0]] } } }];
  const open = list => parseMy3dFile(serializeCadDocument({ name: 'Chia', unit: 'mm', steps: list, bodies: [] })), doc = open(steps);
  assert.ok(doc.ok, doc.error);
  const strip = v => JSON.parse(JSON.stringify(v));
  for (let i = 2; i < steps.length; i++) assert.deepEqual(strip(doc.document.steps[i]), steps[i]);
  assert.throws(() => open([box, { ...steps[5], tool: { bodyId: 'a', index: 0 } }]), /chính vật thể/);
  assert.throws(() => open([box, { ...steps[2], cutter: { path: [[0, 0]] } }]), /Nét chia/);
});
