import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyItems, sanitizeItems, renameBody, displayName, setBodyHidden, setBodyLocked, isHidden, hiddenIds, showBody, createGroup, setGroupHidden, moveToGroup, removeGroup, filterBodies, lockedTargets } from '../src/itemState.ts';
import { serializeCadDocument, parseMy3dFile } from '../src/cadFile.ts';
import { ProjectLibrary } from '../src/projectLibrary.ts';

const box = id => ({ id, type: 'primitive', name: 'Khối hộp', suppressed: false, kind: 'box', width: 10, height: 10, depth: 10, position: [0, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: id });
const bodies = [{ bodyId: 'a', name: 'Khối hộp 1' }, { bodyId: 'b', name: 'Khối trụ 2' }, { bodyId: 'c', name: 'Khối hộp 3' }];

test('Đổi tên vật thể theo mã khối, giữ qua lưu tệp và mở lại', () => {
  let s = renameBody(emptyItems(), 'a', '  Đế máy bơm  ');
  assert.equal(displayName(s, bodies[0]), 'Đế máy bơm');
  assert.equal(displayName(s, bodies[1]), 'Khối trụ 2');
  s = renameBody(s, 'a', '   ');
  assert.equal(displayName(s, bodies[0]), 'Khối hộp 1', 'Tên rỗng trả về tên gốc');
  s = renameBody(s, 'a', 'Đế máy bơm');
  const text = serializeCadDocument({ name: 'Bơm', unit: 'mm', steps: [box('a')], items: s });
  const opened = parseMy3dFile(text);
  assert.ok(opened.ok);
  assert.equal(displayName(opened.document.items, bodies[0]), 'Đế máy bơm');
});

test('Khóa chặn sửa, dịch và xóa nhưng vẫn cho sao chép, mở khóa thì cho lại', () => {
  const s = setBodyLocked(emptyItems(), 'a', true);
  const base = { id: 's', name: 'Bước' };
  assert.deepEqual(lockedTargets(s, { ...base, type: 'delete', bodyId: 'a' }), ['a']);
  assert.deepEqual(lockedTargets(s, { ...base, type: 'transform', bodyIds: ['a'], translationMm: [1, 0, 0], rotationDeg: [0, 0, 0], pivotMm: [0, 0, 0], scaleFactor: 1, copy: false }), ['a']);
  assert.deepEqual(lockedTargets(s, { ...base, type: 'fillet', bodyId: 'a', index: 0, value: 1 }), ['a']);
  assert.deepEqual(lockedTargets(s, { ...base, type: 'boolean', operation: 'subtract', targetBodyId: 'b', toolBodyIds: ['a'], keepOriginals: false }), ['a']);
  assert.deepEqual(lockedTargets(s, { ...base, type: 'boolean', operation: 'subtract', targetBodyId: 'b', toolBodyIds: ['a'], keepOriginals: true }), []);
  assert.deepEqual(lockedTargets(s, { ...base, type: 'transform', bodyIds: ['a'], translationMm: [1, 0, 0], rotationDeg: [0, 0, 0], pivotMm: [0, 0, 0], scaleFactor: 1, copy: true }), []);
  assert.deepEqual(lockedTargets(setBodyLocked(s, 'a', false), { ...base, type: 'delete', bodyId: 'a' }), []);
});

test('Ẩn hiện riêng và theo nhóm được lưu cùng dự án, xóa nhóm không xóa khối', async () => {
  let s = setBodyHidden(emptyItems(), 'c', true);
  s = createGroup(s, 'Bộ khung', 'g1');
  s = moveToGroup(s, ['a', 'b'], 'g1');
  assert.deepEqual(hiddenIds(s, ['a', 'b', 'c']), ['c']);
  s = setGroupHidden(s, 'g1', true);
  assert.deepEqual(hiddenIds(s, ['a', 'b', 'c']), ['a', 'b', 'c']);
  // Lưu rồi mở lại từ thư viện dự án như khi khởi động lại ứng dụng.
  const map = new Map();
  const storage = { getItem: async k => map.get(k) ?? null, setItem: async (k, v) => { map.set(k, v); }, removeItem: async k => { map.delete(k); } };
  const lib = new ProjectLibrary(storage);
  const p = await lib.create('Khung', [box('a'), box('b'), box('c')]);
  await lib.saveItems(p.id, s);
  const loaded = await new ProjectLibrary(storage).loadItems(p.id);
  assert.deepEqual(hiddenIds(loaded, ['a', 'b', 'c']), ['a', 'b', 'c']);
  const copy = await lib.duplicate(p.id);
  assert.deepEqual(await lib.loadItems(copy.id), loaded);
  let shown = showBody(loaded, 'a');
  assert.equal(isHidden(shown, 'a'), false);
  assert.equal(isHidden(shown, 'c'), true, 'Hiện một khối không hiện khối ẩn riêng khác');
  shown = removeGroup(shown, 'g1');
  assert.equal(shown.groups.length, 0);
  assert.equal(shown.bodies.a?.groupId, undefined);
  assert.throws(() => moveToGroup(shown, ['a'], 'g1'));
});

test('Tìm vật thể theo một phần tên tiếng Việt, có hoặc không dấu', () => {
  const s = renameBody(emptyItems(), 'b', 'Trục động cơ');
  assert.deepEqual(filterBodies(bodies, s, 'hộp').map(b => b.bodyId), ['a', 'c']);
  assert.deepEqual(filterBodies(bodies, s, 'DONG CO').map(b => b.bodyId), ['b']);
  assert.deepEqual(filterBodies(bodies, s, 'tru').map(b => b.bodyId), ['b'], 'Khớp cả tên gốc');
  assert.deepEqual(filterBodies(bodies, s, '  ').length, 3, 'Xóa bộ lọc hiện đủ');
  assert.deepEqual(filterBodies(bodies, s, 'không có').length, 0);
});

test('Dữ liệu thiết lập vật thể lỗi được lọc an toàn', () => {
  const s = sanitizeItems({ groups: [{ id: 'g', name: 'Nhóm' }, { id: 'g', name: 'Trùng' }, null], bodies: { a: { name: 'A', hidden: 'có', groupId: 'khong-co', locked: true }, '': { name: 'x' }, b: 5 } });
  assert.deepEqual(s, { groups: [{ id: 'g', name: 'Nhóm' }], bodies: { a: { name: 'A', locked: true } } });
  assert.deepEqual(sanitizeItems('hỏng'), emptyItems());
});
