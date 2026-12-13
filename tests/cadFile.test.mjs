import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { workerSource } from '../src/kernel/workerSource.ts';
import { parseMy3dFile, serializeCadDocument, compareBodies, MAX_CAD_FILE_BYTES, CAD_FILE_FORMAT } from '../src/cadFile.ts';

const box = { id: 'hop', type: 'primitive', name: 'Khối hộp', suppressed: false, kind: 'box', width: 40, height: 20, depth: 30, position: [0, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: 'hop', bodyIds: [''] };
const cylinder = { id: 'tru', type: 'primitive', name: 'Trụ khoan', suppressed: false, kind: 'cylinder', width: 10, height: 40, depth: 10, position: [0, 0, -10], rotationDeg: [0, 0, 0], outputBodyId: 'tru' };
const hole = { id: 'lo', type: 'boolean', name: 'Lỗ tròn', suppressed: false, operation: 'subtract', targetBodyId: 'hop', toolBodyIds: ['tru'], keepOriginals: false };
const fillet = { id: 'bo', type: 'fillet', name: 'Bo cạnh', bodyId: 'hop', index: 0, value: 1, bodyIds: ['hop'] };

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

test('Lưu toàn bộ lịch sử CAD vào .my3d rồi mở lại thành bản dựng giống hệt, sửa và hoàn tác được', async t => {
  const k = kernel(t);
  const wasm = await readFile('assets/kernel/occt-wasm.wasm');
  await k.send({ type: 'init', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
  // Tạo khối BREP nguồn để mô phỏng dữ liệu nhập từ tệp ngoài.
  await k.call('replay', [{ ...box, id: 'nguon', outputBodyId: 'nguon', width: 10, height: 10, depth: 10, position: [100, 0, 0] }]);
  const brep = await k.call('exportFormat', ['nguon'], 'brep');
  const imported = { id: 'nhap', type: 'import', name: 'Khối nhập BREP', format: 'brep', chunks: [Buffer.from(brep).toString('base64')] };
  const steps = [box, cylinder, hole, fillet, imported];
  const original = await k.call('replay', steps);
  assert.equal(original.length, 2);
  const bodies = original.map(({ bodyId, name, volumeMm3, boundingBox }) => ({ bodyId, name, volumeMm3, boundingBox }));
  const text = serializeCadDocument({ name: 'Giá đỡ có lỗ', unit: 'mm', steps, bodies });
  const saved = JSON.parse(text);
  assert.equal(saved.format, CAD_FILE_FORMAT);
  assert.equal(saved.version, 1);
  assert.equal(saved.unit, 'mm');
  assert.equal(saved.stepCount, 5);
  assert.deepEqual(saved.steps.map(s => s.id), ['hop', 'tru', 'lo', 'bo', 'nhap']);
  assert.equal(saved.steps[0].bodyIds, undefined, 'Trường lạ phải được loại bỏ');
  assert.equal(saved.bodies.length, 2);

  const opened = parseMy3dFile(text, Buffer.byteLength(text));
  assert.ok(opened.ok, opened.error);
  assert.equal(opened.kind, 'cad');
  assert.equal(opened.document.name, 'Giá đỡ có lỗ');
  const rebuilt = await k.call('replay', opened.document.steps);
  assert.deepEqual(compareBodies(opened.document.bodies, rebuilt), []);
  const solid = rebuilt.find(b => b.bodyId === 'hop');
  assert.ok(solid.volumeMm3 < 40 * 20 * 30 - Math.PI * 25 * 20 + 1e-6, 'Lỗ và bo cạnh phải còn trong khối');
  assert.ok(rebuilt.some(b => b.bodyId === 'nhap:nhap:0' && Math.abs(b.volumeMm3 - 1000) < 1e-6));

  // Sửa một bước của bản đã mở, sau đó hoàn tác về bản gốc.
  const edited = opened.document.steps.map(s => s.id === 'hop' ? { ...s, width: 50 } : s);
  const changed = await k.call('replay', edited);
  assert.ok(changed.find(b => b.bodyId === 'hop').volumeMm3 > solid.volumeMm3);
  assert.notDeepEqual(compareBodies(opened.document.bodies, changed), []);
  const undone = await k.call('replay', opened.document.steps);
  assert.deepEqual(compareBodies(opened.document.bodies, undone), []);
});

test('Từ chối tệp hỏng, bị cắt, phiên bản lạ, quá lớn và tham chiếu sai trước khi dựng', () => {
  const text = serializeCadDocument({ name: 'Mẫu', unit: 'mm', steps: [box, cylinder, hole] });
  const withSteps = steps => JSON.stringify({ ...JSON.parse(text), stepCount: undefined, steps });
  const bad = [
    [text.slice(0, Math.floor(text.length / 2)), /hỏng/],
    ['', /rỗng/],
    [JSON.stringify({ ...JSON.parse(text), version: 2 }), /mới hơn/],
    [JSON.stringify({ ...JSON.parse(text), version: 'một' }), /Phiên bản/],
    [JSON.stringify({ ...JSON.parse(text), format: 'khac' }), /không phải/],
    [JSON.stringify({ ...JSON.parse(text), unit: 'in' }), /Đơn vị/],
    [JSON.stringify({ ...JSON.parse(text), stepCount: 9 }), /cắt/],
    [text.replace('"width":40', '"width":1e999'), /hữu hạn/],
    [text.replace('"width":40', '"width":-4'), /lớn hơn 0|hữu hạn/],
    [withSteps([hole]), /chưa tồn tại/],
    [withSteps([box, box]), /trùng/],
    [withSteps([{ ...box, type: 'phép lạ' }]), /chưa được hỗ trợ/],
    [withSteps([{ id: 'n', type: 'import', name: 'Nhập', format: 'brep', chunks: ['@@@='] }]), /hỏng/],
    [withSteps(Array.from({ length: 257 }, (_, i) => ({ ...box, id: 'b' + i, outputBodyId: 'b' + i }))), /256/],
  ];
  for (const [content, message] of bad) {
    const result = parseMy3dFile(content);
    assert.equal(result.ok, false, content.slice(0, 60));
    assert.match(result.error, message);
  }
  const huge = parseMy3dFile(text, MAX_CAD_FILE_BYTES + 1);
  assert.equal(huge.ok, false);
  assert.match(huge.error, /32 MB/);
  assert.throws(() => serializeCadDocument({ name: 'Lỗi', unit: 'mm', steps: [fillet] }), /chưa tồn tại/);
});

test('Mở tệp .my3d cơ bản cũ thành các bước khối CAD', () => {
  const basic = { version: 1, name: 'Bản cũ', solids: [{ id: 'a', name: 'Khối hộp 1', kind: 'box', width: 20, height: 10, depth: 30, x: 5, y: 0, z: 2 }] };
  const result = parseMy3dFile(JSON.stringify(basic));
  assert.ok(result.ok);
  assert.equal(result.kind, 'basic');
  assert.equal(result.document.name, 'Bản cũ');
  assert.deepEqual(result.document.steps.map(s => [s.type, s.outputBodyId, s.position]), [['primitive', 'a', [5, -2, 0]]]);
  const many = { ...basic, solids: Array.from({ length: 129 }, (_, i) => ({ ...basic.solids[0], id: 'k' + i })) };
  assert.match(parseMy3dFile(JSON.stringify(many)).error, /128/);
});
