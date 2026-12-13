import test from 'node:test';
import assert from 'node:assert/strict';
import { addStroke, emptyDraft, isClosed, movePoint, pathOf, sanitizeDraft, strokeVertices, validateStroke } from '../src/sketchDoc.ts';
import { recognize, simplify } from '../src/sketchRecognize.ts';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('spline đi qua mọi điểm, kéo điểm và dựng lại giống hệt sau khi mở tệp', () => {
  const pts = [[0, 0], [10, 8], [20, -4], [32, 2]];
  let d = addStroke(emptyDraft(), { id: 's', kind: 'spline', points: pts });
  const s = d.strokes[0], v = strokeVertices(s);
  assert.equal(isClosed(s), false);
  assert.equal(v.length, 1 + 3 * 16);
  pts.forEach((p, i) => assert.deepEqual(v[i * 16], p));
  // Đường cong trơn: không có bước nhảy lớn giữa hai mẫu liên tiếp.
  for (let i = 1; i < v.length; i++) assert.ok(Math.hypot(v[i][0] - v[i - 1][0], v[i][1] - v[i - 1][1]) < 3);
  d = movePoint(d, 's', 1, [10, 12]);
  const moved = strokeVertices(d.strokes[0]);
  assert.deepEqual(moved[16], [10, 12]);
  const reopened = sanitizeDraft(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(strokeVertices(reopened.strokes[0]), moved);
  assert.ok(pathOf(d.strokes[0]));
  assert.match(validateStroke({ id: 'x', kind: 'spline', points: [[0, 0], [0, 0], [1, 1]] }), /trùng/);
  assert.match(validateStroke({ id: 'x', kind: 'spline', points: Array.from({ length: 65 }, (_, i) => [i, i % 2]) }), /chưa đủ điểm|không hợp lệ/);
});

test('đường cong điều khiển giữ hai đầu khi kéo tay nắm', () => {
  let d = addStroke(emptyDraft(), { id: 'b', kind: 'bezier', points: [[0, 0], [5, 10], [15, 10], [20, 0]] });
  const before = strokeVertices(d.strokes[0]);
  d = movePoint(d, 'b', 1, [5, 20]);
  const after = strokeVertices(d.strokes[0]);
  assert.deepEqual(after[0], [0, 0]); assert.deepEqual(after.at(-1), [20, 0]);
  assert.ok(after[24][1] > before[24][1], 'kéo tay nắm lên làm cong hơn');
  near(before[24][0], 10); near(before[24][1], 7.5);
  assert.match(validateStroke({ id: 'x', kind: 'bezier', points: [[0, 0], [1, 1], [2, 2]] }), /chưa đủ/);
});

test('nhận dạng nét tay: thẳng, tròn, còn lại gợi ý spline rút gọn', () => {
  const wobbly = Array.from({ length: 30 }, (_, i) => [i, Math.sin(i) * 0.2]);
  const line = recognize(wobbly);
  assert.equal(line.kind, 'line');
  assert.deepEqual(line.points, [[0, 0], [29, Math.sin(29) * 0.2]]);
  const ring = Array.from({ length: 40 }, (_, i) => { const a = i / 39 * 2 * Math.PI; const r = 10 + (i % 3 - 1) * 0.4; return [5 + r * Math.cos(a), -3 + r * Math.sin(a)]; });
  const circle = recognize(ring);
  assert.equal(circle.kind, 'circle');
  near(circle.points[0][0], 5, 0.3); near(circle.points[0][1], -3, 0.3);
  near(circle.points[1][0] - circle.points[0][0], 10, 0.3);
  // Nửa vòng tròn không khép kín thì không bị ép thành đường tròn.
  const half = Array.from({ length: 30 }, (_, i) => { const a = i / 29 * Math.PI; return [10 * Math.cos(a), 10 * Math.sin(a)]; });
  const arc = recognize(half);
  assert.equal(arc.kind, 'spline');
  assert.ok(arc.points.length >= 3 && arc.points.length <= 64);
  assert.deepEqual(arc.points[0], half[0]); assert.deepEqual(arc.points.at(-1), half.at(-1));
  assert.equal(recognize([[1, 1]]), null);
  assert.deepEqual(simplify([[0, 0], [1, 0.001], [2, 0]], 0.01), [[0, 0], [2, 0]]);
});
