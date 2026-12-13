import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import * as THREE from 'three';
import { workerSource } from '../src/kernel/workerSource.ts';
import { alignPlanes, apply, axisMatrix, isSimilarity, matrixOf } from '../src/transformMath.ts';
import { resolvePick } from '../src/pickFilter.ts';
import { createPushArrow, toWorld } from '../src/gizmo.ts';
import { sanitizeStep } from '../src/cadFile.ts';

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
const box = (id, pos = [0, 0, 0], size = [10, 10, 10]) => ({ id, type: 'primitive', name: id, suppressed: false, kind: 'box', width: size[0], height: size[2], depth: size[1], position: pos, rotationDeg: [0, 0, 0], outputBodyId: id });

test('xoay quanh trục bất kỳ, nhận biết ma trận đồng dạng và căn hai mặt', () => {
  const r = axisMatrix({ origin: [1, 1, 0], direction: [0, 0, 2], deg: 90 });
  nearV(apply(r, [2, 1, 0]), [1, 2, 0]);
  nearV(apply(r, [1, 1, 7]), [1, 1, 7]);
  assert.throws(() => axisMatrix({ origin: [0, 0, 0], direction: [0, 0, 0], deg: 10 }), /hướng/);
  assert.ok(isSimilarity(matrixOf({ translation: [3, 0, 0], rotationDeg: [10, 20, 30], pivot: [1, 2, 3], scale: 2 })));
  assert.equal(isSimilarity(matrixOf({ translation: [0, 0, 0], rotationDeg: [0, 0, 0], pivot: [0, 0, 0], scale: 1, scaleAxes: [2, 1, 1] })), false);
  // Mặt trên của khối nguồn (pháp tuyến +Z tại z = 10) ghép úp vào mặt bên x = 50 của khối đích (pháp tuyến +X).
  const src = { origin: [5, 5, 10], normal: [0, 0, 1] }, dst = { origin: [50, 0, 0], normal: [1, 0, 0] };
  const a = alignPlanes(src, dst);
  const m = matrixOf({ translation: a.translation, rotationDeg: [0, 0, 0], pivot: [0, 0, 0], scale: 1, axisRotation: a.axisRotation });
  near(apply(m, [5, 5, 10])[0], 50);
  const n = apply(m, [5, 5, 11]).map((v, i) => v - apply(m, [5, 5, 10])[i]);
  nearV(n, [-1, 0, 0]);
  // Đảo hướng: pháp tuyến hai mặt cùng chiều.
  const f = alignPlanes(src, dst, true), mf = matrixOf({ translation: f.translation, rotationDeg: [0, 0, 0], pivot: [0, 0, 0], scale: 1, axisRotation: f.axisRotation });
  nearV(apply(mf, [5, 5, 11]).map((v, i) => v - apply(mf, [5, 5, 10])[i]), [1, 0, 0]);
  // Hai mặt đối diện sẵn: chỉ dịch, không xoay.
  assert.equal(alignPlanes({ origin: [0, 0, 0], normal: [0, 0, 1] }, { origin: [0, 0, 7], normal: [0, 0, -1] }).axisRotation, undefined);
});

test('chọn cạnh cho hai đầu làm trục; mũi tên kéo mặt đổi khoảng theo pháp tuyến', () => {
  const body = { bodyId: 'k', faces: [{ startTriangle: 0, triangleCount: 2 }], edges: [{ points: [0, 0, 0, 10, 0, 5] }, { points: [0, 0, 0, 1, 1, 0, 0, 0, 0] }], vertices: [] };
  assert.deepEqual(resolvePick(body, 0, [5, 0, 2.5], 'edge').axis, [[0, 0, 0], [10, 0, 5]]);
  assert.equal(resolvePick(body, 0, [0.5, 0.5, 0], 'edge').axis, undefined, 'cạnh khép kín không làm trục');
  const scene = new THREE.Scene(), arrow = createPushArrow(scene);
  arrow.show([0, 0, 10], [0, 0, 1], 10, 0);
  scene.updateMatrixWorld(true);
  // Nhìn ngang vào mũi tên dựng đứng trên mặt z = 10.
  const ray = (z) => { const o = toWorld([0, -100, z]), d = toWorld([0, 0, z]).sub(o).normalize(); return new THREE.Ray(o, d); };
  assert.ok(arrow.begin(ray(15), 0));
  assert.equal(arrow.move(ray(22.5)), 7.5);
  arrow.end();
  assert.equal(arrow.begin(ray(60), 0), false);
});

test('kéo mặt, xoay quanh cạnh nghiêng, căn hai khối và đối xứng qua mặt nghiêng bằng nhân dựng hình', async t => {
  const k = kernel(t);
  const wasm = await readFile('assets/kernel/occt-wasm.wasm');
  await k.send({ type: 'init', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
  const [a] = await k.call('replay', [box('a')]);
  const top = a.faces.findIndex(f => f.planeFrame && Math.abs(f.planeFrame.normal[2] - 1) < 1e-9 && Math.abs(f.planeFrame.origin[2] - a.boundingBox.max[2]) < 1e-6);
  // Kéo mặt trên thêm 5 mm.
  const [pulled] = await k.call('replay', [box('a'), { id: 'p', name: 'Kéo mặt', type: 'offsetFace', bodyId: 'a', index: top, value: 5 }]);
  near(pulled.boundingBox.max[2] - pulled.boundingBox.min[2], 15, 1e-5);
  // Xoay 90° quanh một cạnh: hai đầu cạnh đứng yên, thể tích giữ nguyên, hình học giải tích được giữ.
  const edge = a.edges.find(e => e.curveType === 'line');
  const p0 = Array.from(edge.points.slice(0, 3)), p1 = Array.from(edge.points.slice(-3));
  const rot = sanitizeStep({ id: 'x', name: 'Xoay quanh cạnh', type: 'transformAxes', bodyIds: ['a'], translationMm: [0, 0, 0], rotationDeg: [0, 0, 0], pivotMm: [0, 0, 0], scaleAxes: [1, 1, 1], copy: false, axisRotation: { origin: p0, direction: p1.map((v, i) => v - p0[i]), deg: 90 } });
  const [turned] = await k.call('replay', [box('a'), rot]);
  near(turned.volumeMm3, 1000, 1e-5);
  for (const p of [p0, p1]) assert.ok(turned.vertices.some(v => Math.hypot(...v.position.map((c, i) => c - p[i])) < 1e-6), 'đầu cạnh đứng yên');
  assert.ok(turned.faces.every(f => f.surfaceType === 'plane'), 'phép xoay không đổi mặt phẳng thành B-spline');
  // Căn mặt trên của khối b úp vào mặt bên +X của khối a.
  const [, b0] = await k.call('replay', [box('a'), box('b', [40, 0, 0], [6, 6, 6])]);
  const side = a.faces.find(f => f.planeFrame && Math.abs(f.planeFrame.normal[0] - 1) < 1e-9).planeFrame;
  const bTop = b0.faces.find(f => f.planeFrame && Math.abs(f.planeFrame.normal[2] - 1) < 1e-9 && Math.abs(f.planeFrame.origin[2] - b0.boundingBox.max[2]) < 1e-6).planeFrame;
  const al = alignPlanes(bTop, side);
  const aligned = await k.call('replay', [box('a'), box('b', [40, 0, 0], [6, 6, 6]), { id: 'c', name: 'Căn', type: 'transformAxes', bodyIds: ['b'], translationMm: al.translation, rotationDeg: [0, 0, 0], pivotMm: [0, 0, 0], scaleAxes: [1, 1, 1], copy: false, axisRotation: al.axisRotation }]);
  const bb = aligned.find(v => v.bodyId === 'b').boundingBox;
  near(bb.min[0], a.boundingBox.max[0], 1e-6);
  near(bb.max[0] - bb.min[0], 6, 1e-6);
  // Đối xứng qua mặt nghiêng 45° của một khối: bản đối xứng có cùng thể tích, nằm bên kia mặt.
  const mirrored = await k.call('replay', [box('a'), { id: 'm', name: 'Đối xứng qua mặt', type: 'mirror', suppressed: false, bodyIds: ['a'], plane: { origin: [20, 0, 0], normal: [1, 0, 1], xAxis: [0, 1, 0] }, mergeResult: false }]);
  const copy = mirrored.find(v => v.bodyId !== 'a');
  near(copy.volumeMm3, 1000, 1e-5);
  assert.ok(copy.boundingBox.min[2] > a.boundingBox.max[2] - 1e-6 || copy.boundingBox.min[0] > a.boundingBox.max[0] - 1e-6);
});
