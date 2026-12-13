import test from 'node:test';
import assert from 'node:assert/strict';
import { addStroke, emptyDraft, removeStroke, sanitizeDraft } from '../src/sketchDoc.ts';
import { addConstraint, analyze, applicable, anchorOf, ConstraintConflict, describe, dragPoint, elementAt, removeConstraint, setDimension, suggestAxisConstraints, toggleLock } from '../src/sketchConstraints.ts';

const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const quad = () => addStroke(emptyDraft(), { id: 'q', kind: 'polygon', points: [[0, 0], [10, 0.5], [10.4, 8], [0.3, 7.6]] });
const len = (d, sid, i, j) => { const s = d.strokes.find(x => x.id === sid); return Math.hypot(s.points[j][0] - s.points[i][0], s.points[j][1] - s.points[i][1]); };

test('ràng buộc nằm ngang, thẳng đứng và kích thước biến tứ giác thành chữ nhật đủ ràng buộc', () => {
  let d = quad();
  assert.equal(analyze(d).status, 'under');
  assert.equal(analyze(d).dof, 8);
  d = toggleLock(d, 'q:0');
  for (const [i, t] of [[0, 'horizontal'], [1, 'vertical'], [2, 'horizontal'], [3, 'vertical']]) d = addConstraint(d, { id: 'k' + i, type: t, lineId: 'q/e' + i });
  const q = d.strokes[0].points;
  near(q[0][1], q[1][1]); near(q[1][0], q[2][0]); near(q[2][1], q[3][1]); near(q[3][0], q[0][0]);
  assert.deepEqual(q[0], [0, 0]);
  assert.equal(analyze(d).dof, 2);
  d = addConstraint(d, { id: 'w', type: 'distance', pointA: 'q:0', pointB: 'q:1', valueMm: 20 });
  d = addConstraint(d, { id: 'h', type: 'distance', pointA: 'q:1', pointB: 'q:2', valueMm: 5 });
  near(len(d, 'q', 0, 1), 20); near(len(d, 'q', 1, 2), 5);
  assert.deepEqual(analyze(d), { dof: 0, status: 'full', constraintCount: 6 });
  // Đổi kích thước: hình cập nhật theo, vẫn đủ ràng buộc.
  d = setDimension(d, 'w', 32.5);
  near(len(d, 'q', 0, 1), 32.5); near(len(d, 'q', 1, 2), 5);
  assert.equal(describe(d.constraints.find(c => c.id === 'w')), 'Khoảng cách 32,5 mm');
});

test('ràng buộc mâu thuẫn bị từ chối, giữ nguyên hình và chỉ ra ràng buộc xung đột', () => {
  let d = addConstraint(quad(), { id: 'h0', type: 'horizontal', lineId: 'q/e0' });
  const before = JSON.stringify(d);
  assert.throws(() => addConstraint(d, { id: 'v0', type: 'vertical', lineId: 'q/e0' }), e => e instanceof ConstraintConflict && e.conflicts.some(c => c.id === 'h0') && /Nằm ngang/.test(e.message));
  assert.equal(JSON.stringify(d), before);
  d = addConstraint(d, { id: 'r', type: 'distance', pointA: 'q:0', pointB: 'q:1', valueMm: 10 });
  assert.throws(() => setDimension(d, 'r', -3), /không hợp lệ/);
  // Ràng buộc thừa nhưng không mâu thuẫn không làm sai bậc tự do.
  const dof = analyze(d).dof;
  d = addConstraint(d, { id: 'p', type: 'parallel', lineA: 'q/e0', lineB: 'q/e0' });
  assert.equal(analyze(d).dof, dof);
  assert.throws(() => addConstraint(d, { id: 'x', type: 'horizontal', lineId: 'khong/e0' }), /không áp dụng/);
});

test('kéo điểm giữ ràng buộc, điểm khóa không kéo được', () => {
  let d = addConstraint(quad(), { id: 'h0', type: 'horizontal', lineId: 'q/e0' });
  d = dragPoint(d, 'q:1', [15, 4]);
  const q = d.strokes[0].points;
  near(q[1][0], 15); near(q[1][1], 4); near(q[0][1], 4);
  d = toggleLock(d, 'q:2');
  assert.throws(() => dragPoint(d, 'q:2', [1, 1]), /khóa/);
  d = toggleLock(d, 'q:2');
  assert.equal(d.locked, undefined);
});

test('đường tròn: bán kính, đồng tâm, bằng nhau và tiếp tuyến với đoạn thẳng', () => {
  let d = addStroke(emptyDraft(), { id: 'a', kind: 'circle', points: [[0, 0], [3, 0]] });
  d = addStroke(d, { id: 'b', kind: 'circle', points: [[1, 1], [1, 6]] });
  d = addStroke(d, { id: 'l', kind: 'line', points: [[-10, 9], [10, 9.5]] });
  d = addConstraint(d, { id: 'r', type: 'radius', circleId: 'a/c', valueMm: 4 });
  d = addConstraint(d, { id: 'o', type: 'concentric', entityA: 'a/c', entityB: 'b/c' });
  d = addConstraint(d, { id: 'e', type: 'equal', entityA: 'a/c', entityB: 'b/c' });
  const [a, b] = d.strokes;
  near(a.points[0][0], b.points[0][0]); near(a.points[0][1], b.points[0][1]);
  near(Math.hypot(a.points[1][0] - a.points[0][0], a.points[1][1] - a.points[0][1]), 4);
  near(Math.hypot(b.points[1][0] - b.points[0][0], b.points[1][1] - b.points[0][1]), 4);
  d = addConstraint(d, { id: 't', type: 'tangent', entityA: 'l/e0', entityB: 'a/c' });
  const c = d.strokes[0].points[0], [p, q] = d.strokes[2].points;
  const dist = Math.abs((c[0] - p[0]) * (q[1] - p[1]) - (c[1] - p[1]) * (q[0] - p[0])) / Math.hypot(q[0] - p[0], q[1] - p[1]);
  near(dist, 4);
  assert.deepEqual(applicable(d, [{ kind: 'circle', id: 'a/c' }], 'n').map(x => x.type), ['radius']);
  assert.deepEqual(applicable(d, [{ kind: 'circle', id: 'a/c' }, { kind: 'line', id: 'l/e0' }], 'n').map(x => x.type), ['tangent']);
});

test('trung điểm, đối xứng, trùng điểm và góc', () => {
  let d = addStroke(emptyDraft(), { id: 'l', kind: 'line', points: [[0, 0], [10, 0]] });
  d = addStroke(d, { id: 'm', kind: 'line', points: [[4, 3], [7, 8]] });
  d = addConstraint(d, { id: 'h', type: 'horizontal', lineId: 'l/e0' });
  d = addConstraint(d, { id: 'mp', type: 'midpoint', pointId: 'm:0', lineId: 'l/e0' });
  near(d.strokes[1].points[0][0], (d.strokes[0].points[0][0] + d.strokes[0].points[1][0]) / 2);
  d = addConstraint(d, { id: 'g', type: 'angle', lineA: 'l/e0', lineB: 'm/e0', valueDeg: 60 });
  const [p, q] = d.strokes[1].points, [u, v] = d.strokes[0].points;
  near(Math.abs(Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.atan2(v[1] - u[1], v[0] - u[0])) * 180 / Math.PI, 60, 1e-3);
  let e = addStroke(emptyDraft(), { id: 'ax', kind: 'line', points: [[0, -5], [0, 5]] });
  e = addStroke(e, { id: 'p', kind: 'polyline', points: [[-3, 1], [1, 4], [2.5, 1.4]] });
  e = addConstraint(e, { id: 'v', type: 'vertical', lineId: 'ax/e0' });
  e = addConstraint(e, { id: 's', type: 'symmetric', pointA: 'p:0', pointB: 'p:2', axisLineId: 'ax/e0' });
  const pts = e.strokes[1].points;
  near(pts[0][0] + pts[2][0], 2 * e.strokes[0].points[0][0]); near(pts[0][1], pts[2][1]);
  e = addConstraint(e, { id: 'c', type: 'coincident', pointA: 'p:1', pointB: 'ax:1' });
  near(e.strokes[1].points[1][0], e.strokes[0].points[1][0]);
  const kinds = applicable(e, [{ kind: 'line', id: 'ax/e0' }, { kind: 'point', id: 'p:0' }, { kind: 'point', id: 'p:2' }], 'n').map(x => x.type);
  assert.deepEqual(kinds, ['symmetric']);
});

test('gợi ý tự động, chọn phần tử, biểu tượng và xóa ràng buộc', () => {
  const s = { id: 'p', kind: 'polygon', points: [[0, 0], [10, 0.2], [10.1, 6], [0, 6]] };
  assert.deepEqual(suggestAxisConstraints(s, 'a').map(c => c.type), ['horizontal', 'vertical', 'horizontal', 'vertical']);
  assert.deepEqual(suggestAxisConstraints({ id: 'x', kind: 'line', points: [[0, 0], [5, 5]] }, 'a'), []);
  let d = addStroke(emptyDraft(), s);
  for (const c of suggestAxisConstraints(s, 'a')) d = addConstraint(d, c);
  assert.equal(d.constraints.length, 4);
  assert.deepEqual(elementAt(d, [0.2, 0.1], 1), { kind: 'point', id: 'p:0' });
  assert.deepEqual(elementAt(d, [5, 0.4], 1), { kind: 'line', id: 'p/e0' });
  assert.equal(elementAt(d, [5, 3], 1), null);
  const at = anchorOf(d, d.constraints[0]);
  near(at[0], 5, 0.1); near(at[1], d.strokes[0].points[0][1]);
  d = removeConstraint(d, 'a0h');
  assert.equal(d.constraints.length, 3);
  // Xóa nét thì ràng buộc và khóa theo nét đó cũng mất; mở lại tệp vẫn giữ ràng buộc hợp lệ.
  d = toggleLock(d, 'p:0');
  const reopened = sanitizeDraft(JSON.parse(JSON.stringify(d)));
  assert.equal(reopened.constraints.length, 3);
  assert.deepEqual(reopened.locked, ['p:0']);
  const removed = removeStroke(d, 'p');
  assert.equal(removed.constraints, undefined);
  assert.equal(removed.locked, undefined);
});
