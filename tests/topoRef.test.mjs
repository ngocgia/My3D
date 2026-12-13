import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { workerSource } from '../src/kernel/workerSource.ts';
import { refProblem, sigOf } from '../src/topoRef.ts';
import { parseMy3dFile, serializeCadDocument } from '../src/cadFile.ts';
import { withParams } from '../src/historyOps.ts';

function kernel(t) {
  const w = new Worker(`
  const {parentPort}=require('node:worker_threads');
  globalThis.self=globalThis;globalThis.location={href:'blob:null/my3d'};globalThis.WorkerGlobalScope=Object;
  globalThis.postMessage=(v,b)=>parentPort.postMessage(v,b);globalThis.process=undefined;
  ${workerSource}
  parentPort.on('message',data=>globalThis.onmessage({data}));`, { eval: true });
  t.after(() => w.terminate());
  let id = 0;
  // Trả nguyên phản hồi của bộ dựng (kể cả stepId và lost khi lỗi).
  const raw = m => new Promise(resolve => { w.once('message', resolve); w.postMessage({ ...m, id: ++id }); });
  return { raw, replay: steps => raw({ type: 'call', method: 'replay', args: [steps] }) };
}
const box = (id, rot = [0, 0, 0], w = 10) => ({ id, type: 'primitive', name: 'Hộp', suppressed: false, kind: 'box', width: w, height: 10, depth: 10, position: [0, 0, 0], rotationDeg: rot, outputBodyId: id });

test('dấu nhận dạng: hướng cạnh và pháp tuyến mặt, không phụ thuộc độ dài', () => {
  assert.deepEqual(sigOf('edge', { axis: [[0, 0, 0], [0, 0, 7]] }), { dir: [0, 0, 1] });
  assert.deepEqual(sigOf('face', { plane: { normal: [0, 0, 2] } }), { normal: [0, 0, 1] });
  assert.equal(sigOf('edge', {}), undefined);
  const body = { faces: [{ planeFrame: { normal: [0, 0, 1] } }, {}], edges: [{ points: [0, 0, 0, 0, 0, 30] }, { points: [0, 0, 0, 5, 0, 0] }] };
  assert.equal(refProblem(body, 'edge', 0, { dir: [0, 0, -1] }), null, 'cạnh ngược chiều vẫn là cùng hướng');
  assert.match(refProblem(body, 'edge', 1, { dir: [0, 0, 1] }), /khác hướng/);
  assert.match(refProblem(body, 'edge', 9, { dir: [0, 0, 1] }), /không còn/);
  assert.equal(refProblem(body, 'face', 0, { normal: [0, 0, 1] }), null);
  assert.match(refProblem(body, 'face', 0, { normal: [0, 0, -1] }), /khác hướng/, 'mặt đối diện không được coi là cùng mặt');
  assert.match(refProblem(body, 'face', 1, { normal: [0, 0, 1] }), /khác hướng/);
  assert.equal(refProblem(body, 'face', 1), null, 'bước cũ không có dấu chỉ kiểm phạm vi');
});

test('nhân dựng hình: báo đúng bước mất tham chiếu thay vì âm thầm bo cạnh khác', async t => {
  const k = kernel(t);
  const wasm = await readFile('assets/kernel/occt-wasm.wasm');
  const init = await k.raw({ type: 'init', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
  assert.ok(init.ok);
  const first = await k.replay([box('a')]);
  const body = first.data[0];
  const index = body.edges.findIndex(e => { const p = e.points, n = p.length; return Math.abs(p[n - 1] - p[2]) > 5 && Math.abs(p[n - 3] - p[0]) < 1e-9; });
  assert.ok(index >= 0, 'có cạnh đứng');
  const p = body.edges[index].points;
  const ref = sigOf('edge', { axis: [[p[0], p[1], p[2]], [p[p.length - 3], p[p.length - 2], p[p.length - 1]]] });
  const fillet = { id: 'f', type: 'fillet', name: 'Bo cạnh đứng', bodyId: 'a', index, value: 1, ref };
  // Lưu và mở lại vẫn giữ dấu.
  const doc = parseMy3dFile(serializeCadDocument({ name: 'Thử tham chiếu', unit: 'mm', steps: [box('a'), fillet], bodies: [] }));
  assert.ok(doc.ok, doc.error);
  assert.deepEqual(doc.document.steps[1].ref, ref);
  assert.ok((await k.replay(doc.document.steps)).ok);
  // Đổi chiều rộng: cạnh vẫn đứng, bo vẫn áp được.
  assert.ok((await k.replay([withParams(box('a'), { width: 25 }), fillet])).ok);
  // Xoay khối 90° quanh X: chỉ số cũ giờ là cạnh nằm ngang, phải báo mất tham chiếu đúng bước.
  const lost = await k.replay([box('a', [90, 0, 0]), fillet]);
  assert.equal(lost.ok, false);
  assert.equal(lost.stepId, 'f'); assert.equal(lost.lost, true);
  assert.match(lost.error, /Bo cạnh đứng.*mất tham chiếu/);
  // Bước khác lỗi vì thông số: vẫn chỉ đúng bước nhưng không phải mất tham chiếu.
  const big = await k.replay([box('a'), { ...fillet, value: 50 }]);
  assert.equal(big.ok, false); assert.equal(big.stepId, 'f'); assert.equal(big.lost, false);
  assert.match(big.error, /^Bước "Bo cạnh đứng"/);
});
