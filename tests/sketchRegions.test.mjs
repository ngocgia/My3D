import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { workerSource } from '../src/kernel/workerSource.ts';
import { addStroke, emptyDraft } from '../src/sketchDoc.ts';
import { regionAt, regionData, regionsOf } from '../src/sketchRegions.ts';
import { profileFromRegion } from '../src/profiles.ts';
import { sanitizeStep } from '../src/cadFile.ts';

const near = (a, b, eps) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const draftOf = (...strokes) => strokes.reduce((d, s) => addStroke(d, s), emptyDraft());

function kernel(t) {
  const w = new Worker(`
  const {parentPort}=require('node:worker_threads');
  globalThis.self=globalThis;globalThis.location={href:'blob:null/my3d'};globalThis.WorkerGlobalScope=Object;
  globalThis.postMessage=(v,b)=>parentPort.postMessage(v,b);globalThis.process=undefined;
  ${workerSource}
  parentPort.on('message',data=>globalThis.onmessage({data}));`, { eval: true });
  t.after(() => w.terminate());
  let id = 0;
  const send = m => new Promise((resolve, reject) => {
    w.once('message', v => v.ok ? resolve(v.data) : reject(Error(v.error)));
    w.postMessage({ ...m, id: ++id });
  });
  return { send, call: (method, ...args) => send({ type: 'call', method, args }) };
}

test('bốn đoạn rời ghép thành một vùng kín; nét dựng phụ không chia vùng', () => {
  const d = draftOf(
    { id: 'a', kind: 'line', points: [[0, 0], [20, 0]] }, { id: 'b', kind: 'line', points: [[20, 0], [20, 10]] },
    { id: 'c', kind: 'line', points: [[20, 10], [0, 10]] }, { id: 'd', kind: 'line', points: [[0, 10], [0, 0]] });
  const r = regionsOf(d);
  assert.equal(r.length, 1);
  near(r[0].areaMm2, 200, 1e-6);
  const split = addStroke(d, { id: 'e', kind: 'line', points: [[10, 0], [10, 10]] });
  assert.equal(regionsOf(split).length, 2);
  assert.equal(regionsOf(addStroke(d, { id: 'e', kind: 'line', points: [[10, 0], [10, 10]], construction: true })).length, 1);
  // Chạm từng nửa chọn đúng vùng.
  const halves = regionsOf(split);
  assert.notEqual(regionAt(halves, [5, 5]).key, regionAt(halves, [15, 5]).key);
  assert.equal(regionAt(halves, [30, 5]), null);
});

test('hai vòng tròn đồng tâm cho vành khuyên có lỗ và đĩa bên trong; dữ liệu vùng lưu được', () => {
  const d = draftOf({ id: 'o', kind: 'circle', points: [[0, 0], [10, 0]] }, { id: 'i', kind: 'circle', points: [[0, 0], [4, 0]] });
  const r = regionsOf(d);
  assert.equal(r.length, 2);
  const ring = regionAt(r, [7, 0]), disk = regionAt(r, [0, 1]);
  assert.equal(ring.holes.length, 1);
  assert.deepEqual(ring.oval, { cx: 0, cy: 0, rx: 10, ry: 10 });
  assert.deepEqual(disk.oval, { cx: 0, cy: 0, rx: 4, ry: 4 });
  near(ring.areaMm2, Math.PI * 84, 2);
  const step = sanitizeStep({ id: 'dun', name: 'Đùn', type: 'extrude', points: [], value: 5, regions: [regionData(ring)], extra: 1 });
  assert.equal(step.regions.length, 1);
  assert.equal(step.extra, undefined);
  assert.throws(() => sanitizeStep({ id: 'dun', name: 'Đùn', type: 'extrude', points: [], value: 5, regions: [{ outer: [[0, 0], [1, 1]] }] }), /Biên vùng kín/);
  assert.throws(() => profileFromRegion({ outer: [[0, 0], [10, 0], [10, 10]], holes: [[[0, 0], [10, 0], [10, 10]]] }, 'x'), /diện tích bằng 0/);
});

test('đùn vành khuyên thành ống rỗng đúng thể tích và đùn hai vùng một lần', async t => {
  const k = kernel(t);
  const wasm = await readFile('assets/kernel/occt-wasm.wasm');
  await k.send({ type: 'init', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
  const d = draftOf({ id: 'o', kind: 'circle', points: [[0, 0], [10, 0]] }, { id: 'i', kind: 'circle', points: [[0, 0], [4, 0]] });
  const ring = regionAt(regionsOf(d), [7, 0]);
  const [tube] = await k.call('replay', [{ id: 'ong', name: 'Ống', type: 'extrude', points: [], value: 20, z: 0, regions: [regionData(ring)] }]);
  // Lỗ là đa giác 48 cạnh nội tiếp nên thể tích lớn hơn ống tròn lý tưởng một chút.
  const hole = 48 / 2 * 16 * Math.sin(2 * Math.PI / 48);
  near(tube.volumeMm3, (Math.PI * 100 - hole) * 20, 1e-3 * tube.volumeMm3);
  const two = regionsOf(draftOf({ id: 'p', kind: 'rectangle', points: [[0, 0], [10, 10]] }, { id: 'q', kind: 'rectangle', points: [[20, 0], [30, 5]] }));
  const bodies = await k.call('replay', [{ id: 'hai', name: 'Hai vùng', type: 'extrude', points: [], value: 2, z: 0, regions: two.map(regionData) }]);
  near(bodies.reduce((s, b) => s + b.volumeMm3, 0), (100 + 50) * 2, 1e-6);
});
