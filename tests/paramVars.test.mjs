import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { workerSource } from '../src/kernel/workerSource.ts';
import { applyFormulas, evaluateVariables, nameError, plainNumber, setFromText, usesOf } from '../src/paramVars.ts';
import { paramsOf, withParams } from '../src/historyOps.ts';
import { parseMy3dFile, serializeCadDocument } from '../src/cadFile.ts';
import { sanitizeItems } from '../src/itemState.ts';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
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
const box = (id, w = 10, h = 10) => ({ id, type: 'primitive', name: 'Hộp ' + id, suppressed: false, kind: 'box', width: w, height: h, depth: w, position: [0, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: id });
const disc = (id, d) => ({ id, type: 'extrude', name: 'Đùn tròn', points: [[0, 0], [d / 2, 0]], kind: 'circle', value: 4 });

test('biến dùng chung tính theo thứ tự phụ thuộc và từ chối vòng phụ thuộc', () => {
  const r = evaluateVariables([{ name: 'cao', expr: 'rong / 2' }, { name: 'rong', expr: '40' }, { name: 'day', expr: '2 in' }]);
  assert.deepEqual(r.errors, {});
  assert.equal(r.values.rong, 40); assert.equal(r.values.cao, 20); near(r.values.day, 50.8);
  const cyc = evaluateVariables([{ name: 'a', expr: 'b + 1' }, { name: 'b', expr: 'a * 2' }, { name: 'c', expr: '5' }, { name: 'd', expr: 'a + c' }]);
  assert.match(cyc.errors.a, /Vòng phụ thuộc/); assert.match(cyc.errors.b, /Vòng phụ thuộc/);
  assert.match(cyc.errors.d, /đang lỗi/); assert.equal(cyc.values.c, 5);
  assert.match(evaluateVariables([{ name: 'x', expr: 'y' }]).errors.x, /Không có biến/);
  assert.equal(nameError('dai'), null);
  assert.match(nameError('chiều_dài'), /không dấu/); assert.match(nameError('mm'), /dành riêng/);
  assert.match(nameError('dai', [{ name: 'dai', expr: '1' }]), /Đã có/);
  assert.equal(plainNumber(' 12,5 '), 12.5); assert.equal(plainNumber('dai*2'), null);
});

test('công thức gắn vào thông số: đổi biến một lần, hai kích thước cùng đổi; xóa biến đang dùng bị chặn', () => {
  const vars = [{ name: 'canh', expr: '20' }];
  let a = setFromText(box('a'), { width: 'canh', height: 'canh / 2' }, evaluateVariables(vars).values);
  assert.equal(a.width, 20); assert.equal(a.height, 10);
  assert.deepEqual(a.exprs, { width: 'canh', height: 'canh / 2' });
  // Gõ số thường thì bỏ công thức của ô đó.
  const plain = setFromText(a, { height: '7' }, {});
  assert.deepEqual(plain.exprs, { width: 'canh' }); assert.equal(plain.height, 7);
  const plainBox = box('b');
  const out = applyFormulas([a, plainBox], evaluateVariables([{ name: 'canh', expr: '35' }]).values);
  assert.equal(out.changed, true); assert.equal(out.steps[0].width, 35); assert.equal(out.steps[0].height, 17.5);
  assert.equal(out.steps[1], plainBox, 'bước không có công thức giữ nguyên');
  assert.equal(applyFormulas([a], evaluateVariables(vars).values).changed, false);
  assert.match(applyFormulas([a], {}).errors.a, /canh/);
  assert.throws(() => setFromText(box('a'), { width: 'khong_co' }, {}), /Chiều rộng/);
  assert.throws(() => setFromText(box('a'), { width: 'canh - 30' }, { canh: 20 }), /lớn hơn 0/);
  assert.deepEqual(usesOf('canh', vars, [a]), ['bước Hộp a']);
  assert.deepEqual(usesOf('canh', [...vars, { name: 'k', expr: 'canh*2' }], []), ['biến k']);
  // Biến và công thức lưu trong tệp.
  const doc = parseMy3dFile(serializeCadDocument({ name: 'Thử biến', unit: 'mm', steps: [a], bodies: [], items: { bodies: {}, groups: [], variables: vars } }));
  assert.ok(doc.ok, doc.error);
  assert.deepEqual(doc.document.steps[0].exprs, { width: 'canh', height: 'canh / 2' });
  assert.deepEqual(doc.document.items.variables, vars);
  assert.equal(sanitizeItems({ bodies: {}, groups: [], variables: [{ name: '1x', expr: '2' }, { name: 'ok', expr: '' }] }).variables, undefined);
});

test('sửa biên dạng của bước đùn: tròn, chữ nhật, vùng tròn', () => {
  const d = disc('e', 10);
  const q = paramsOf(d).find(p => p.path === 'profile.d');
  near(q.value, 10);
  const wider = withParams(d, { 'profile.d': 15 });
  near(Math.hypot(...wider.points[1]), 7.5); near(d.points[1][0], 5, 1e-12);
  const rect = { ...disc('r', 0), kind: 'rectangle', points: [[2, 3], [-8, 9]] };
  const r2 = withParams(rect, { 'profile.w': 20, 'profile.h': 4 });
  assert.deepEqual(r2.points[1], [-18, 7], 'giữ góc gốc và hướng vẽ');
  const reg = { ...disc('g', 0), points: [], regions: [{ outer: [], oval: { cx: 0, cy: 0, rx: 5, ry: 5 } }] };
  assert.equal(paramsOf(reg).at(-1).label, 'Đường kính biên dạng (mm)');
  assert.equal(withParams(reg, { 'regions.0.d': 30 }).regions[0].oval.rx, 15);
});

test('nhân dựng hình: đường kính 10 thành 15 mm thì khối đùn đổi theo; bước phụ thuộc phía sau tự cập nhật', async t => {
  const k = kernel(t);
  const wasm = await readFile('assets/kernel/occt-wasm.wasm');
  await k.send({ type: 'init', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
  const vol = d => Math.PI * (d / 2) ** 2 * 4;
  const [small] = await k.call('replay', [disc('e', 10)]);
  near(small.volumeMm3, vol(10), vol(10) * 1e-3);
  const [big] = await k.call('replay', [withParams(disc('e', 10), { 'profile.d': 15 })]);
  near(big.volumeMm3, vol(15), vol(15) * 1e-3);
  near(big.boundingBox.max[0] - big.boundingBox.min[0], 15, 1e-5);
  // Hộp theo biến, trừ một trụ xuyên qua, rồi dịch: đổi biến 20 → 30 mọi bước sau vẫn đúng.
  const vars = [{ name: 'canh', expr: '20' }];
  const a = setFromText(box('a'), { width: 'canh', depth: 'canh', height: 'canh / 2' }, evaluateVariables(vars).values);
  const cut = { id: 'c', type: 'extrude', name: 'Khoét', points: [[0, 0], [2, 0]], kind: 'circle', value: 50, symmetric: true, mode: 'subtract', target: 'a' };
  const shift = { id: 'm', type: 'transform', name: 'Dịch', suppressed: false, bodyIds: ['a'], translationMm: [10, 0, 0], rotationDeg: [0, 0, 0], pivotMm: [0, 0, 0], scaleFactor: 1, copy: false };
  const run = async canh => {
    const steps = applyFormulas([a, cut, shift], evaluateVariables([{ name: 'canh', expr: String(canh) }]).values).steps;
    const [b] = await k.call('replay', steps);
    return b;
  };
  for (const canh of [20, 30]) {
    const b = await run(canh), h = canh / 2;
    near(b.volumeMm3, canh * canh * h - Math.PI * 4 * h, 1e-2);
    near((b.boundingBox.min[0] + b.boundingBox.max[0]) / 2, 10, 1e-6);
    near(b.boundingBox.max[0] - b.boundingBox.min[0], canh, 1e-6);
  }
});
