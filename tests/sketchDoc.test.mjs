import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyDraft, addStroke, removeStroke, movePoint, setLineLength, toggleConstruction, strokeLength, profileOf, pathOf, sanitizeDraft, nearestHandle, isComplete, validateStroke } from '../src/sketchDoc.ts';
import { serializeCadDocument, parseMy3dFile } from '../src/cadFile.ts';
import { ProjectLibrary } from '../src/projectLibrary.ts';

test('Vẽ đoạn thẳng độc lập, lưu một đoạn mở và sửa chiều dài', () => {
  assert.equal(isComplete('line', [[0, 0]]), false);
  let d = addStroke(emptyDraft(), { id: 'l', kind: 'line', points: [[0, 0], [3, 4]] });
  assert.equal(strokeLength(d.strokes[0]), 5);
  assert.equal(profileOf(d.strokes[0]), null, 'Đoạn mở không thành biên dạng');
  d = setLineLength(d, 'l', 25.5);
  assert.ok(Math.abs(strokeLength(d.strokes[0]) - 25.5) < 1e-9);
  assert.deepEqual(d.strokes[0].points[0], [0, 0], 'Giữ điểm đầu');
  assert.throws(() => setLineLength(d, 'l', 0));
  assert.throws(() => addStroke(d, { id: 'x', kind: 'line', points: [[1, 1], [1, 1]] }), /trùng/);
});

test('Đường gấp khúc ba đoạn không khép kín được dùng làm đường dẫn', () => {
  const d = addStroke(emptyDraft(), { id: 'p', kind: 'polyline', points: [[0, 0], [10, 0], [10, 10], [20, 10]] });
  assert.deepEqual(pathOf(d.strokes[0]), [[0, 0], [10, 0], [10, 10], [20, 10]]);
  assert.equal(strokeLength(d.strokes[0]), 30, 'Không cộng đoạn nối hai đầu');
  assert.equal(profileOf(d.strokes[0]), null);
});

test('Kéo một đỉnh, các đoạn nối cập nhật và hoàn tác được bằng bản trước', () => {
  const before = addStroke(emptyDraft(), { id: 'r', kind: 'polygon', points: [[0, 0], [10, 0], [10, 10], [0, 10]] });
  const handle = nearestHandle(before, [9.6, 10.3], 1);
  assert.deepEqual(handle, { id: 'r', index: 2 });
  const after = movePoint(before, 'r', 2, [20, 10]);
  assert.deepEqual(after.strokes[0].points[2], [20, 10]);
  assert.deepEqual(before.strokes[0].points[2], [10, 10], 'Bản trước giữ nguyên để hoàn tác');
  assert.equal(strokeLength(after.strokes[0]), 10 + Math.hypot(10, 10) + 20 + 10);
  assert.throws(() => movePoint(before, 'r', 2, [10, 0]), /trùng|Diện tích|0/);
  assert.equal(nearestHandle(before, [50, 50], 1), null);
});

test('Nét dựng phụ không thành biên dạng, xóa nét, dữ liệu lỗi bị loại', () => {
  let d = addStroke(emptyDraft(), { id: 'c', kind: 'circle', points: [[0, 0], [5, 0]] });
  assert.ok(profileOf(d.strokes[0]));
  d = toggleConstruction(d, 'c');
  assert.equal(profileOf(d.strokes[0]), null);
  assert.equal(removeStroke(d, 'c').strokes.length, 0);
  const clean = sanitizeDraft({ strokes: [{ id: 'a', kind: 'line', points: [[0, 0], [1, 0]] }, { id: 'a', kind: 'line', points: [[0, 0], [2, 0]] }, { id: 'b', kind: 'tam-giac', points: [] }, { id: 'c', kind: 'circle', points: [[0, 0], [0, 0]] }, null] });
  assert.deepEqual(clean.strokes.map(s => s.id), ['a']);
  assert.match(validateStroke({ id: 'z', kind: 'polygon', points: [[0, 0], [1, 1]] }), /đủ điểm/);
});

test('Phác thảo lưu theo dự án và trong tệp .my3d, mở lại sửa được từng nét', async () => {
  const draft = addStroke(addStroke(emptyDraft(), { id: 'l', kind: 'line', points: [[0, 0], [10, 0]] }), { id: 'r', kind: 'rectangle', points: [[0, 0], [20, 10]] });
  const map = new Map();
  const storage = { getItem: async k => map.get(k) ?? null, setItem: async (k, v) => { map.set(k, v); }, removeItem: async k => { map.delete(k); } };
  const lib = new ProjectLibrary(storage);
  const p = await lib.create('Phác thảo');
  await lib.saveSketch(p.id, draft);
  const loaded = await new ProjectLibrary(storage).loadSketch(p.id);
  assert.deepEqual(loaded, draft);
  const edited = setLineLength(loaded, 'l', 15);
  assert.equal(strokeLength(edited.strokes[0]), 15);
  const copy = await lib.duplicate(p.id);
  assert.deepEqual(await lib.loadSketch(copy.id), draft);
  const opened = parseMy3dFile(serializeCadDocument({ name: 'Có phác thảo', unit: 'mm', steps: [], sketch: draft }));
  assert.ok(opened.ok);
  assert.deepEqual(opened.document.sketch, draft);
});
