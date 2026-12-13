import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { workerSource } from '../src/kernel/workerSource.ts';
import { angleOnPlane, apply, boundsCenter, closestOnAxis, IDENTITY_XFORM, isIdentity, matrixOf, pointToPoint, snapAngle, wrap } from '../src/transformMath.ts';
import { sanitizeStep, parseMy3dFile, serializeCadDocument } from '../src/cadFile.ts';
import { modifiedBodies } from '../src/itemState.ts';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const nearV = (p, q, eps = 1e-6) => p.forEach((v, i) => near(v, q[i], eps));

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
const box = (id, x = 0, size = 10) => ({ id, type: 'primitive', name: id, suppressed: false, kind: 'box', width: size, height: size, depth: size, position: [x, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: id });

test('ma trận xem trước khớp thứ tự của nhân: tỷ lệ, xoay X Y Z quanh tâm rồi dịch', () => {
  assert.ok(isIdentity(IDENTITY_XFORM()));
  const m = matrixOf({ translation: [5, 0, 0], rotationDeg: [0, 0, 90], pivot: [10, 0, 0], scale: 2 });
  nearV(apply(m, [10, 0, 0]), [15, 0, 0]);
  nearV(apply(m, [11, 0, 0]), [15, 2, 0]);
  const axes = matrixOf({ translation: [0, 0, 0], rotationDeg: [0, 0, 0], pivot: [0, 0, 0], scale: 1, scaleAxes: [2, 1, 1] });
  nearV(apply(axes, [3, 4, 5]), [6, 4, 5]);
  // Xoay hai trục: X trước rồi Z.
  nearV(apply(matrixOf({ translation: [0, 0, 0], rotationDeg: [90, 0, 90], pivot: [0, 0, 0], scale: 1 }), [0, 1, 0]), [0, 0, 1]);
});

test('kéo theo trục, góc trên vòng xoay và chốt 45°', () => {
  // Tia nhìn thẳng xuống, kéo dọc trục X tới x = 7.
  near(closestOnAxis([7, 3, 50], [0, 0, -1], [0, 0, 0], [1, 0, 0]), 7);
  assert.equal(closestOnAxis([0, 0, 5], [1, 0, 0], [0, 0, 0], [1, 0, 0]), null);
  near(angleOnPlane([0, 5, 10], [0, 0, -1], [0, 0, 0], [0, 0, 1], [1, 0, 0]), 90);
  assert.equal(angleOnPlane([0, 5, 10], [1, 0, 0], [0, 0, 0], [0, 0, 1], [1, 0, 0]), null);
  assert.equal(snapAngle(43.2), 45); assert.equal(snapAngle(-88), -90); assert.equal(snapAngle(30.4), 30);
  assert.equal(wrap(270), -90); assert.equal(wrap(-180), 180);
  nearV(pointToPoint([1, 2, 3], [4, 6, 3]), [3, 4, 0]);
  nearV(boundsCenter([{ min: [0, 0, 0], max: [10, 10, 10] }, { min: [20, -5, 0], max: [30, 5, 4] }]), [15, 2.5, 5]);
});

test('tỷ lệ riêng trục X, tâm xoay tại đỉnh, nhiều khối, dãy 2 × 3 và dãy tròn 180° và 360°', async t => {
  const k = kernel(t);
  const wasm = await readFile('assets/kernel/occt-wasm.wasm');
  await k.send({ type: 'init', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
  // Nhân đôi X, giữ Y và Z; kiểm tra lại sau khi lưu và mở tệp.
  const scale = sanitizeStep({ id: 'tl', name: 'Tỷ lệ', type: 'transformAxes', bodyIds: ['a'], translationMm: [0, 0, 0], rotationDeg: [0, 0, 0], pivotMm: [0, 0, 0], scaleAxes: [2, 1, 1], copy: false });
  const doc = parseMy3dFile(serializeCadDocument({ name: 'Thử tỷ lệ', unit: 'mm', steps: [box('a'), scale], bodies: [] }));
  assert.ok(doc.ok, doc.error);
  const [scaled] = await k.call('replay', doc.document.steps);
  const size = scaled.boundingBox.max.map((v, i) => v - scaled.boundingBox.min[i]);
  nearV(size, [20, 10, 10], 1e-5); near(scaled.volumeMm3, 2000, 1e-4);
  assert.throws(() => sanitizeStep({ ...scale, scaleAxes: [0, 1, 1] }), /Tỷ lệ theo trục/);
  assert.deepEqual(modifiedBodies(scale), ['a']);
  // Xoay 90° quanh trục Z đi qua một đỉnh: đỉnh đó đứng yên.
  const [a0] = await k.call('replay', [box('a')]);
  const corner = a0.boundingBox.max;
  const [turned] = await k.call('replay', [box('a'), { id: 'x', type: 'transform', name: 'Xoay', suppressed: false, bodyIds: ['a'], translationMm: [0, 0, 0], rotationDeg: [0, 0, 90], pivotMm: corner, scaleFactor: 1, copy: false }]);
  assert.ok(turned.vertices.some(v => Math.hypot(...v.position.map((p, i) => p - corner[i])) < 1e-6), 'đỉnh làm tâm vẫn ở chỗ cũ');
  // Dịch hai khối một lần giữ khoảng cách tương đối.
  const moved = await k.call('replay', [box('a'), box('b', 30), { id: 'd', type: 'transform', name: 'Dịch', suppressed: false, bodyIds: ['a', 'b'], translationMm: [3, 4, 5], rotationDeg: [0, 0, 0], pivotMm: [0, 0, 0], scaleFactor: 1, copy: false }]);
  const [ma, mb] = ['a', 'b'].map(id => moved.find(b => b.bodyId === id).boundingBox.min);
  near(mb[0] - ma[0], 30); nearV(ma, a0.boundingBox.min.map((v, i) => v + [3, 4, 5][i]));
  // Lưới 2 × 3 với hai bước độc lập: sáu vị trí kể cả khối gốc.
  const grid = await k.call('replay', [box('a'), { id: 'g', type: 'patternLinear', name: 'Lưới', suppressed: false, bodyIds: ['a'], direction: [1, 0, 0], count: 2, spacingMm: 20, secondDirection: [0, 1, 0], secondCount: 3, secondSpacingMm: 15 }]);
  assert.equal(grid.length, 6);
  const corners = grid.map(b => b.boundingBox.min.slice(0, 2).map(v => Math.round((v - a0.boundingBox.min[0]) * 1000) / 1000).join(',')).sort();
  assert.deepEqual(corners, ['0,0', '0,15', '0,30', '20,0', '20,15', '20,30'].map(c => c.split(',').map((v, i) => Math.round((Number(v) + a0.boundingBox.min[i] - a0.boundingBox.min[0]) * 1000) / 1000).join(',')).sort());
  // Dãy tròn 360° với 4 bản không trùng bản đầu; dãy 180° với 3 bản trải đều nửa vòng.
  const ring = (deg, count) => k.call('replay', [box('a', 20, 4), { id: 'r', type: 'patternCircular', name: 'Vòng', suppressed: false, bodyIds: ['a'], axisOrigin: [0, 0, 0], axisDirection: [0, 0, 1], count, totalAngleDeg: deg }]);
  const full = await ring(360, 4), half = await ring(180, 3);
  assert.equal(full.length, 4); assert.equal(half.length, 3);
  const centers = list => list.map(b => boundsCenter([b.boundingBox]).slice(0, 2).map(v => Math.round(v * 1000) / 1000).join(','));
  assert.equal(new Set(centers(full)).size, 4);
  // Bản cuối của dãy 180° nằm đối xứng với khối gốc qua trục quay.
  const first = boundsCenter([half[0].boundingBox]), xs = half.map(b => boundsCenter([b.boundingBox]));
  assert.ok(xs.some(c => Math.abs(c[0] + first[0]) < 1e-6 && Math.abs(c[1] + first[1]) < 1e-6), 'bản cuối của dãy 180° nằm phía đối diện');
});
