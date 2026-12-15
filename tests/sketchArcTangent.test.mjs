import test from 'node:test';
import assert from 'node:assert/strict';
import { addStroke, arcEnd, arcOf, emptyDraft, sanitizeDraft } from '../src/sketchDoc.ts';
import { addConstraint, analyze, applicable, dragPoint, elementAt, setDimension } from '../src/sketchConstraints.ts';

const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const st = (d, id) => d.strokes.find(s => s.id === id);
// Khoảng cách từ tâm cung tới đường thẳng trừ bán kính.
const gap = (d, line, arc) => { const [a, b] = st(d, line).points, { center: c, radius } = arcOf(st(d, arc)); return Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]) - radius; };

test('đoạn thẳng nối đầu cung: tiếp tuyến giữ nguyên khi đổi bán kính và kéo điểm', () => {
  for (const arc of [{ id: 'c', kind: 'arcCenter', points: [[20, 12], [20, 0]], params: { sweepDeg: 80 } }, { id: 'c', kind: 'arc3', points: [[20, 0], [28, 4], [30, 14]] }]) {
    let d = addStroke(addStroke(emptyDraft(), { id: 'l', kind: 'line', points: [[0, 3], [20, 0]] }), arc);
    const dof = analyze(d).dof;
    assert.equal(dof, 4 + 5);
    const pick = [{ kind: 'line', id: 'l/e0' }, { kind: 'circle', id: 'c/c' }];
    const t = applicable(d, pick, 'k').find(c => c.type === 'tangent');
    d = addConstraint(d, t);
    assert.deepEqual(d.constraints.map(c => c.type), ['coincident', 'tangent']);
    assert.equal(analyze(d).dof, dof - 3);
    near(gap(d, 'l', 'c'), 0);
    d = addConstraint(d, { id: 'r', type: 'radius', circleId: 'c/c', valueMm: 12 });
    for (const r of [8, 25]) {
      d = setDimension(d, 'r', r);
      near(arcOf(st(d, 'c')).radius, r); near(gap(d, 'l', 'c'), 0);
      const start = arc.kind === 'arc3' ? st(d, 'c').points[0] : st(d, 'c').points[1];
      near(Math.hypot(start[0] - st(d, 'l').points[1][0], start[1] - st(d, 'l').points[1][1]), 0);
    }
    d = dragPoint(d, 'l:0', [-5, 9]);
    assert.deepEqual(st(d, 'l').points[0], [-5, 9]); near(gap(d, 'l', 'c'), 0);
    assert.deepEqual(sanitizeDraft(JSON.parse(JSON.stringify(d))), d);
  }
});

test('hai cung nối tiếp trơn và đoạn thẳng tiếp xúc cung không nối đầu', () => {
  let d = addStroke(emptyDraft(), { id: 'a', kind: 'arcCenter', points: [[0, 0], [10, 0]], params: { sweepDeg: 90 } });
  d = addStroke(d, { id: 'b', kind: 'arcCenter', points: [[1, 18], [0, 10]], params: { sweepDeg: -90 } });
  d = addConstraint(d, { id: 't', type: 'tangent', entityA: 'a/c', entityB: 'b/c' });
  const A = arcOf(st(d, 'a')), B = arcOf(st(d, 'b')), P = arcEnd(st(d, 'a'));
  near((A.center[0] - P[0]) * (B.center[1] - P[1]) - (A.center[1] - P[1]) * (B.center[0] - P[0]), 0, 1e-3);
  let e = addStroke(addStroke(emptyDraft(), { id: 'l', kind: 'line', points: [[-20, 15], [20, 14]] }), { id: 'c', kind: 'arcCenter', points: [[0, 0], [10, 0]], params: { sweepDeg: 180 } });
  e = addConstraint(e, { id: 't', type: 'tangent', entityA: 'l/e0', entityB: 'c/c' });
  near(gap(e, 'l', 'c'), 0);
  // Chạm phần bù của cung không chọn nhầm cung; chạm đúng phần vẽ thì chọn được.
  const { center, radius } = arcOf(st(e, 'c'));
  assert.equal(elementAt(e, [center[0], center[1] - radius], 1), null);
  assert.equal(elementAt(addStroke(emptyDraft(), st(e, 'c')), [center[0] + radius * .5, center[1] + radius * .866], 1)?.id, 'c/c');
});

test('điểm trên đường tròn và đường tròn khép kín theo góc quét 360 độ', () => {
  let d = addStroke(addStroke(emptyDraft(), { id: 'o', kind: 'circle', points: [[0, 0], [10, 0]] }), { id: 'l', kind: 'line', points: [[12, 1], [30, 5]] });
  const c = applicable(d, [{ kind: 'point', id: 'l:0' }, { kind: 'circle', id: 'o/c' }], 'k');
  assert.deepEqual(c.map(x => x.type), ['pointOnCircle']);
  d = addConstraint(d, c[0]);
  d = addConstraint(d, { id: 't', type: 'tangent', entityA: 'l/e0', entityB: 'o/c' });
  const p = st(d, 'l').points[0], o = st(d, 'o').points, r = Math.hypot(o[1][0] - o[0][0], o[1][1] - o[0][1]);
  near(Math.hypot(p[0] - o[0][0], p[1] - o[0][1]), r);
  const full = addStroke(emptyDraft(), { id: 'f', kind: 'arcCenter', points: [[0, 0], [5, 0]], params: { sweepDeg: 360 } });
  assert.equal(analyze(full).status, 'empty');
});
