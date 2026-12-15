import test from 'node:test';
import assert from 'node:assert/strict';
import { addStroke, emptyDraft, strokeLength } from '../src/sketchDoc.ts';
import { addConstraint, analyze, removeConstraint, settle } from '../src/sketchConstraints.ts';
import { elementsOf, labelAt, layoutLabels, measureOf, setMeasure, sketchLabels } from '../src/sketchLabels.ts';

const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const px = ([x, y]) => [400 + x * 5, 300 - y * 5];
const line = () => addStroke(emptyDraft(), { id: 'l', kind: 'line', points: [[0, 0], [18, 9]] });
const st = (d, id) => d.strokes.find(s => s.id === id);

test('chạm nhãn chiều dài, nhập 25,5 mm rồi sửa lại', () => {
  let d = line();
  const boxes = layoutLabels(sketchLabels(d, 'l'), px), hit = labelAt(boxes, boxes[0].left + 4, boxes[0].top + 4);
  assert.equal(hit.kind, 'measure'); assert.equal(hit.text, '20,12');
  d = setMeasure(d, 'l', hit.key, 25.5, 'k1');
  near(strokeLength(st(d, 'l')), 25.5);
  assert.deepEqual(st(d, 'l').points[0], [0, 0]); near(st(d, 'l').points[1][0] / st(d, 'l').points[1][1], 2);
  assert.deepEqual(sketchLabels(d, 'l').map(l => [l.kind, l.text]), [['constraint', '25,5']]);
  d = setMeasure(d, 'l', 'e0', 40, 'k2');
  assert.equal(d.constraints.length, 1); near(strokeLength(st(d, 'l')), 40);
  assert.throws(() => setMeasure(d, 'l', 'e0', -1, 'k3'), /lớn hơn 0/);
  assert.equal(sketchLabels(line(), null).length, 0);
});

test('chọn đúng một trong nhiều biểu tượng cùng chỗ và chỉ xóa quan hệ đó', () => {
  let d = addStroke(addStroke(emptyDraft(), { id: 'a', kind: 'line', points: [[0, 0], [20, 1]] }), { id: 'b', kind: 'line', points: [[0, 10], [20, 12]] });
  d = addConstraint(d, { id: 'h', type: 'horizontal', lineId: 'a/e0' });
  d = addConstraint(d, { id: 'p', type: 'parallel', lineA: 'a/e0', lineB: 'b/e0' });
  d = addConstraint(d, { id: 'e', type: 'equal', entityA: 'a/e0', entityB: 'b/e0' });
  const boxes = layoutLabels(sketchLabels(d, null), px);
  for (const b of boxes) assert.equal(labelAt(boxes, b.left + b.width / 2, b.top + b.height / 2).key, b.key);
  assert.equal(labelAt(boxes, 5, 5), null);
  assert.deepEqual(elementsOf(d.constraints[1]), [{ id: 'a/e0', kind: 'line' }, { id: 'b/e0', kind: 'line' }]);
  assert.deepEqual(removeConstraint(d, 'p').constraints.map(c => c.id), ['h', 'e']);
});

test('số đo của chữ nhật, đường tròn, cung và rãnh', () => {
  let d = addStroke(emptyDraft(), { id: 'r', kind: 'rectangle', points: [[10, 10], [-5, 2]] });
  d = setMeasure(d, 'r', 'w', 30, 'x'); assert.deepEqual(st(d, 'r').points, [[10, 10], [-20, 2]]);
  d = addStroke(d, { id: 'm', kind: 'rectCenter', points: [[1, 1], [4, 5]] });
  d = setMeasure(d, 'm', 'h', 20, 'x'); near(measureOf(d, 'm', 'h').value, 20); assert.deepEqual(st(d, 'm').points[0], [1, 1]);
  d = addStroke(d, { id: 'c', kind: 'arcCenter', points: [[0, 0], [5, 0]], params: { sweepDeg: 120 } });
  d = setMeasure(d, 'c', 'r', 8, 'kr'); near(measureOf(d, 'c', 'r').value, 8); near(st(d, 'c').params.sweepDeg, 120);
  d = addStroke(d, { id: 's', kind: 'slot', points: [[0, 0], [10, 0]], params: { width: 4 } });
  d = setMeasure(d, 's', 'l', 22, 'x'); near(measureOf(d, 's', 'l').value, 22);
});

test('nét tự do không đi qua bộ giải và bậc tự do vẫn đúng', () => {
  let d = line();
  for (let i = 0; i < 100; i++) d = addStroke(d, { id: 'c' + i, kind: 'arcCenter', points: [[i, 0], [i + 5, 0]], params: { sweepDeg: 90 } });
  const before = performance.now();
  assert.equal(analyze(d).dof, 4 + 500);
  d = setMeasure(d, 'l', 'e0', 30, 'k');
  assert.equal(analyze(d).dof, 3 + 500);
  assert.ok(performance.now() - before < 500);
  assert.throws(() => settle({ ...d, constraints: [...d.constraints, { id: 'z', type: 'distance', pointA: 'l:0', pointB: 'l:1', valueMm: 5 }] }), /Không đạt được/);
});

test('nhãn khoảng cách nằm giữa hai điểm được đo', () => {
  const d = setMeasure(line(), 'l', 'e0', 10, 'k'), [l] = sketchLabels(d, null), [a, b] = st(d, 'l').points;
  near(l.at[0], (a[0] + b[0]) / 2); near(l.at[1], (a[1] + b[1]) / 2);
});
