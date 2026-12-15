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

import { arcThroughPoints, setRegularSides, setArcSweep, setSlot, strokeVertices } from '../src/sketchDoc.ts';
import { makeProfile } from '../src/profiles.ts';
const close = (a, b, e = 1e-9) => Math.abs(a - b) < e;

test('Cung tròn qua ba điểm đi qua cả ba điểm và báo lỗi khi thẳng hàng', () => {
  const a = arcThroughPoints([10, 0], [0, 10], [-10, 0]);
  assert.ok(close(a.center[0], 0) && close(a.center[1], 0) && close(a.radius, 10));
  assert.ok(close(a.sweepDeg, 180), 'Ngược chiều kim đồng hồ qua điểm giữa phía trên');
  assert.ok(close(arcThroughPoints([10, 0], [0, -10], [-10, 0]).sweepDeg, -180), 'Theo chiều kim đồng hồ qua điểm giữa phía dưới');
  const d = addStroke(emptyDraft(), { id: 'c', kind: 'arc3', points: [[10, 0], [0, 10], [-10, 0]] });
  const pts = strokeVertices(d.strokes[0]);
  assert.ok(pts.every(([x, y]) => close(Math.hypot(x, y), 10, 1e-6)));
  assert.ok(pts.some(([x, y]) => close(x, 0, 1e-6) && close(y, 10, 1e-6)), 'Đi qua điểm giữa');
  assert.ok(pathOf(d.strokes[0]), 'Cung là nét mở dùng làm đường dẫn');
  assert.throws(() => arcThroughPoints([0, 0], [5, 5], [10, 10]), /thẳng hàng/);
  assert.throws(() => addStroke(emptyDraft(), { id: 'x', kind: 'arc3', points: [[0, 0], [1, 1], [2, 2]] }), /thẳng hàng/);
});

test('Cung theo tâm, bán kính và góc quét cả hai chiều', () => {
  let d = addStroke(emptyDraft(), { id: 'a', kind: 'arcCenter', points: [[0, 0], [5, 0]], params: { sweepDeg: 90 } });
  let end = strokeVertices(d.strokes[0]).at(-1);
  assert.ok(close(end[0], 0, 1e-9) && close(end[1], 5, 1e-9));
  d = setArcSweep(d, 'a', -90);
  end = strokeVertices(d.strokes[0]).at(-1);
  assert.ok(close(end[0], 0, 1e-9) && close(end[1], -5, 1e-9));
  assert.ok(close(strokeLength(d.strokes[0]), 2 * Math.PI * 5 / 4, 1e-2));
  assert.throws(() => setArcSweep(d, 'a', 0));
});

test('Chữ nhật từ tâm giữ tâm, chữ nhật ba điểm vuông góc', () => {
  const d = addStroke(addStroke(emptyDraft(), { id: 'c', kind: 'rectCenter', points: [[5, 5], [15, 10]] }), { id: 't', kind: 'rect3', points: [[0, 0], [10, 10], [0, 20]] });
  const p = makeProfile(profileOf(d.strokes[0]), 'p');
  assert.ok(close(p.centroid.x, 5) && close(p.centroid.y, 5) && close(p.areaMm2, 20 * 10));
  const [a, b, c, e] = strokeVertices(d.strokes[1]);
  const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
  assert.ok(close(dot, 0), 'Cạnh thứ hai vuông góc cạnh đầu');
  assert.ok(close(Math.hypot(c[0] - b[0], c[1] - b[1]), Math.SQRT2 * 10), 'Chiều cao là khoảng cách vuông góc của điểm thứ ba');
  assert.ok(close(makeProfile(profileOf(d.strokes[1]), 'q').areaMm2, Math.hypot(10, 10) * Math.SQRT2 * 10));
  assert.ok(e);
});

test('Đa giác đều đổi từ 5 sang 6 cạnh, các cạnh bằng nhau', () => {
  let d = addStroke(emptyDraft(), { id: 'g', kind: 'regular', points: [[0, 0], [10, 0]], params: { sides: 5 } });
  const sides = s => { const v = strokeVertices(s); return v.map((p, i) => Math.hypot(v[(i + 1) % v.length][0] - p[0], v[(i + 1) % v.length][1] - p[1])); };
  assert.equal(sides(d.strokes[0]).length, 5);
  d = setRegularSides(d, 'g', 6);
  const six = sides(d.strokes[0]);
  assert.equal(six.length, 6);
  assert.ok(six.every(l => close(l, 10, 1e-9)), 'Lục giác đều cạnh bằng bán kính');
  assert.throws(() => setRegularSides(d, 'g', 2));
});

test('Rãnh hai đầu tròn sửa được bề rộng và chiều dài', () => {
  let d = addStroke(emptyDraft(), { id: 's', kind: 'slot', points: [[0, 0], [30, 0]], params: { width: 10 } });
  const area = s => makeProfile(profileOf(s), 'r').areaMm2;
  const exact = (w, l) => w * l + Math.PI * (w / 2) ** 2;
  assert.ok(Math.abs(area(d.strokes[0]) - exact(10, 30)) / exact(10, 30) < 0.01);
  d = setSlot(d, 's', 6, 40);
  assert.ok(Math.abs(area(d.strokes[0]) - exact(6, 40)) / exact(6, 40) < 0.01);
  const v = strokeVertices(d.strokes[0]);
  assert.ok(close(Math.max(...v.map(p => p[0])), 43, 1e-9) && close(Math.min(...v.map(p => p[0])), -3, 1e-9));
  assert.ok(close(Math.max(...v.map(p => p[1])), 3, 1e-9), 'Cạnh thẳng tiếp tuyến hai cung');
});

import { arcByRadius } from '../src/sketchDoc.ts';

test('Cung nhỏ xa gốc và cung ba điểm bất đối xứng giữ đúng điểm giữa ở cả hai chiều',()=>{
  const points=[[90001,90000],[90000.8,90000.6],[89999,90000]];
  for(const list of [points,[...points].reverse()]){
    const arc={id:'test',kind:'arc3',points:list};
    const path=pathOf(arc);
    assert.deepEqual(path[0],list[0]);
    assert.deepEqual(path.at(-1),list[2]);
    assert.ok(path.some(p=>p[0]===list[1][0]&&p[1]===list[1][1]));
    assert.ok(Math.abs(strokeLength(arc)-Math.PI)<1e-8);
  }
  assert.throws(()=>arcByRadius([0,0],-10),/Bán kính/);
});

test('Tệp My3D lưu sáu loại nét, góc âm, kích thước, tay nắm và đường dẫn quét',()=>{
  let d=emptyDraft();
  for(const [kind,points] of [
    ['line',[[0,0],[3,4]]],
    ['polyline',[[0,0],[0,10],[10,10],[10,20]]],
    ['arc3',[[5,0],[3,4],[-5,0]]],
    ['arcCenter',arcByRadius([2,3],12)],
    ['spline',[[0,0],[10,8],[20,-4],[32,2]]],
    ['bezier',[[0,0],[5,10],[15,10],[20,0]]]
  ])d=addStroke(d,{id:kind,kind,points,...(kind==='arcCenter'?{params:{sweepDeg:-90}}:{})});
  d=setLineLength(d,'line',25.5);
  d=movePoint(d,'spline',1,[10,12]);
  d=movePoint(d,'bezier',1,[5,20]);
  const file=parseMy3dFile(serializeCadDocument({name:'Sáu nét',unit:'mm',steps:[],sketch:d}));
  assert.ok(file.ok,file.error);
  const saved=file.document.sketch.strokes;
  assert.deepEqual(saved.map(pathOf),d.strokes.map(pathOf));
  assert.ok(Math.abs(strokeLength(saved[0])-25.5)<1e-9);
  assert.equal(pathOf(saved[1]).length,4);
  assert.ok(Math.abs(strokeLength(saved[3])-6*Math.PI)<1e-8);
  assert.ok(Math.abs(pathOf(saved[3]).at(-1)[1]+9)<1e-9);
});

test('Giữ tâm khi kéo góc chữ nhật và kiểm tra tiếp tuyến rãnh nghiêng sau đổi kích thước',()=>{
  let d=addStroke(emptyDraft(),{id:'r',kind:'rectCenter',points:[[5,5],[15,10]]});
  d=movePoint(d,'r',1,[25,13]);
  const rect=makeProfile(profileOf(d.strokes[0]),'rect');
  assert.deepEqual([rect.centroid.x,rect.centroid.y,rect.areaMm2],[5,5,640]);
  d=addStroke(d,{id:'slot',kind:'slot',points:[[3,-2],[6,2]],params:{width:2}});
  d=setSlot(d,'slot',8,25);
  const read=parseMy3dFile(serializeCadDocument({name:'Thử rãnh',unit:'mm',steps:[],sketch:d}));
  assert.ok(read.ok,read.error);
  const slot=read.document.sketch.strokes[1], [a,b]=slot.points;
  const v=strokeVertices(slot),half=v.length/2;
  for(const [p,q] of [[v[0],v.at(-1)],[v[half-1],v[half]]]){
    const x=p[0]-q[0],y=p[1]-q[1];
    assert.ok(close(Math.hypot(x,y),25));
    for(const [point,center] of [[p,b],[q,a]]){
      const dx=point[0]-center[0],dy=point[1]-center[1];
      assert.ok(close(Math.hypot(dx,dy),4));
      assert.ok(close(dx*x+dy*y,0));
    }
  }
});
