import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { OcctAdapter } from '../src/kernel/OcctAdapter.ts';
import { replay } from '../src/kernel/replay.ts';
import { lostRefs, snapRefs, snapsOf } from '../src/drawingViews.ts';
import { docPdf, dxf, pageSvg } from '../src/drawing.ts';
import { anchorOf, hatch, hitTest, layoutSheet, markValue, moveSheet, newDrawing, newSheet, parseScale, parseTolerance, patchSheet, removeView, sanitizeDrawing, scaleText, sourceKey, sourceOf, sourcesOf, toleranceText } from '../src/sheets.ts';
import { sanitizeItems } from '../src/itemState.ts';

let kernel;
before(async () => {
  const w = await readFile(new URL('../node_modules/occt-wasm/dist/occt-wasm.wasm', import.meta.url));
  kernel = new OcctAdapter({ wasm: w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) });
  await kernel.initialize();
});
after(() => kernel.dispose());
const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const prim = (id, kind, size, position = [0, 0, 0], rotationDeg = [0, 0, 0]) => ({ id, type: 'primitive', name: id, suppressed: false, kind, width: size[0], depth: size[1], height: size[2], position, rotationDeg, outputBodyId: id });
// Đế 60×40×20 có một lỗ xuyên Ø10 tại x = 12.
const plate = (w = 60) => [prim('a', 'box', [w, 40, 20]), prim('k', 'cylinder', [10, 10, 40], [12, 0, -10]), { id: 'm', type: 'boolean', name: 'm', suppressed: false, operation: 'subtract', targetBodyId: 'a', toolBodyIds: ['k'], keepOriginals: false }];
async function project(doc, steps, refs = []) {
  const bodies = await replay(kernel, steps), views = {};
  for (const [key, s] of Object.entries(sourcesOf(doc))) {
    try { views[key] = { drawing: await kernel.projectView2D(bodies.map(b => b.bodyId), s.direction, s.up, s.cut), snaps: snapsOf(bodies, s) }; }
    catch (e) { views[key] = { error: e.message }; }
  }
  return { views, refs: snapRefs(bodies, Object.values(views).flatMap(v => v.snaps ? [v.snaps] : [])), lost: lostRefs(bodies, refs) };
}
const lineBox = (prims, s) => prims.filter(p => p.t === 'line' && p.s === s).reduce((b, p) => [Math.min(b[0], p.a[0], p.b[0]), Math.min(b[1], p.a[1], p.b[1]), Math.max(b[2], p.a[0], p.b[0]), Math.max(b[3], p.a[1], p.b[1])], [1e9, 1e9, -1e9, -1e9]);
const view = (l, id) => l.views.find(v => v.view.id === id);

test('khổ giấy, tỷ lệ và phép chiếu: chiều dài trên giấy đúng tỷ lệ, hình bằng và cạnh đổi chỗ', async () => {
  let doc = patchSheet(newDrawing('Đế máy'), 0, { paper: 'A2', scale: parseScale('1:2') });
  const data = await project(doc, plate());
  const first = layoutSheet(doc, 0, data), b = lineBox(view(first, 'front').prims, 'thick');
  assert.deepEqual([first.width, first.height], [594, 420]); near(b[2] - b[0], 30); near(b[3] - b[1], 10);
  const at = (l, id) => { const [x0, y0, x1, y1] = lineBox(view(l, id).prims, 'thick'); return [(x0 + x1) / 2, (y0 + y1) / 2]; };
  assert.ok(at(first, 'top')[1] < at(first, 'front')[1]); assert.ok(at(first, 'right')[0] < at(first, 'front')[0]);
  near(at(first, 'top')[0], at(first, 'front')[0]); near(at(first, 'right')[1], at(first, 'front')[1]);
  const third = layoutSheet(patchSheet(doc, 0, { angle: 'third' }), 0, data);
  assert.ok(at(third, 'top')[1] > at(third, 'front')[1]); assert.ok(at(third, 'right')[0] > at(third, 'front')[0]);
  assert.equal(parseScale('2 : 1'), 2); assert.equal(scaleText(.5), '1:2'); assert.equal(scaleText(2.5), '2,5:1'); assert.throws(() => parseScale('0:1'));
  doc = patchSheet(doc, 0, { scale: 20 });
  assert.match(layoutSheet(doc, 0, data).warnings[0], /vượt ra ngoài khung/);
  assert.equal(layoutSheet(patchSheet(doc, 0, { scale: undefined, paper: 'A4' }), 0, data).scale, 1);
});

test('số đo giữ giá trị mô hình khi đổi tỷ lệ, tự cập nhật khi sửa khối và báo khi mất liên kết', async () => {
  let doc = newDrawing('x');
  const data = await project(doc, plate()), l = layoutSheet(doc, 0, data), top = view(l, 'top');
  const paper = p => [top.origin[0] + p[0] * top.scale, top.origin[1] + p[1] * top.scale];
  const pick = (p, want) => { const h = hitTest(l, paper(p), want); assert.equal(h?.view, 'top'); return anchorOf(h, data.refs); };
  const left = pick([-30, 20], 'point'), right = pick([30, 20], 'point'), hole = pick([17, 0], 'circle'), side = pick([-30, 5], 'line'), upper = pick([0, 20], 'line');
  const marks = [
    { id: 'a', view: 'top', type: 'length', dir: 'h', a: left, b: right, at: [0, 10], tol: { up: .1, down: -.1 } },
    { id: 'b', view: 'top', type: 'length', dir: 'h', a: left, b: hole, at: [0, 18], tol: { up: .2, down: 0 } },
    { id: 'c', view: 'top', type: 'diameter', a: hole, at: [12, 12] }, { id: 'd', view: 'top', type: 'radius', a: hole, at: [-12, 12] },
    { id: 'e', view: 'top', type: 'angle', a: side, b: upper, at: [8, -8] }, { id: 'f', view: 'top', type: 'rough', a: upper, text: 'Ra 3,2', at: [0, 5] },
    { id: 'g', view: 'top', type: 'note', a: hole, text: 'Lỗ bắt vít\nkhoan suốt', at: [20, -20] }];
  doc = patchSheet(doc, 0, { marks });
  const value = (d, id, from = data) => markValue(d.sheets[0].marks.find(m => m.id === id), from.views[sourceKey(sourceOf(d.sheets[0], d.sheets[0].views[1]))].snaps);
  const refs = marks.flatMap(m => [m.a.ref, ...(m.b ? [m.b.ref] : [])]);
  for (const scale of [1, .5]) {
    const d = patchSheet(doc, 0, { scale }), page = layoutSheet(d, 0, data);
    assert.equal(view(page, 'top').marks.length, 7); assert.deepEqual(page.lost, []);
    near(value(d, 'a'), 60); near(value(d, 'b'), 42); near(value(d, 'c'), 10); near(value(d, 'd'), 5); near(value(d, 'e'), 90);
    const dim = view(page, 'top').marks[0].prims.filter(p => p.t === 'line').map(p => Math.abs(p.a[0] - p.b[0]));
    near(Math.max(...dim), 60 * scale);
  }
  const wide = await project(doc, plate(80), refs);
  assert.deepEqual(wide.lost, []); near(value(doc, 'a', wide), 80); near(value(doc, 'c', wide), 10);
  const other = await project(doc, [prim('a', 'cylinder', [40, 40, 20])], refs);
  assert.equal(layoutSheet(doc, 0, other).lost.length, 7);
  const kept = sanitizeItems(JSON.parse(JSON.stringify({ bodies: {}, groups: [], drawing: doc }))).drawing;
  assert.deepEqual(kept, JSON.parse(JSON.stringify(doc)));
  assert.equal(layoutSheet(kept, 0, data).views[1].marks.length, 7);
});

test('dung sai: đối xứng, hai giới hạn và đầu vào sai', () => {
  assert.deepEqual(toleranceText({ up: .1, down: -.1 }), { inline: ' ±0,1' });
  assert.deepEqual(toleranceText({ up: .02, down: -.01 }), { up: '+0,02', down: '-0,01' });
  assert.deepEqual(toleranceText(parseTolerance('0,2', '0')), { up: '+0,2', down: '0' });
  assert.equal(parseTolerance('', ' '), undefined);
  assert.throws(() => parseTolerance('-1', '1'), /Giới hạn trên/); assert.throws(() => parseTolerance('a', ''), /phải là số/);
});

test('hình cắt gạch đúng phần đặc, chừa lỗ; hình trích phóng to đúng tỷ lệ; hình trục đo', async () => {
  let doc = newDrawing('x');
  doc = patchSheet(doc, 0, { scale: 1, views: [...doc.sheets[0].views, { id: 'i', kind: 'iso' }, { id: 's', kind: 'section', of: 'front', line: 'v', cut: 12, at: [60, 60] }, { id: 'd', kind: 'detail', of: 'top', center: [12, 0], radius: 8, scale: 3, at: [150, 90] }] });
  const data = await project(doc, plate()), l = layoutSheet(doc, 0, data), s = view(l, 's');
  // Mặt cắt qua tâm lỗ: rộng 40, cao 20, khoảng trống 10 ở giữa.
  const frame = lineBox(s.prims, 'thick'); near(frame[2] - frame[0], 40); near(frame[3] - frame[1], 20);
  const lines = s.prims.filter(p => p.s === 'hatch'), middle = (frame[0] + frame[2]) / 2;
  assert.ok(lines.length > 10);
  for (const p of lines) assert.ok(Math.min(p.a[0], p.b[0]) > middle + 5 - 1e-3 || Math.max(p.a[0], p.b[0]) < middle - 5 + 1e-3);
  const total = hatch([[0, 0], [10, 0], [10, 10], [0, 10]].map((a, i, r) => ({ a, b: r[(i + 1) % 4] })), .1).reduce((n, p) => n + Math.hypot(p.a[0] - p.b[0], p.a[1] - p.b[1]), 0);
  near(total * .1, 100, .5);
  const d = view(l, 'd'), hole = lineBox(d.prims, 'thick'); near(hole[2] - hole[0], 30, .05);
  assert.ok(view(l, 'i').prims.length > 20); assert.ok(!view(l, 'i').error);
  // Đường cắt ra ngoài khối thì báo lỗi riêng ở hình đó.
  const off = patchSheet(doc, 0, { views: doc.sheets[0].views.map(v => v.id === 's' ? { ...v, cut: 500 } : v) });
  assert.match(view(layoutSheet(off, 0, await project(off, plate())), 's').error, /không đi qua vật liệu/);
  const left = removeView(doc.sheets[0], 'front'); assert.deepEqual(left.views.map(v => v.id), ['top', 'right', 'i', 'd']);
});

test('PDF nhiều trang đúng thứ tự và kích thước, chữ tiếng Việt thành đường bao', async () => {
  let doc = newDrawing('Giá đỡ ống');
  doc = { ...doc, title: { ...doc.title, author: 'Nguyễn Văn Ả', material: 'Thép C45' }, sheets: [...doc.sheets, { ...newSheet('t2', 'Trang hai'), paper: 'A1' }] };
  const data = await project(doc, plate());
  const pages = d => d.sheets.map((_, i) => layoutSheet(d, i, data)), boxes = text => [...text.matchAll(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(m => Math.round(m[1] / 72 * 25.4));
  const file = docPdf(pages(doc));
  assert.deepEqual(boxes(file), [297, 841]); assert.deepEqual(boxes(docPdf(pages(moveSheet(doc, 0, 1)))), [841, 297]);
  assert.ok(/^[\x00-\x7f]*$/.test(file)); assert.match(file, /\/Count 2/);
  const start = parseInt(file.split('startxref\n')[1]); assert.ok(file.startsWith('xref', start));
  [...file.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => assert.ok(file.startsWith(i + 1 + ' 0 obj', Number(m[1]))));
  for (const m of file.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.ok(file.startsWith('endstream', m.index + m[0].length + Number(m[1])));
  const svg = pageSvg(pages(doc)[0], true, 'v:top'); assert.match(svg, /data-id="v:front"/); assert.doesNotMatch(svg, /NaN|undefined|Infinity/); assert.doesNotMatch(file, /NaN|undefined|Infinity/);
});

test('DXF giữ đường tròn, cung, elip và đường cong trơn', async () => {
  const bodies = await replay(kernel, plate()), count = (text, type) => text.split('\r\n').filter((v, i, r) => v === type && r[i - 1] === '0').length;
  const top = await kernel.projectView2D(bodies.map(b => b.bodyId), [0, 0, 1], [0, 1, 0]), file = dxf(top, false);
  assert.equal(count(file, 'CIRCLE'), 1); assert.equal(count(file, 'LINE'), 4); assert.equal(count(file, 'SPLINE'), 0);
  const rows = file.split('\r\n'), at = rows.indexOf('AcDbCircle'); assert.deepEqual(rows.slice(at + 1, at + 9), ['10', '12', '20', '0', '30', '0', '40', '5']);
  const iso = dxf(await kernel.projectView2D(bodies.map(b => b.bodyId), [1, -1, 1], [0, 0, 1]), false); assert.ok(count(iso, 'ELLIPSE') >= 1);
const [arc] = await replay(kernel, [{ id: 'q', type: 'sweep', name: 'q', suppressed: false, outline: { kind: 'circle', points: [[0, 0], [2, 0]] }, path: [[0, 0], [5, 10], [-5, 25], [8, 40]], curve: 'spline' }]);
  const curve = dxf(await kernel.projectView2D([arc.bodyId], [0, -1, 0], [0, 0, 1]), false); assert.ok(count(curve, 'SPLINE') >= 1);
  const handles = rows.filter((v, i) => i % 2 && rows[i - 1] === '5' && i > 12).concat(rows.filter((v, i) => i % 2 && rows[i - 1] === '105')); assert.equal(new Set(handles).size, handles.length);
  assert.equal(rows.length % 2, 1);
});

test('tài liệu hỏng được lọc an toàn', () => {
  assert.equal(sanitizeDrawing(null), undefined); assert.equal(sanitizeDrawing({ sheets: [] }), undefined);
  const d = sanitizeDrawing({ title: 5, sheets: [{ id: 't', paper: 'A9', scale: -1, views: [{ id: 'a', kind: 'toString' }, { id: 's', kind: 'section', of: 'x', line: 'v', cut: 1 }, { id: 'f', kind: 'front' }], marks: [{ id: 'q', view: 'f', type: 'note', at: [0, 0] }] }] });
  assert.equal(d.sheets[0].paper, 'A4'); assert.deepEqual(d.sheets[0].views, [{ id: 'f', kind: 'front' }]); assert.deepEqual(d.sheets[0].marks, []); assert.equal(d.sheets[0].scale, undefined);
});
