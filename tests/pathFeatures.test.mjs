import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { OcctAdapter } from '../src/kernel/OcctAdapter.ts';
import { replay } from '../src/kernel/replay.ts';
import { parseMy3dFile, serializeCadDocument } from '../src/cadFile.ts';
import { paramsOf, withParams, readsOf } from '../src/historyOps.ts';
import { targetSignature } from '../src/topoRef.ts';
import { repairReference } from '../src/repairReference.ts';
import { routeOf } from '../src/sweepPath.ts';

let kernel;
before(async () => {
  const bytes = await readFile('assets/kernel/occt-wasm.wasm');
  kernel = new OcctAdapter({ wasm: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
  await kernel.initialize();
});
after(() => kernel.dispose());
const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} khác ${b}`);
const rel = (a, b, r) => near(a, b, Math.abs(b) * r);
const box = (size = [20, 20, 20]) => ({ id: 'a', type: 'primitive', name: 'Hộp', suppressed: false, kind: 'box', width: size[0], depth: size[1], height: size[2], position: [0, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: 'a' });
const cylinder = (d, h) => ({ ...box([d, d, h]), kind: 'cylinder', name: 'Trụ' });
const all = (...steps) => replay(kernel, steps);
const run = async (...steps) => (await all(...steps)).at(-1);
const disc = r => ({ kind: 'circle', points: [[0, 0], [r, 0]] });
const rect = (x, y, u, v) => ({ kind: 'rectangle', points: [[x, y], [u, v]] });
const pickE = (b, i) => ({ index: i, ref: targetSignature(b, 'edge', i) });
const size = b => b.boundingBox.max.map((v, i) => v - b.boundingBox.min[i]);

test('Quét qua cung tròn chính xác và qua đường cong trơn', async () => {
  const route = routeOf({ id: 'c', kind: 'arcCenter', points: [[30, 0], [0, 0]], params: { sweepDeg: -90 } });
  assert.equal(route.curve, 'arc'); assert.equal(route.path.length, 3);
  const arc = await run({ id: 's', type: 'sweep', name: 'Quét', outline: disc(3), path: route.path, curve: 'arc' });
  near(arc.volumeMm3, Math.PI * 9 * Math.PI / 2 * 30);
  assert.ok(arc.faces.some(f => f.surfaceType === 'torus'), 'mặt quét qua cung là mặt xuyến, không phải các đoạn gãy');
  const wave = routeOf({ id: 'w', kind: 'spline', points: [[0, 0], [10, 20], [-5, 40], [0, 60]] });
  assert.equal(wave.curve, 'spline'); assert.ok(wave.path.length <= 64);
  const sp = await run({ id: 's', type: 'sweep', name: 'Quét', outline: disc(2), path: wave.path, curve: 'spline' });
  assert.equal(sp.faces.length, 3, 'một mặt ống và hai nắp');
  const length = wave.path.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - wave.path[i][0], p[1] - wave.path[i][1]), 0);
  rel(sp.volumeMm3, Math.PI * 4 * length, 2e-3);
  assert.equal(routeOf({ id: 'o', kind: 'arcCenter', points: [[0, 0], [5, 0]], params: { sweepDeg: 360 } }), null);
  assert.equal(routeOf({ id: 'p', kind: 'polyline', points: [[0, 0], [0, 5], [5, 9]] }).curve, undefined);
});

test('Quét theo chuỗi cạnh vật thể: không phụ thuộc thứ tự chọn, báo khi đứt hoặc rẽ nhánh', async () => {
  const b = await run(box());
  const at = (i, k) => Array.from(b.edges[i].points.slice(k === 0 ? 0 : -3)).slice(0, 3);
  const edge = (p, q) => b.edges.findIndex((_, i) => { const e = [at(i, 0), at(i, 1)]; return [p, q].every(v => e.some(w => Math.hypot(...w.map((n, j) => n - v[j])) < 1e-6)); });
  const A = [-10, -10, 20], B = [10, -10, 20], C = [10, 10, 20], D = [-10, 10, 20], under = [10, -10, 0];
  const chain = [edge(A, B), edge(B, C), edge(C, D)], step = items => ({ id: 's', type: 'sweep', name: 'Gờ', outline: rect(-1, -1, 1, 1), path: [], edges: { bodyId: 'a', items: items.map(i => pickE(b, i)) } });
  for (const order of [chain, [chain[2], chain[0], chain[1]]]) near((await run(box(), step(order))).volumeMm3, 4 * 60, 1e-3);
  near((await run(box(), step([chain[0]]))).volumeMm3, 4 * 20);
  await assert.rejects(run(box(), step([chain[0], chain[2]])), /bị đứt/);
  await assert.rejects(run(box(), step([chain[0], chain[1], edge(B, under)])), /rẽ nhánh/);
  // Cắt rãnh dọc theo cạnh của chính vật thể, đổi kích thước hộp thì rãnh dài theo.
  const groove = { ...step([chain[0]]), outline: disc(2), mode: 'subtract', target: 'a' };
  near((await run(box(), groove)).volumeMm3, 8000 - Math.PI * 20, 1e-3);
  near((await run(box([40, 20, 20]), groove)).volumeMm3, 16000 - Math.PI * 40, 1e-3);
  assert.deepEqual(readsOf(step(chain)), ['a']);
  // Cạnh bị mất sau khi bước trước thay đổi: báo đúng cạnh thứ hai và chọn lại được.
  const broken = step(chain); broken.edges.items[1] = { ...broken.edges.items[1], index: 99 };
  await assert.rejects(run(box(), broken), e => e.lost && e.slot === 1);
  const fixed = repairReference(broken, 1, { bodyId: 'a', edge: chain[1], face: -1, length: 0, area: 0, edgeRef: targetSignature(b, 'edge', chain[1]) });
  near((await run(box(), fixed)).volumeMm3, 240, 1e-3);
});

test('Quét kín theo mép trên đã bo tròn', async () => {
  const b = await run(box()), vert = b.edges.flatMap((e, i) => Math.abs(e.points.at(-1) - e.points[2]) > 1 ? [i] : []);
  const round = { id: 'f', type: 'fillet', name: 'Bo', bodyId: 'a', index: vert[0], more: vert.slice(1).map(index => ({ index })), value: 4 };
  const r = await run(box(), round), top = r.edges.findIndex(e => e.curveType === 'line' && e.points[2] > 19.9 && e.points.at(-1) > 19.9);
  const items = kernel.tangentChain('a', top).map(i => pickE(r, i));
  const ring = await run(box(), round, { id: 's', type: 'sweep', name: 'Gờ', outline: disc(1), path: [], edges: { bodyId: 'a', items } });
  rel(ring.volumeMm3, Math.PI * (4 * 12 + 2 * Math.PI * 4), 1e-4);
});

test('Quay xoắn ốc đúng chiều cao, thể tích, chiều xoắn và mặt phẳng tùy chỉnh', async () => {
  const step = { id: 'x', type: 'helix', name: 'Lò xo', outline: { kind: 'circle', points: [[10, 0], [11.5, 0]] }, pitch: 5, turns: 4 };
  const length = Math.hypot(2 * Math.PI * 10, 5) * 4;
  const right = await run(step);
  // Nhân giữ biên dạng đứng thẳng, nên thể tích là diện tích nhân quãng đường quay 2πR mỗi vòng.
  rel(right.volumeMm3, Math.PI * 1.5 ** 2 * 2 * Math.PI * 10 * 4, 1e-3); assert.ok(length > 2 * Math.PI * 40);
  near(size(right)[2], 23, 1e-3); near(size(right)[0], 23, 0.02);
  // Sau một phần tư vòng, xoắn phải đi về phía +Y, xoắn trái về phía −Y.
  const quarter = b => { let y = 0; for (let i = 0; i < b.positions.length; i += 3) { const [px, py, pz] = b.positions.slice(i, i + 3); if (Math.abs(px) < 2 && pz < 2.7 && pz > -0.5) y += py; } return Math.sign(y); };
  const left = await run({ ...step, left: true });
  near(left.volumeMm3, right.volumeMm3, 1e-3); assert.equal(quarter(right), 1); assert.equal(quarter(left), -1);
  near((await run(withParams(step, { pitch: 8, turns: 2.5 }))).boundingBox.max[2], 21.5, 1e-3);
  const tilted = await run({ ...step, plane: { origin: [100, 0, 0], normal: [0, 0, 1], xAxis: [1, 0, 0] } });
  near(size(tilted)[1], 23, 1e-3); near(tilted.volumeMm3, right.volumeMm3, 1e-2);
  await assert.rejects(run({ ...step, pitch: 2 }), /chồng lên nhau/);
  await assert.rejects(run({ ...step, outline: disc(2) }), /X dương/);
});

test('Ren ngoài và ren trong: số vòng theo bước, hai chiều xoắn, hai đầu, giới hạn', async () => {
  const shaft = cylinder(20, 30), b = await run(shaft), side = b.faces.findIndex(f => f.surfaceType === 'cylinder');
  const step = { id: 't', type: 'thread', name: 'Ren', bodyId: 'a', index: side, ref: targetSignature(b, 'face', side), value: 10, pitch: 2.5, depth: 1.5 };
  const threaded = await run(shaft, step), cut = b.volumeMm3 - threaded.volumeMm3;
  // Rãnh hình thang: miệng 7/8 bước, đáy hẹp lại theo góc 60°, chạy 4 vòng trong thân trụ.
  const mouth = 2.5 * 7 / 8, root = mouth - 2 * 1.5 * Math.tan(Math.PI / 6);
  rel(cut, (mouth + root) / 2 * 1.5 * 2 * Math.PI * 9.414 * 4, 0.002);
  near(size(threaded)[0], 20, 1e-2); near(size(threaded)[2], 30, 1e-3);
  const twice = b.volumeMm3 - (await run(shaft, withParams(step, { value: 20 }))).volumeMm3;
  rel(twice / cut, 2, 0.005);
  // Đầu ren: mặc định ở đầu trên, flip chuyển xuống đầu dưới.
  const centre = m => { let z = 0, n = 0; for (let i = 0; i < m.positions.length; i += 3) if (Math.hypot(m.positions[i], m.positions[i + 1]) < 9.5 && m.positions[i + 2] > .01 && m.positions[i + 2] < 29.99) { z += m.positions[i + 2]; n++; } return z / n; };
  assert.ok(centre(threaded) > 18); assert.ok(centre(await run(shaft, { ...step, flip: true })) < 12);
  rel(b.volumeMm3 - (await run(shaft, { ...step, left: true })).volumeMm3, cut, 1e-3);
  assert.equal((await run(shaft, { ...step, value: 500 })).bodyId, 'a');
  await assert.rejects(run(shaft, { ...step, depth: 2.4 }), /quá sâu/);
  await assert.rejects(run(shaft, { ...step, value: 30, pitch: .3, depth: .1 }), /60 vòng/);
  await assert.rejects(run(shaft, { ...step, index: b.faces.findIndex(f => f.planeFrame), ref: undefined }), /mặt trụ/);
  // Ren trong lỗ ăn ra ngoài, không thu nhỏ lỗ.
  const bore = { id: 'h', type: 'extrude', name: 'Khoét', kind: 'circle', points: [[0, 0], [5, 0]], value: 1, mode: 'subtract', target: 'a', through: true };
  const tube = await run(shaft, bore), wall = tube.faces.findIndex(f => f.surfaceType === 'cylinder' && Math.abs(f.radiusMm - 5) < 1e-6);
  const inner = await run(shaft, bore, { ...step, index: wall, ref: undefined, value: 100 });
  const lost = tube.volumeMm3 - inner.volumeMm3; rel(lost, (mouth + root) / 2 * 1.5 * 2 * Math.PI * 5.586 * 12, 0.002);
  // Trục bậc: ren trọn phần trụ nhỏ không được ăn vào vai trục.
  const neck = { id: 'n', type: 'extrude', name: 'Ngõng', kind: 'circle', points: [[0, 0], [5, 0]], value: 45, mode: 'union', target: 'a' };
  const stepped = await run(shaft, neck), small = stepped.faces.findIndex(f => f.surfaceType === 'cylinder' && Math.abs(f.radiusMm - 5) < 1e-6);
  const bolt = await run(shaft, neck, { ...step, index: small, ref: undefined, value: 100, depth: 1 });
  let deep = 0; for (let i = 0; i < bolt.positions.length; i += 3) if (bolt.positions[i + 2] < 29.99 && bolt.positions[i + 2] > .01 && Math.hypot(bolt.positions[i], bolt.positions[i + 1]) < 9.9) deep++;
  assert.equal(deep, 0); assert.ok(bolt.volumeMm3 < stepped.volumeMm3 - 100);
});

test('Nối mặt cắt nghiêng và lưu đủ các bước mới trong tệp', async () => {
  const tilted = { origin: [10, 0, 20], normal: [Math.SQRT1_2, 0, Math.SQRT1_2], xAxis: [Math.SQRT1_2, 0, -Math.SQRT1_2] };
  const loft = { id: 'l', type: 'loft', name: 'Nối', ruled: false, sections: [{ outline: disc(5), z: 0 }, { outline: disc(5), z: 0, plane: tilted }] };
  const body = await run(loft);
  assert.ok(body.faces.some(f => f.planeFrame && Math.abs(f.planeFrame.normal[0] - Math.SQRT1_2) < 1e-6), 'nắp cuối nằm đúng mặt nghiêng');
  assert.ok(body.volumeMm3 > 1400 && body.volumeMm3 < 1900);
  assert.equal(paramsOf(loft).filter(p => p.path.endsWith('.z')).length, 1);
  await assert.rejects(run({ ...loft, sections: [{ outline: disc(5), z: 5 }, { outline: disc(5), z: 5 }] }), /tăng dần/);
  const steps = [cylinder(20, 30), loft,
    { id: 's', type: 'sweep', name: 'Cung', outline: disc(1), path: [[0, 0], [3, 7], [10, 10]], curve: 'arc' },
    { id: 'g', type: 'sweep', name: 'Gờ', outline: disc(1), path: [], edges: { bodyId: 'a', items: [{ index: 0 }] } },
    { id: 'x', type: 'helix', name: 'Xoắn', outline: rect(8, -1, 10, 1), pitch: 4, turns: 2, left: true },
    { id: 't', type: 'thread', name: 'Ren', bodyId: 'a', index: 0, value: 10, pitch: 2, depth: 1, flip: true }];
  const doc = parseMy3dFile(serializeCadDocument({ name: 'Đường dẫn', unit: 'mm', steps, bodies: [] }));
  assert.ok(doc.ok, doc.error);
  const back = doc.document.steps;
  assert.deepEqual(back[2].curve, 'arc'); assert.deepEqual(back[3].edges, steps[3].edges); assert.deepEqual(back[4], steps[4]); assert.deepEqual(back[5], steps[5]);
  near(back[1].sections[1].plane.normal[0], Math.SQRT1_2, 1e-12);
});
