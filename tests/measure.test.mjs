import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { OcctAdapter } from '../src/kernel/OcctAdapter.ts';
import { replay } from '../src/kernel/replay.ts';
import { areaText, itemText, labelPoint, lengthText, locate, mainKey, measure, measureRef, pinText, sanitizePins, totals, volumeText } from '../src/measure.ts';
import { placeApart } from '../src/dimLabels.ts';
import { sanitizeItems } from '../src/itemState.ts';

const wasm = await readFile(new URL('../node_modules/occt-wasm/dist/occt-wasm.wasm', import.meta.url));
const kernel = new OcctAdapter({ wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
after(() => kernel.dispose());
const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const prim = (id, kind, size, position = [0, 0, 0], rotationDeg = [0, 0, 0]) => ({ id, type: 'primitive', name: id, suppressed: false, kind, width: size[0], depth: size[1], height: size[2], position, rotationDeg, outputBodyId: id });
const build = async steps => { await kernel.initialize(); return replay(kernel, steps); };
const entity = (b, r) => ({ bodyId: b.bodyId, kind: r.kind, entityId: r.kind === 'face' ? b.faces[r.index].faceId : r.kind === 'edge' ? b.edges[r.index].edgeId : r.kind === 'vertex' ? b.vertices[r.index].vertexId : b.bodyId });
const gapOf = async (bodies, a, b) => (await kernel.measureExact(...[a, b].map(r => entity(bodies.find(x => x.bodyId === r.bodyId), r)))).distanceMm;
const take = async (bodies, a, b) => Object.fromEntries(measure(bodies, a, b, b ? await gapOf(bodies, a, b) : undefined).map(i => [i.key, i]));
const face = (b, n) => measureRef(b, 'face', b.faces.findIndex(f => f.planeFrame && f.planeFrame.normal.every((v, i) => Math.abs(v - n[i]) < 1e-6)));
const edgeAlong = (b, axis) => measureRef(b, 'edge', b.edges.findIndex(e => e.curveType === 'line' && [0, 1, 2].every(i => i === axis || Math.abs(e.points[i] - e.points[e.points.length - 3 + i]) < 1e-6)));
const vertexAt = (b, p) => measureRef(b, 'vertex', b.vertices.findIndex(v => v.position.every((x, i) => Math.abs(x - p[i]) < 1e-6)));

test('hai điểm của tam giác 3, 4 cách nhau 5 mm; hai mặt song song đo đúng khoảng vuông góc', async () => {
  const bodies = await build([prim('a', 'box', [3, 4, 10])]), [b] = bodies;
  const m = await take(bodies, vertexAt(b, [-1.5, -2, 0]), vertexAt(b, [1.5, 2, 0]));
  near(m.gap.value, 5); near(m.delta0.value, 3); near(m.delta1.value, 4); near(m.delta2.value, 0);
  const f = await take(bodies, face(b, [0, 0, -1]), face(b, [0, 0, 1]));
  near(f.normal.value, 10); near(f.angle.value, 0); near(f.normal.line[1][2] - f.normal.line[0][2], 10);
  assert.equal(mainKey(Object.values(f)), 'normal');
  near((await take(bodies, face(b, [1, 0, 0]), face(b, [0, 1, 0]))).angle.value, 90);
  near((await take(bodies, edgeAlong(b, 0), edgeAlong(b, 2))).angle.value, 90);
  near((await take(bodies, edgeAlong(b, 2), face(b, [0, 0, 1]))).angle.value, 90);
  near((await take(bodies, edgeAlong(b, 0), face(b, [0, 0, 1]))).angle.value, 0);
});

test('khe hở nhỏ nhất giữa hai khối, bằng 0 khi chạm; tổng thể tích và hộp bao nhóm', async () => {
  for (const gap of [2.5, 0]) {
    const bodies = await build([prim('a', 'box', [10, 10, 10]), prim('b', 'cylinder', [6, 6, 8], [8 + gap, 0, 0])]);
    const m = await take(bodies, measureRef(bodies[0], 'body', -1), measureRef(bodies[1], 'body', -1));
    near(m.gap.value, gap);
    const t = totals(bodies);
    near(t.volumeMm3, 1000 + Math.PI * 9 * 8, 1e-2); near(t.boundingBox.max[0] - t.boundingBox.min[0], 16 + gap, 2e-3);
  }
});

test('mặt nghiêng, tâm hai lỗ, bán kính và đường kính', async () => {
  const tilt = await build([prim('a', 'box', [10, 10, 10]), prim('b', 'box', [10, 10, 10], [40, 0, 0], [0, 30, 0])]);
  const slanted = measureRef(tilt[1], 'face', tilt[1].faces.findIndex(f => Math.abs(f.planeFrame.normal[2] - Math.cos(Math.PI / 6)) < 1e-6));
  const a = await take(tilt, face(tilt[0], [0, 0, 1]), slanted);
  near(a.angle.value, 30); near(a.angle2.value, 150);
  const drill = (id, x) => ({ id, type: 'boolean', name: id, suppressed: false, operation: 'subtract', targetBodyId: 'a', toolBodyIds: [x], keepOriginals: false });
  const bodies = await build([prim('a', 'box', [60, 30, 5]), prim('c', 'cylinder', [10, 10, 20], [-15, 3, -5]), prim('d', 'cylinder', [10, 10, 20], [9, -4, -5]), drill('m', 'c'), drill('n', 'd')]);
  const b = bodies.find(x => x.faces.some(f => f.surfaceType === 'cylinder'));
  const top = b.edges.map((e, i) => [e, i]).filter(([e]) => e.circle && Math.abs(e.circle.center[2] - 5) < 1e-6).map(([, i]) => measureRef(b, 'edge', i));
  assert.equal(top.length, 2);
  const c = await take(bodies, ...top);
  near(c.centers.value, 25); near(c.gap.value, 15, 1e-3);
  const one = await take(bodies, top[0]);
  near(one.radius.value, 5); assert.equal(pinText(one.radius, 'mm'), 'R5 mm'); assert.equal(pinText(one.diameter, 'mm'), 'Ø10 mm');
  const walls = b.faces.map((f, i) => [f, i]).filter(([f]) => f.surfaceType === 'cylinder').map(([, i]) => measureRef(b, 'face', i));
  near((await take(bodies, ...walls)).centers.value, 25);
  labelPoint(bodies, c.centers, ...top).forEach((v, i) => near(v, [-3, -.5, 5][i]));
});

test('đổi đơn vị chỉ đổi chữ hiển thị', () => {
  assert.equal(lengthText(25.4, 'in'), '1 in'); assert.equal(lengthText(25.4, 'mm'), '25,4 mm'); assert.equal(lengthText(25.4, 'cm'), '2,54 cm');
  assert.equal(lengthText(304.8, 'ft'), '1 ft'); assert.equal(lengthText(1234.5, 'm'), '1,2345 m'); assert.equal(lengthText(-1e-9, 'mm'), '0 mm');
  assert.equal(areaText(645.16, 'in'), '1 in²'); assert.equal(volumeText(24000, 'cm'), '24 cm³'); assert.equal(volumeText(24000, 'm'), '0,000024 m³'); assert.equal(volumeText(1234567.891, 'mm'), '1234567,891 mm³');
  assert.equal(itemText({ unit: 'angle', value: 30.00001 }, 'ft'), '30°');
});

test('số đo ghim theo mô hình sau khi sửa, báo mất khi đối tượng không còn, lưu cùng dự án', async () => {
  const before = await build([prim('a', 'box', [20, 10, 8])]), b = before[0];
  const pin = { id: 'g1', key: 'normal', a: face(b, [-1, 0, 0]), b: face(b, [1, 0, 0]) };
  const items = sanitizeItems(JSON.parse(JSON.stringify({ bodies: {}, groups: [], pins: [pin, { id: 'x', key: 'gap', a: { bodyId: 'a', kind: 'sai', index: 0 } }, { ...pin }] })));
  assert.deepEqual(items.pins, JSON.parse(JSON.stringify([pin])));
  const later = await build([prim('a', 'box', [35, 10, 8], [100, 0, 0])]);
  near((await take(later, items.pins[0].a, items.pins[0].b)).normal.value, 35);
  const round = await build([prim('a', 'cylinder', [20, 20, 8])]);
  assert.equal(locate(round, pin.b), null);
  assert.throws(() => measure(round, pin.a, pin.b, 0), /chọn lại/);
  assert.deepEqual(sanitizePins('sai'), []);
});

test('mặt cắt ống chỉ tô vành vật liệu, khối không bị cắt thì bỏ qua', async () => {
  await build([prim('a', 'cylinder', [20, 20, 30]), prim('b', 'cylinder', [12, 12, 50], [0, 0, -5]), { id: 'm', type: 'boolean', name: 'm', suppressed: false, operation: 'subtract', targetBodyId: 'a', toolBodyIds: ['b'], keepOriginals: false }, prim('c', 'box', [10, 10, 10], [50, 0, 0])]).then(bodies => {
    const ids = bodies.map(b => b.bodyId), across = kernel.sectionCaps(ids, [0, 0, 15], [0, 0, 1]);
    assert.equal(across.length, 1); near(across[0].areaMm2, Math.PI * (100 - 36), 1e-2);
    const { positions: p, indices: t } = across[0];
    for (let i = 0; i < t.length; i += 3) { const c = [0, 1].map(k => (p[3 * t[i] + k] + p[3 * t[i + 1] + k] + p[3 * t[i + 2] + k]) / 3); assert.ok(Math.hypot(...c) > 5.5); }
    const along = kernel.sectionCaps(ids, [0, 0, 0], [0, 1, 0]);
    assert.equal(along.length, 2); near(along.find(c => c.bodyId !== 'c').areaMm2, 8 * 30, 1e-2);
    assert.deepEqual(kernel.sectionCaps(ids, [0, 0, 99], [0, 0, 1]), []);
  });
});

test('nhãn số đo chồng nhau được đẩy xuống, nhãn ở xa giữ nguyên chỗ', () => {
  const placed = [{ p: [100, 100], width: 80 }, { p: [110, 124], width: 80 }];
  assert.deepEqual(placeApart([120, 105], 80, placed), [120, 148]);
  assert.deepEqual(placeApart([300, 100], 80, placed), [300, 100]);
});
