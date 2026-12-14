import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { workerSource } from '../src/kernel/workerSource.ts';
import { activeSteps, dependentsOf, duplicateStep, independent, insertAtStop, moveStep, paramsOf, readsOf, relatedSteps, renameStep, setStop, setSuppressed, withParams } from '../src/historyOps.ts';
import { parseMy3dFile, serializeCadDocument } from '../src/cadFile.ts';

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
const box = (id, x = 0, size = 10) => ({ id, type: 'primitive', name: 'Hộp ' + id, suppressed: false, kind: 'box', width: size, height: size, depth: size, position: [x, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: id });
const move = (id, bodyIds, dx) => ({ id, type: 'transform', name: 'Dịch ' + id, suppressed: false, bodyIds, translationMm: [dx, 0, 0], rotationDeg: [0, 0, 0], pivotMm: [0, 0, 0], scaleFactor: 1, copy: false });
const pattern = (id, bodyId) => ({ id, type: 'patternLinear', name: 'Dãy ' + id, suppressed: false, bodyIds: [bodyId], direction: [0, 1, 0], count: 3, spacingMm: 20 });

test('phụ thuộc theo mã vật thể: đổi thứ tự bước độc lập, chặn bước phụ thuộc, lọc theo khối', () => {
  const steps = [box('a'), box('b', 30), move('m', ['a'], 5), pattern('p', 'b'), move('q', ['p:body:b:0:1'], 3)];
  assert.deepEqual(readsOf(steps[2]), ['a']);
  assert.ok(independent(steps[0], steps[1]));
  assert.equal(independent(steps[0], steps[2]), false, 'dịch khối a phụ thuộc bước tạo a');
  assert.equal(independent(steps[3], steps[4]), false, 'dịch bản sao của dãy phụ thuộc bước dãy');
  assert.deepEqual(moveStep(steps, 0, 1).map(s => s.id), ['b', 'a', 'm', 'p', 'q']);
  assert.deepEqual(moveStep(steps, 1, 1).map(s => s.id), ['a', 'm', 'b', 'p', 'q'], 'dịch a không dính khối b');
  assert.throws(() => moveStep(steps, 3, 1), /phụ thuộc/);
  assert.throws(() => moveStep([box('a'), move('m', ['a'], 1)], 1, -1), /phụ thuộc/, 'không đưa bước dịch lên trước bước tạo khối');
  assert.throws(() => moveStep(steps, 4, 1), /chỗ/);
  assert.deepEqual(relatedSteps(steps, 'a'), ['a', 'm']);
  assert.deepEqual(relatedSteps(steps, 'p:body:b:0:1'), ['b', 'p', 'q'], 'bản sao kéo theo bước dãy và khối gốc');
  assert.deepEqual(dependentsOf(steps, 3), ['Dịch q']);
  assert.deepEqual(dependentsOf(steps, 2), []);
});

test('tạm tắt bỏ cả bước phụ thuộc; điểm dừng giữ bước phía sau và nhận bước mới tại chỗ', () => {
  let steps = [box('a'), box('b', 30), move('m', ['a'], 5)];
  let act = activeSteps(setSuppressed(steps, 'a', true));
  assert.deepEqual(act.run.map(s => s.id), ['b']);
  assert.deepEqual(act.skipped, ['m']);
  assert.equal(setSuppressed(setSuppressed(steps, 'a', true), 'a', false)[0].suppressed, false);
  steps = setStop(steps, 0);
  act = activeSteps(steps);
  assert.deepEqual(act.run.map(s => s.id), ['a']);
  assert.equal(act.stopIndex, 0);
  steps = insertAtStop(steps, box('c', 60));
  assert.deepEqual(steps.map(s => s.id), ['a', 'c', 'b', 'm']);
  assert.deepEqual(activeSteps(steps).run.map(s => s.id), ['a', 'c'], 'bước mới vào ngay sau điểm dừng');
  // Dời bước qua điểm dừng không làm trôi điểm dừng.
  assert.equal(moveStep(steps, 2, -1).findIndex(s => s.stop), 1);
  assert.equal(setStop(steps, null).some(s => s.stop), false);
  assert.equal(setStop(steps, 3).some(s => s.stop), false, 'đặt ở bước cuối là bỏ điểm dừng');
});

test('sao chép có mã riêng, đổi tên giữ tiếng Việt, sửa thông số được kiểm tra', () => {
  const steps = [box('a')];
  const two = duplicateStep(steps, 0, 'a2');
  assert.equal(two[1].outputBodyId, 'a2');
  assert.equal(two[1].name, 'Hộp a (bản sao)');
  const edited = withParams(two[1], { width: 25 });
  assert.equal(edited.width, 25); assert.equal(two[1].width, 10, 'sửa bản sao không đổi bước gốc'); assert.equal(steps[0].width, 10);
  assert.throws(() => duplicateStep(two, 0, 'a2'), /trùng/);
  assert.equal(renameStep(two, 'a2', '  Đế máy  ')[1].name, 'Đế máy');
  assert.throws(() => renameStep(two, 'a2', '   '), /trống/);
  assert.deepEqual(paramsOf(box('a')).slice(0, 3).map(q => q.label), ['Chiều rộng (mm)', 'Chiều sâu (mm)', 'Chiều cao (mm)']);
  assert.throws(() => withParams(box('a'), { width: 0 }), /lớn hơn 0/);
  assert.throws(() => withParams(pattern('p', 'b'), { count: 2.5 }), /số nguyên/);
  assert.throws(() => withParams(box('a'), { bogus: 1 }), /không thuộc/);
  assert.equal(withParams(move('m', ['a'], 5), { 'translationMm.0': 20 }).translationMm[0], 20);
  assert.deepEqual(paramsOf({ id: 'd', type: 'delete', name: 'Xóa', bodyId: 'a' }), []);
});

test('nhân dựng hình: tạm tắt, điểm dừng, sửa kích thước và lưu cờ trong tệp', async t => {
  const k = kernel(t);
  const wasm = await readFile('assets/kernel/occt-wasm.wasm');
  await k.send({ type: 'init', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
  const steps = [box('a'), box('b', 30), move('m', ['a'], 5)];
  // Tạm tắt khối a: bước dịch a tự bỏ qua, chỉ còn khối b.
  const off = await k.call('replay', setSuppressed(steps, 'a', true));
  assert.deepEqual(off.map(b => b.bodyId), ['b']);
  // Điểm dừng sau bước đầu: chỉ dựng khối a ở vị trí chưa dịch.
  const stopped = await k.call('replay', setStop(steps, 0));
  assert.deepEqual(stopped.map(b => b.bodyId), ['a']);
  assert.ok(Math.abs(stopped[0].boundingBox.min[0] + 5) < 1e-6);
  // Sửa chiều rộng hộp a từ 10 thành 25: bước dịch phía sau vẫn áp đúng một lần.
  const wide = await k.call('replay', steps.map(s => s.id === 'a' ? withParams(s, { width: 25 }) : s));
  const a = wide.find(b => b.bodyId === 'a').boundingBox;
  assert.ok(Math.abs(a.max[0] - a.min[0] - 25) < 1e-6);
  assert.ok(Math.abs((a.max[0] + a.min[0]) / 2 - 5) < 1e-6, 'tâm dời đúng 5 mm');
  // Cờ tạm tắt, điểm dừng và tên bước còn nguyên sau khi lưu và mở tệp.
  const saved = renameStep(setStop(setSuppressed(steps, 'b', true), 1), 'm', 'Dịch đế máy');
  const doc = parseMy3dFile(serializeCadDocument({ name: 'Thử lịch sử', unit: 'mm', steps: saved, bodies: [] }));
  assert.ok(doc.ok, doc.error);
  assert.equal(doc.document.steps[1].suppressed, true);
  assert.equal(doc.document.steps[1].stop, true);
  assert.equal(doc.document.steps[2].name, 'Dịch đế máy');
  assert.equal(doc.document.steps[0].stop, undefined);
});

test('Dựng lại bản sao có kích thước riêng và tên tiếng Việt sau khi mở tệp', async t => {
  const k = kernel(t);
  const wasm = await readFile('assets/kernel/occt-wasm.wasm');
  await k.send({ type: 'init', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
  const source = box('goc');
  const steps = renameStep(duplicateStep([source], 0, 'sao'), 'sao', 'Đế đỡ ống');
  steps[1] = withParams(steps[1], { width: 25 });
  const opened = parseMy3dFile(serializeCadDocument({ name: 'Hai đế', unit: 'mm', steps, bodies: [] }));
  assert.ok(opened.ok, opened.error);
  const restored = opened.document.steps;
  assert.deepEqual(restored.map(s => [s.id, s.name]), [['goc', 'Hộp goc'], ['sao', 'Đế đỡ ống']]);
  const bodies = await k.call('replay', restored);
  assert.equal(bodies.length, 2);
  for (const [id, volume] of [['goc', 1000], ['sao', 2500]]) {
    assert.ok(Math.abs(bodies.find(b => b.bodyId === id).volumeMm3 - volume) < 1e-5);
  }
});
