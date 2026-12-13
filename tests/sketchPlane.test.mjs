import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { workerSource } from '../src/kernel/workerSource.ts';
import { angledPlane, dihedral, distanceTo, midPlane, offsetPlane, planeLabel, planeThrough, projectPoints, sanitizePlane, STANDARD, toLocal, toWorld, XY } from '../src/sketchPlane.ts';
import { addStroke, emptyDraft, removeStroke, sanitizeDraft } from '../src/sketchDoc.ts';
import { sanitizeStep } from '../src/cadFile.ts';
import { resolvePick } from '../src/pickFilter.ts';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const nearV = (p, q, eps = 1e-9) => p.forEach((v, i) => near(v, q[i], eps));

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

test('mặt phẳng cách mặt gốc, qua ba điểm, giữa hai mặt và nghiêng theo bản lề', () => {
  const up = offsetPlane(XY, 12.5), down = offsetPlane(XY, -4);
  near(distanceTo(XY, up.origin), 12.5); near(distanceTo(XY, down.origin), -4);
  const tri = planeThrough([0, 0, 0], [10, 0, 0], [0, 0, 5]);
  for (const p of [[0, 0, 0], [10, 0, 0], [0, 0, 5]]) near(distanceTo(tri, p), 0);
  nearV(tri.normal, [0, -1, 0]);
  assert.throws(() => planeThrough([0, 0, 0], [1, 1, 1], [2, 2, 2]), /thẳng hàng/);
  assert.throws(() => planeThrough([1, 1, 1], [1, 1, 1], [2, 0, 0]), /thẳng hàng/);
  const mid = midPlane(down, up);
  near(distanceTo(mid, up.origin), -distanceTo(mid, down.origin));
  near(distanceTo(mid, up.origin), 8.25);
  assert.throws(() => midPlane(XY, STANDARD.YZ), /song song/);
  const tilt = angledPlane(XY, 'x', 30);
  near(dihedral(XY, tilt), 30);
  near(dihedral(XY, angledPlane(XY, 'y', -50)), 50);
  // Bản lề trục X: trục X của mặt nghiêng vẫn nằm trên mặt gốc.
  nearV(tilt.xAxis, [1, 0, 0]);
  const p = [3, -7];
  nearV(toLocal(tilt, toWorld(tilt, p)), p);
});

test('mặt phẳng lưu cùng phác thảo, bước dựng và tệp; chiếu cạnh thành nét 2D', () => {
  const tilt = angledPlane(offsetPlane(XY, 5), 'y', 20);
  let d = addStroke({ ...emptyDraft(), plane: tilt }, { id: 'a', kind: 'line', points: [[0, 0], [5, 0]] });
  d = addStroke(d, { id: 'b', kind: 'line', points: [[0, 1], [5, 1]] });
  const reopened = sanitizeDraft(JSON.parse(JSON.stringify(d)));
  nearV(reopened.plane.normal, tilt.normal); nearV(reopened.plane.origin, tilt.origin);
  assert.deepEqual(removeStroke(d, 'a').plane, d.plane);
  assert.equal(sanitizeDraft({ ...d, plane: { origin: [0, 0, 0], normal: [0, 0, 0], xAxis: [1, 0, 0] } }).plane, undefined);
  assert.equal(sanitizePlane({ origin: [0, 0, 0], normal: [1, 0, 0], xAxis: [2, 0, 0] }), undefined);
  const step = sanitizeStep({ id: 'd', name: 'Đùn', type: 'extrude', points: [[0, 0], [1, 0], [1, 1]], value: 3, plane: tilt });
  nearV(step.plane.normal, tilt.normal);
  assert.throws(() => sanitizeStep({ id: 'd', name: 'Đùn', type: 'extrude', points: [[0, 0], [1, 0], [1, 1]], value: 3, plane: { origin: [0, 0, 0], normal: [0, 0, 1], xAxis: [0, 0, 1] } }), /Mặt phẳng/);
  // Cạnh thẳng đứng chiếu lên XY thành một điểm, cạnh xiên thành đoạn.
  assert.equal(projectPoints(XY, [1, 2, 0, 1, 2, 9]).length, 1);
  assert.deepEqual(projectPoints(XY, [0, 0, 3, 4, 0, 8]), [[0, 0], [4, 0]]);
  assert.deepEqual(projectPoints(STANDARD.XZ, [1, 5, 2, 3, 9, 2]), [[1, 2], [3, 2]]);
  assert.equal(planeLabel(undefined), 'Mặt phẳng XY');
  assert.equal(planeLabel(STANDARD.YZ), 'Mặt phẳng YZ');
  assert.match(planeLabel(tilt), /^Gốc/);
});

test('phác thảo trên mặt trên của hộp và trên mặt nghiêng, đùn theo đúng pháp tuyến', async t => {
  const k = kernel(t);
  const wasm = await readFile('assets/kernel/occt-wasm.wasm');
  await k.send({ type: 'init', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
  const box = { id: 'hop', type: 'primitive', name: 'Hộp', suppressed: false, kind: 'box', width: 40, height: 20, depth: 30, position: [0, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: 'hop' };
  const [body] = await k.call('replay', [box]);
  // Chọn mặt trên qua bộ chọn như khi chạm trong vùng vẽ.
  const top = body.faces.findIndex(f => f.planeFrame && Math.abs(f.planeFrame.normal[2] - 1) < 1e-9 && Math.abs(f.planeFrame.origin[2] - body.boundingBox.max[2]) < 1e-6);
  assert.ok(top >= 0, 'có mặt trên phẳng');
  const pick = resolvePick(body, body.faces[top].startTriangle, [0, 0, body.boundingBox.max[2]], 'face');
  assert.ok(pick.plane);
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]].map(([x, y]) => [x, y]);
  const onTop = await k.call('replay', [box, { id: 'tren', name: 'Đùn trên mặt', type: 'extrude', points: square, value: 5, z: 0, plane: pick.plane }]);
  const boss = onTop.find(b => b.bodyId.startsWith('tren'));
  near(boss.volumeMm3, 500, 1e-6);
  near(boss.boundingBox.min[2], body.boundingBox.max[2], 1e-6);
  near(boss.boundingBox.max[2], body.boundingBox.max[2] + 5, 1e-6);
  // Mặt nghiêng 30° quanh trục X: khối đùn có thể tích đúng và nằm theo pháp tuyến nghiêng.
  const tilt = angledPlane(XY, 'x', 30);
  const [slanted] = await k.call('replay', [{ id: 'nghieng', name: 'Đùn nghiêng', type: 'extrude', points: square, value: 8, z: 0, plane: tilt }]);
  near(slanted.volumeMm3, 800, 1e-6);
  near(slanted.boundingBox.max[2], 10 * Math.sin(Math.PI / 6) + 8 * Math.cos(Math.PI / 6), 1e-6);
  near(slanted.boundingBox.min[1], -8 * Math.sin(Math.PI / 6), 1e-6);
  // Quay trên mặt phẳng YZ quanh trục Y cục bộ (trục Z thế giới).
  const [ring] = await k.call('replay', [{ id: 'quay', name: 'Quay', type: 'revolve', points: [[5, 0], [7, 0], [7, 4], [5, 4]], value: 360, plane: STANDARD.YZ }]);
  near(ring.volumeMm3, Math.PI * (49 - 25) * 4, 1e-6 * ring.volumeMm3);
  near(ring.boundingBox.max[2] - ring.boundingBox.min[2], 4, 1e-6);
});
