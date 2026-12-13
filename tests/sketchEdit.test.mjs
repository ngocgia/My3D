import test from 'node:test';
import assert from 'node:assert/strict';
import { addStroke, emptyDraft, strokeVertices } from '../src/sketchDoc.ts';
import { extendAt, mirrorStrokes, offsetStroke, patternStrokes, strokeAt, trimAt } from '../src/sketchEdit.ts';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const nearPt = (p, q, eps = 1e-6) => { near(p[0], q[0], eps); near(p[1], q[1], eps); };
const ids = prefix => i => prefix + i;
const draftOf = (...strokes) => strokes.reduce((d, s) => addStroke(d, s), emptyDraft());

test('cắt đoạn thừa giữa hai giao điểm chỉ xóa phần được chạm', () => {
  const d = draftOf({ id: 'h', kind: 'line', points: [[0, 0], [30, 0]] }, { id: 'a', kind: 'line', points: [[10, -5], [10, 5]] }, { id: 'b', kind: 'line', points: [[20, -5], [20, 5]] });
  const r = trimAt(d, [15, 0.2], 1, ids('t'));
  assert.equal(r.strokes.some(s => s.id === 'h'), false);
  const parts = r.strokes.filter(s => s.id.startsWith('t'));
  assert.equal(parts.length, 2);
  nearPt(parts[0].points[0], [0, 0]); nearPt(parts[0].points[1], [10, 0]);
  nearPt(parts[1].points[0], [20, 0]); nearPt(parts[1].points[1], [30, 0]);
  // Chạm đoạn đầu ngoài cùng: chỉ cắt từ đầu tới giao điểm thứ nhất.
  const r2 = trimAt(d, [3, 0], 1, ids('u'));
  const left = r2.strokes.filter(s => s.id.startsWith('u'));
  assert.equal(left.length, 1);
  nearPt(left[0].points[0], [10, 0]); nearPt(left[0].points[1], [30, 0]);
  // Đoạn đứng chỉ còn phần dưới giao điểm.
  const half = trimAt(d, [10, 4], 1, ids('x')).strokes.find(s => s.id === 'x0');
  nearPt(half.points[0], [10, -5]); nearPt(half.points[1], [10, 0]);
  // Đoạn không giao với nét nào bị xóa cả nét.
  const lone = draftOf({ id: 'l', kind: 'line', points: [[0, 10], [5, 10]] });
  assert.equal(trimAt(lone, [2, 10], 1, ids('y')).strokes.length, 0);
  assert.throws(() => trimAt(d, [50, 50], 1, ids('z')), /Chạm gần/);
});

test('cắt cạnh đa giác và đường tròn bằng nét giao', () => {
  const d = draftOf({ id: 'sq', kind: 'polygon', points: [[0, 0], [10, 0], [10, 10], [0, 10]] }, { id: 'c', kind: 'line', points: [[5, -5], [5, 5]] });
  const r = trimAt(d, [7, 0], 1, ids('p'));
  const open = r.strokes.find(s => s.id === 'p0');
  assert.equal(open.kind, 'polyline');
  nearPt(open.points[0], [10, 0]); nearPt(open.points.at(-1), [5, 0]);
  assert.equal(open.points.length, 5);
  // Đường tròn bị hai đường thẳng cắt thành cung còn lại.
  const ring = draftOf({ id: 'o', kind: 'circle', points: [[0, 0], [10, 0]] }, { id: 'v', kind: 'line', points: [[0, -20], [0, 20]] });
  const arcR = trimAt(ring, [10, 0], 1, ids('k'));
  const arc = arcR.strokes.find(s => s.id === 'k0');
  assert.equal(arc.kind, 'arcCenter');
  near(arc.params.sweepDeg, 180);
  nearPt(arc.points[1], [0, 10]);
  const pts = strokeVertices(arc);
  assert.ok(pts.every(p => p[0] <= 1e-6), 'cung còn lại nằm bên trái');
  // Cung bị cắt tiếp thành hai cung nhỏ.
  const cut2 = trimAt(addStroke(arcR, { id: 'hz', kind: 'line', points: [[-20, 5], [20, 5]] }), [-10, 0], 1, ids('m'));
  const small = cut2.strokes.filter(s => s.id.startsWith('m'));
  assert.equal(small.length, 1);
  assert.equal(strokeAt(ring, [0.3, 5], 1).stroke.id, 'v');
});

test('kéo dài đoạn tới nét gần nhất phía trước, báo khi không có', () => {
  const d = draftOf({ id: 'l', kind: 'line', points: [[0, 0], [5, 0]] }, { id: 'w', kind: 'line', points: [[12, -5], [12, 5]] }, { id: 'w2', kind: 'line', points: [[20, -5], [20, 5]] });
  const r = extendAt(d, [4.8, 0.1], 1);
  nearPt(r.strokes[0].points[1], [12, 0]);
  nearPt(r.strokes[0].points[0], [0, 0]);
  assert.throws(() => extendAt(d, [0.2, 0], 1), /Không có nét/);
  const circ = draftOf({ id: 'l', kind: 'polyline', points: [[-3, 3], [0, 0], [3, 0]] }, { id: 'o', kind: 'circle', points: [[10, 0], [12, 0]] });
  nearPt(extendAt(circ, [3, 0], 1).strokes[0].points[2], [8, 0]);
});

test('đường song song giữ khoảng cách, nối góc và tạo hai phía', () => {
  const d = draftOf({ id: 'p', kind: 'polygon', points: [[0, 0], [10, 0], [10, 10], [0, 10]] }, { id: 'o', kind: 'circle', points: [[0, 0], [5, 0]] }, { id: 'l', kind: 'polyline', points: [[0, 0], [10, 0], [10, 10]] });
  const r = offsetStroke(d, 'p', -2, false, ids('n'));
  const off = r.strokes.find(s => s.id === 'n0');
  // Đa giác vẽ ngược chiều kim đồng hồ, lệch âm là ra ngoài.
  assert.deepEqual(off.points.map(p => p.map(v => Math.round(v * 1e6) / 1e6)), [[-2, -2], [12, -2], [12, 12], [-2, 12]]);
  const both = offsetStroke(d, 'l', 1, true, ids('b'));
  const [left, right] = ['b0', 'b1'].map(id => both.strokes.find(s => s.id === id));
  nearPt(left.points[1], [9, 1]); nearPt(right.points[1], [11, -1]);
  const ring = offsetStroke(d, 'o', 3, false, ids('c')).strokes.find(s => s.id === 'c0');
  nearPt(ring.points[1], [8, 0]);
  assert.throws(() => offsetStroke(d, 'o', -6, false, ids('c')), /bán kính/);
  assert.throws(() => offsetStroke(d, 'p', 0, false, ids('c')), /khác 0/);
});

test('đối xứng qua trục giữ khoảng cách và sao chép theo dãy không nhân đôi nét gốc', () => {
  const d = draftOf({ id: 'ax', kind: 'line', points: [[0, -10], [0, 10]] }, { id: 'p', kind: 'polyline', points: [[2, 0], [5, 3], [7, 1]] }, { id: 'a', kind: 'arcCenter', points: [[3, 0], [5, 0]], params: { sweepDeg: 90 } });
  const r = mirrorStrokes(d, ['p', 'a'], [[0, -10], [0, 10]], ids('m'));
  assert.deepEqual(r.strokes.find(s => s.id === 'm0').points, [[-2, 0], [-5, 3], [-7, 1]]);
  const arc = r.strokes.find(s => s.id === 'm1');
  assert.equal(arc.params.sweepDeg, -90);
  nearPt(strokeVertices(arc).at(-1), [-3, 2]);
  // Trục nghiêng: chữ nhật thành đa giác để giữ đúng hình.
  const rect = draftOf({ id: 'r', kind: 'rectangle', points: [[1, 0], [3, 1]] });
  const diag = mirrorStrokes(rect, ['r'], [[0, 0], [1, 1]], ids('d')).strokes.find(s => s.id === 'd0');
  assert.equal(diag.kind, 'polygon');
  nearPt(diag.points[0], [0, 1]);
  assert.throws(() => mirrorStrokes(draftOf({ id: 'e', kind: 'ellipse', points: [[0, 0], [3, 1]] }), ['e'], [[0, 0], [1, 1]], ids('d')), /Elip/);
  const pat = patternStrokes(d, ['p'], 4, 10, 0, (k, i) => 'c' + k + '_' + i);
  assert.equal(pat.strokes.length, 6);
  assert.deepEqual(pat.strokes.find(s => s.id === 'c3_0').points[0], [32, 0]);
  assert.equal(pat.strokes.filter(s => JSON.stringify(s.points[0]) === '[2,0]').length, 1);
  assert.throws(() => patternStrokes(d, ['p'], 1, 10, 0, () => 'x'), /Số lượng/);
  assert.throws(() => patternStrokes(d, ['p'], 3, 0, 0, () => 'x'), /Bước/);
});
