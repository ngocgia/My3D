import test from 'node:test';
import assert from 'node:assert/strict';
import { ProjectLibrary, LIBRARY_KEY, LEGACY_STEPS_KEY, stepsKey } from '../src/projectLibrary.ts';

function memory() {
  const map = new Map();
  return { map, getItem: async k => map.has(k) ? map.get(k) : null, setItem: async (k, v) => { map.set(k, v); }, removeItem: async k => { map.delete(k); }, getAllKeys: async () => [...map.keys()] };
}
const box = (id, width = 20) => ({ id, type: 'primitive', name: 'Khối hộp', suppressed: false, kind: 'box', width, height: 10, depth: 10, position: [0, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: id });
let clock = 1000;
const now = () => ++clock;

test('Tạo hai dự án, chỉnh riêng, khởi động lại vẫn mở đúng từng dự án', async () => {
  const storage = memory();
  const lib = new ProjectLibrary(storage, now);
  assert.deepEqual(await lib.list(), []);
  const a = await lib.create('Dự án A', [box('a')]);
  const b = await lib.create('Dự án B');
  assert.notEqual(a.id, b.id);
  assert.equal(await lib.activeId(), b.id);
  await lib.saveSteps(b.id, [box('b', 50)]);
  await lib.saveSteps(a.id, [box('a', 30), box('a2')]);
  await lib.setActive(a.id);
  // Khởi động lại: tạo thư viện mới trên cùng bộ nhớ.
  const again = new ProjectLibrary(storage, now);
  assert.equal(await again.activeId(), a.id);
  assert.deepEqual((await again.loadSteps(a.id)).map(s => [s.id, s.width]), [['a', 30], ['a2', 20]]);
  assert.deepEqual((await again.loadSteps(b.id)).map(s => [s.id, s.width]), [['b', 50]]);
  const list = await again.list();
  assert.equal(list.length, 2);
  assert.deepEqual(list.map(p => p.name).sort(), ['Dự án A', 'Dự án B']);
  assert.equal(list.find(p => p.id === a.id).stepCount, 2);
  await again.rename(b.id, '  Giá đỡ   ');
  assert.equal((await new ProjectLibrary(storage, now).get(b.id)).name, 'Giá đỡ');
});

test('Nhân bản có mã riêng, sửa hoặc xóa bản sao không ảnh hưởng bản gốc', async () => {
  const storage = memory();
  const lib = new ProjectLibrary(storage, now);
  const a = await lib.create('Gốc', [box('a')]);
  const copy = await lib.duplicate(a.id);
  assert.notEqual(copy.id, a.id);
  assert.equal(copy.name, 'Gốc (bản sao)');
  assert.equal(await lib.activeId(), a.id, 'Nhân bản không đổi dự án đang mở');
  assert.deepEqual(await lib.loadSteps(copy.id), await lib.loadSteps(a.id));
  await lib.saveSteps(copy.id, [box('a', 99)]);
  assert.equal((await lib.loadSteps(a.id))[0].width, 20);
  await lib.remove(copy.id);
  assert.equal(storage.map.has(stepsKey(copy.id)), false);
  assert.equal((await lib.loadSteps(a.id))[0].width, 20);
  assert.deepEqual((await lib.list()).map(p => p.id), [a.id]);
  await lib.remove(a.id);
  assert.equal(await lib.activeId(), null);
});

test('Chuyển bản CAD tự lưu cũ thành dự án đầu tiên và khôi phục chỉ mục hỏng', async () => {
  const storage = memory();
  storage.map.set(LEGACY_STEPS_KEY, JSON.stringify([box('cu')]));
  storage.map.set(LEGACY_STEPS_KEY + '.name', 'Bản CAD cũ');
  const lib = new ProjectLibrary(storage, now);
  const [first] = await lib.list();
  assert.equal(first.name, 'Bản CAD cũ');
  assert.equal(await lib.activeId(), first.id);
  assert.equal((await lib.loadSteps(first.id))[0].id, 'cu');
  assert.ok(storage.map.has(LEGACY_STEPS_KEY), 'Giữ nguyên khóa cũ');
  storage.map.set(LIBRARY_KEY, '{hỏng');
  const recovered = new ProjectLibrary(storage, now);
  const list = await recovered.list();
  assert.deepEqual(list.map(p => p.id), [first.id]);
  assert.equal(storage.map.get(LIBRARY_KEY + '.hong'), '{hỏng');
  storage.map.set(stepsKey(first.id), '[{"id":"x","type":"boolean"');
  await assert.rejects(recovered.loadSteps(first.id), /hỏng/);
  await assert.rejects(lib.create('Lỗi', [{ ...box('z'), width: -1 }]));
});
