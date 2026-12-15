// Bản vẽ kỹ thuật nhiều trang: khổ giấy, tỷ lệ, khung tên, hình chiếu, hình cắt, hình trích và ghi chú.
// Tài liệu chỉ lưu cách trình bày; nét vẽ và số đo luôn tính lại từ mô hình. Toạ độ giấy tính bằng mm, gốc ở góc dưới trái.
import type { ProjectedDrawing2D } from './cad/kernelInterface.ts';
import { sanitizePins, type MeasureRef } from './measure.ts';
import { MAIN_VIEWS, refKey, sectionSource, type MainView, type P2, type Snap, type ViewData, type ViewSource } from './drawingViews.ts';
import { hasGlyph, MAX_TEXT, textRegions, textWidth, type Contour } from './textOutline.ts';

export type Paper = 'A4' | 'A3' | 'A2' | 'A1';
export const PAPERS: Record<Paper, P2> = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594] };
export type Angle = 'first' | 'third';
type Base = { id: string; at?: P2; scale?: number };
export type SheetView = Base & ({ kind: MainView }
  | { kind: 'section'; of: string; line: 'v' | 'h'; cut: number }
  | { kind: 'detail'; of: string; center: P2; radius: number });
// Điểm neo: đỉnh, tâm đường tròn, hoặc một vị trí trên cạnh thẳng theo tỷ lệ f.
export type Anchor = { ref: MeasureRef; f?: number };
export type Tolerance = { up: number; down: number };
export type Mark = { id: string; view: string; at: P2 } & (
  | { type: 'length'; dir: 'free' | 'h' | 'v'; a: Anchor; b: Anchor; tol?: Tolerance }
  | { type: 'angle'; a: Anchor; b: Anchor; tol?: Tolerance }
  | { type: 'diameter'; a: Anchor; tol?: Tolerance }
  | { type: 'radius'; a: Anchor; tol?: Tolerance }
  | { type: 'rough'; a: Anchor; text: string }
  | { type: 'note'; a: Anchor; text: string });
export type Sheet = { id: string; name: string; paper: Paper; angle: Angle; scale?: number; hidden: boolean; centers: boolean; body?: string; views: SheetView[]; marks: Mark[] };
export type TitleBlock = { project: string; author: string; material: string; revision: string };
export type DrawingDoc = { title: TitleBlock; sheets: Sheet[] };
export const MAX_SHEETS = 20, MAX_SHEET_VIEWS = 12, MAX_MARKS = 120;
export const VIEW_LABELS: Record<SheetView['kind'], string> = { front: 'Hình đứng', top: 'Hình bằng', right: 'Hình cạnh', iso: 'Trục đo', section: 'Hình cắt', detail: 'Hình trích' };

export const newSheet = (id: string, name: string, body?: string): Sheet => ({
  id, name, paper: 'A4', angle: 'first', hidden: true, centers: true, ...(body ? { body } : {}), marks: [],
  views: [{ id: 'front', kind: 'front' }, { id: 'top', kind: 'top' }, { id: 'right', kind: 'right' }],
});
export const newDrawing = (project: string, body?: string): DrawingDoc => ({ title: { project, author: '', material: '', revision: 'A' }, sheets: [newSheet('t1', 'Trang 1', body)] });

// ---- Tỷ lệ ----
const STANDARD_SCALES = [2, 1, .5, .2, .1, .05, .02, .01, .005, .002, .001, .0005, .0002, .0001];
const tidy = (n: number) => String(Number(n.toFixed(4))).replace('.', ',');
export const scaleText = (s: number) => s >= 1 ? tidy(s) + ':1' : '1:' + tidy(1 / s);
export function parseScale(text: string): number {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*[:/]\s*(\d+(?:[.,]\d+)?)\s*$/.exec(text);
  const a = m ? Number(m[1].replace(',', '.')) : NaN, b = m ? Number(m[2].replace(',', '.')) : NaN, s = a / b;
  if (!(s >= .0001 && s <= 100)) throw Error('Nhập tỷ lệ dạng 1:2 hoặc 2:1, trong khoảng 1:10000 đến 100:1.');
  return s;
}

// ---- Nguồn chiếu ----
const viewOf = (sheet: Sheet, id: string) => sheet.views.find(v => v.id === id);
export function sourceOf(sheet: Sheet, view: SheetView): ViewSource {
  const body = sheet.body ? { body: sheet.body } : {};
  if (view.kind === 'detail' || view.kind === 'section') {
    const parent = viewOf(sheet, view.of);
    if (!parent || parent.kind === 'detail') throw Error('Hình gốc không còn trên trang.');
    const source = sourceOf(sheet, parent);
    return view.kind === 'detail' ? source : { ...sectionSource(source, view.line, view.cut), ...body };
  }
  return { ...MAIN_VIEWS[view.kind], ...body };
}
export const sourceKey = (s: ViewSource) => JSON.stringify([s.direction.map(v => v + 0), s.up.map(v => v + 0), s.cut ?? null, s.body ?? null]);
export function sourcesOf(doc: DrawingDoc): Record<string, ViewSource> {
  const out: Record<string, ViewSource> = {};
  for (const sheet of doc.sheets) for (const v of sheet.views) { const s = sourceOf(sheet, v); out[sourceKey(s)] = s; }
  return out;
}
export const refsOf = (doc: DrawingDoc): MeasureRef[] => doc.sheets.flatMap(s => s.marks.flatMap(m => [m.a.ref, ...('b' in m ? [m.b.ref] : [])]));
export type Projections = { views: Record<string, ViewData | { error: string }>; refs: Record<string, MeasureRef>; lost: string[] };

// ---- Nét vẽ trên giấy ----
export type Style = 'thick' | 'hidden' | 'thin' | 'center' | 'hatch' | 'cut';
export type Box = [number, number, number, number];
export type Prim = { t: 'line'; s: Style; a: P2; b: P2 } | { t: 'fill'; shape: Contour[] };
export type PlacedMark = { id: string; prims: Prim[]; tag: P2; box: Box };
export type Placed = { view: SheetView; scale: number; origin: P2; center: P2; box: Box; prims: Prim[]; snaps: Snap[]; error?: string; marks: PlacedMark[] };
export type PageLayout = { width: number; height: number; scale: number; frame: Prim[]; views: Placed[]; lost: string[]; warnings: string[] };
const MARGIN = 10, TITLE_W = 180, TITLE_H = 32;

const add = (a: P2, b: P2): P2 => [a[0] + b[0], a[1] + b[1]], sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const mul = (a: P2, k: number): P2 => [a[0] * k, a[1] * k], dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1], len = (a: P2) => Math.hypot(a[0], a[1]);
const unit = (a: P2): P2 => { const n = len(a); return n > 1e-9 ? mul(a, 1 / n) : [1, 0]; };
const perp = (a: P2): P2 => [-a[1], a[0]], mid = (a: P2, b: P2): P2 => mul(add(a, b), .5);
const line = (a: P2, b: P2, s: Style = 'thin'): Prim => ({ t: 'line', s, a, b });
function arrow(tip: P2, dir: P2): Prim {
  const d = unit(dir), n = mul(perp(d), .5), back = sub(tip, mul(d, 3));
  return { t: 'fill', shape: [{ start: tip, segments: [{ to: add(back, n) }, { to: sub(back, n) }, { to: tip }] }] };
}
function ring(c: P2, r: number, s: Style, from = 0, to = 2 * Math.PI): Prim[] {
  const n = Math.max(6, Math.ceil(Math.abs(to - from) / (Math.PI / 36)));
  const at = (i: number): P2 => { const a = from + (to - from) * i / n; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; };
  return Array.from({ length: n }, (_, i) => line(at(i), at(i + 1), s));
}
// Chữ vẽ bằng đường bao của phông tiếng Việt đi kèm, nên PDF và SVG hiện đúng dấu trên mọi máy.
export const readable = (text: string) => [...text.normalize('NFC').replace(/−/g, '-')].map(c => hasGlyph(c) ? c : '?').join('');
export function textPrims(text: string, size: number, at: P2, align: 'left' | 'center' | 'right' = 'left', angle = 0): Prim[] {
  const value = readable(text), w = textWidth(value, size), cos = Math.cos(angle), sin = Math.sin(angle);
  const out: Prim[] = [], chars = [...value];
  let x = align === 'center' ? -w / 2 : align === 'right' ? -w : 0;
  for (let i = 0; i < chars.length; i += MAX_TEXT) {
    const part = chars.slice(i, i + MAX_TEXT).join(''), shift = x;
    const put = ([u, v]: P2): P2 => [at[0] + (u + shift) * cos - v * sin, at[1] + (u + shift) * sin + v * cos];
    if (part.trim()) for (const r of textRegions(part, size)) out.push({ t: 'fill', shape: [r.outer, ...r.holes].map(c => ({ start: put(c.start), segments: c.segments.map(s => ({ to: put(s.to), ...(s.via ? { via: put(s.via) } : {}) })) })) });
    x += textWidth(part, size);
  }
  return out;
}

// Gạch vật liệu 45 độ: mỗi đường gạch cắt biên mặt cắt ở số chẵn lần, phần giữa hai lần cắt là vật liệu.
export function hatch(outline: { a: P2; b: P2 }[], step = 2.5): Prim[] {
  const u: P2 = [Math.SQRT1_2, Math.SQRT1_2], n: P2 = [-Math.SQRT1_2, Math.SQRT1_2], out: Prim[] = [];
  const list = outline.map(({ a, b }) => ({ a: [dot(a, u), dot(a, n)], b: [dot(b, u), dot(b, n)] }));
  let low = Infinity, high = -Infinity;
  for (const e of list) { low = Math.min(low, e.a[1], e.b[1]); high = Math.max(high, e.a[1], e.b[1]); }
  for (let k = Math.ceil(low / step); k * step <= high; k++) {
    // Lệch một lượng rất nhỏ để không đi đúng qua đỉnh.
    const y = k * step + 1.37e-5, hits: number[] = [];
    for (const { a, b } of list) if ((a[1] > y) !== (b[1] > y)) hits.push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]));
    hits.sort((p, q) => p - q);
    for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1] - hits[i] > 1e-3) out.push(line(add(mul(u, hits[i]), mul(n, y)), add(mul(u, hits[i + 1]), mul(n, y)), 'hatch'));
  }
  return out;
}
// Phần đoạn thẳng nằm trong hình tròn.
export function clipToCircle(a: P2, b: P2, c: P2, r: number): [P2, P2] | null {
  const d = sub(b, a), f = sub(a, c), A = dot(d, d), B = dot(f, d), C = dot(f, f) - r * r, D = B * B - A * C;
  if (A < 1e-18 || D <= 0) return null;
  const s = Math.sqrt(D), t0 = Math.max(0, (-B - s) / A), t1 = Math.min(1, (-B + s) / A);
  return t1 > t0 ? [add(a, mul(d, t0)), add(a, mul(d, t1))] : null;
}

// ---- Số đo ----
const value = (n: number) => String(Number(n.toFixed(3)) + 0).replace('.', ',');
export function toleranceText(t?: Tolerance): { inline?: string; up?: string; down?: string } {
  if (!t) return {};
  const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '-' : '') + value(Math.abs(n));
  return t.up === -t.down && t.up > 0 ? { inline: ' ±' + value(t.up) } : { up: sign(t.up), down: sign(t.down) };
}
export function parseTolerance(up: string, down: string): Tolerance | undefined {
  if (!up.trim() && !down.trim()) return undefined;
  const read = (s: string) => Number(s.trim().replace(',', '.') || 0), t = { up: read(up), down: read(down) };
  if (![t.up, t.down].every(v => Number.isFinite(v) && Math.abs(v) < 1e4)) throw Error('Dung sai phải là số.');
  if (t.up <= t.down) throw Error('Giới hạn trên phải lớn hơn giới hạn dưới.');
  return t;
}
const tolWidth = (tol?: Tolerance) => { const t = toleranceText(tol); return t.up ? 1 + Math.max(textWidth(t.up, 1.9), textWidth(t.down!, 1.9)) : textWidth(t.inline ?? '', 3); };
// Số đo kèm dung sai; at là điểm giữa của chân chữ.
function dimText(main: string, tol: Tolerance | undefined, at: P2, angle: number): Prim[] {
  const t = toleranceText(tol), u: P2 = [Math.cos(angle), Math.sin(angle)], n = perp(u);
  if (!t.up) return textPrims(main + (t.inline ?? ''), 3, at, 'center', angle);
  const w = textWidth(main, 3), start = sub(at, mul(u, (w + tolWidth(tol)) / 2)), edge = add(start, mul(u, w + 1));
  return [...textPrims(main, 3, start, 'left', angle), ...textPrims(t.up, 1.9, add(edge, mul(n, 2.2)), 'left', angle), ...textPrims(t.down!, 1.9, sub(edge, mul(n, .7)), 'left', angle)];
}
type Where = { p: P2; line?: [P2, P2]; circle?: { c: P2; r: number } };
function anchorAt(snaps: Snap[], a: Anchor): Where | null {
  const s = snaps.find(v => v.b === a.ref.bodyId && v.k === a.ref.kind && v.i === a.ref.index);
  if (!s) return null;
  if (s.t === 'point') return { p: s.p };
  if (s.t === 'line') return { p: add(s.p, mul(sub(s.q, s.p), a.f ?? .5)), line: [s.p, s.q] };
  return { p: s.c, ...(s.t === 'circle' ? { circle: { c: s.c, r: s.r } } : {}) };
}
// Góc giữa hai cạnh ở phía đặt chữ; cạnh kéo dài tới giao điểm khi chưa chạm nhau.
export function angleBetween(L1: [P2, P2], L2: [P2, P2], at: P2 | null) {
  const d1 = unit(sub(L1[1], L1[0])), d2 = unit(sub(L2[1], L2[0])), det = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(det) < 1e-6) throw Error('Hai cạnh song song, không ghi được góc.');
  const w = sub(L2[0], L1[0]), vertex = add(L1[0], mul(d1, (w[0] * d2[1] - w[1] * d2[0]) / det));
  const far = (L: [P2, P2], d: P2) => Math.sign(dot(sub(mid(...L), vertex), d)) || 1;
  let s1 = far(L1, d1), s2 = far(L2, d2);
  if (at && len(at) > 1e-9) { s1 = Math.sign((at[0] * d2[1] - at[1] * d2[0]) / det) || s1; s2 = Math.sign((d1[0] * at[1] - d1[1] * at[0]) / det) || s2; }
  const u1 = mul(d1, s1), u2 = mul(d2, s2), turn = Math.atan2(u1[0] * u2[1] - u1[1] * u2[0], dot(u1, u2));
  return { vertex, u1, u2, from: Math.atan2(u1[1], u1[0]), turn, degrees: Math.abs(turn) * 180 / Math.PI };
}
// Giá trị thật của số đo tính theo mm hoặc độ của mô hình, không phụ thuộc tỷ lệ giấy.
export function markValue(mark: Mark, snaps: Snap[]): number | null {
  const a = anchorAt(snaps, mark.a), b = 'b' in mark ? anchorAt(snaps, mark.b) : null;
  if (!a) return null;
  if (mark.type === 'length') { if (!b) return null; const d = sub(b.p, a.p); return mark.dir === 'h' ? Math.abs(d[0]) : mark.dir === 'v' ? Math.abs(d[1]) : len(d); }
  if (mark.type === 'angle') return a.line && b?.line ? angleBetween(a.line, b.line, mark.at).degrees : null;
  if (mark.type === 'diameter' || mark.type === 'radius') return a.circle ? a.circle.r * (mark.type === 'diameter' ? 2 : 1) : null;
  return 0;
}
// Góc xoay chữ sao cho đọc được từ dưới lên hoặc từ phải sang.
function upright(u: P2) {
  let a = Math.atan2(u[1], u[0]);
  if (a > Math.PI / 2 + 1e-6) a -= Math.PI;
  if (a <= -Math.PI / 2 + 1e-6) a += Math.PI;
  return a;
}
function drawMark(mark: Mark, snaps: Snap[], put: (p: P2) => P2, scale: number): { prims: Prim[]; tag: P2 } | null {
  const a = anchorAt(snaps, mark.a), b = 'b' in mark ? anchorAt(snaps, mark.b) : null, v = markValue(mark, snaps);
  if (!a || v === null) return null;
  const A = put(a.p), prims: Prim[] = [];
  if (mark.type === 'length') {
    const B = put(b!.p), u: P2 = mark.dir === 'h' ? [1, 0] : mark.dir === 'v' ? [0, 1] : unit(sub(B, A)), n = perp(u), at = add(mid(A, B), mark.at);
    const foot = (p: P2) => add(p, mul(n, dot(sub(at, p), n))), fa = foot(A), fb = foot(B), dir = unit(sub(fb, fa)), m = mid(fa, fb);
    for (const [p, f] of [[A, fa], [B, fb]]) { const d = sub(f, p); if (len(d) > 1.5) prims.push(line(add(p, unit(d)), add(f, mul(unit(d), 2)))); }
    // Khoảng quá hẹp thì đặt mũi tên ở ngoài.
    const half = len(sub(fb, fa)) / 2;
    if (half > 4) prims.push(line(fa, fb), arrow(fa, mul(dir, -1)), arrow(fb, dir));
    else prims.push(line(sub(fa, mul(dir, 7)), add(fb, mul(dir, 7))), arrow(fa, dir), arrow(fb, mul(dir, -1)));
    const slide = dot(sub(at, m), u), text = add(m, mul(u, slide)), angle = upright(u), along = dot(sub(text, m), dir);
    if (Math.abs(along) > half) prims.push(line(along > 0 ? fb : fa, text));
    const tag: P2 = [text[0] - Math.sin(angle), text[1] + Math.cos(angle)];
    return { prims: [...prims, ...dimText(value(v), mark.tol, tag, angle)], tag };
  }
  if (mark.type === 'angle') {
    const g = angleBetween(a.line!, b!.line!, mark.at), V = put(g.vertex), R = Math.max(6, len(mark.at));
    prims.push(...ring(V, R, 'thin', g.from, g.from + g.turn));
    for (const [L, u] of [[a.line!, g.u1], [b!.line!, g.u2]] as [[P2, P2], P2][]) {
      const reach = L.map(p => dot(sub(put(p), V), u)), near = Math.min(...reach), far = Math.max(...reach);
      if (R > far) prims.push(line(add(V, mul(u, Math.max(0, far) + 1)), add(V, mul(u, R + 2))));
      else if (R < near) prims.push(line(add(V, mul(u, R - 2)), add(V, mul(u, near - 1))));
    }
    const end = (t: number, s: number) => arrow([V[0] + R * Math.cos(t), V[1] + R * Math.sin(t)], [-Math.sin(t) * s, Math.cos(t) * s]), s = Math.sign(g.turn) || 1;
    if (R * Math.abs(g.turn) > 8) prims.push(end(g.from, -s), end(g.from + g.turn, s));
    const m = g.from + g.turn / 2, angle = upright([-Math.sin(m), Math.cos(m)]);
    // Chữ nằm phía ngoài cung: khi chữ quay ngược chiều ra ngoài thì lùi thêm một chiều cao chữ.
    const outward = -Math.sin(angle) * Math.cos(m) + Math.cos(angle) * Math.sin(m) > 0, tag = add(V, mul([Math.cos(m), Math.sin(m)], R + (outward ? 1 : 4)));
    return { prims: [...prims, ...dimText(value(v) + '°', mark.tol, tag, angle)], tag };
  }
  if (mark.type === 'diameter' || mark.type === 'radius') {
    const r = a.circle!.r * scale, d = unit(mark.at), end = add(A, mul(d, Math.max(len(mark.at), r))), side = d[0] >= 0 ? 1 : -1, back = sub(A, mul(d, r));
    const text = (mark.type === 'diameter' ? 'Ø' : 'R') + value(v), w = textWidth(text, 3) + tolWidth(mark.tol), tag: P2 = [end[0] + side * (w / 2 + 2), end[1] + 1];
    prims.push(line(mark.type === 'diameter' ? back : A, end), arrow(add(A, mul(d, r)), d), line(end, [end[0] + side * (w + 4), end[1]]));
    if (mark.type === 'diameter') prims.push(arrow(back, mul(d, -1)));
    return { prims: [...prims, ...dimText(text, mark.tol, tag, 0)], tag };
  }
  if (mark.type === 'rough') {
    // Ký hiệu nhám đứng trên cạnh, quay về phía người dùng kéo tới.
    const n0 = a.line ? perp(unit(sub(put(a.line[1]), put(a.line[0])))) : unit(mark.at), n = dot(mark.at, n0) < 0 ? mul(n0, -1) : n0, u: P2 = [n[1], -n[0]];
    const at = (x: number, y: number): P2 => add(A, add(mul(u, x), mul(n, y))), w = textWidth(readable(mark.text), 2.5);
    prims.push(line(A, at(-2, 3.5)), line(at(-2, 3.5), at(2, 3.5)), line(A, at(4, 7)), line(at(4, 7), at(6 + w, 7)));
    const angle = upright(u), flip = Math.cos(angle) * u[0] + Math.sin(angle) * u[1] < 0, tag = at(5 + w / 2, flip ? 6.2 : 3.8);
    return { prims: [...prims, ...textPrims(mark.text, 2.5, tag, 'center', angle)], tag };
  }
  const end = add(A, mark.at), side = mark.at[0] >= 0 ? 1 : -1, rows = mark.text.split('\n'), w = Math.max(...rows.map(r => textWidth(readable(r), 3)));
  const x = side > 0 ? end[0] + 1 : end[0] - w - 1;
  prims.push(line(A, end), arrow(A, mul(mark.at, -1)), line(end, [end[0] + side * (w + 2), end[1]]));
  rows.forEach((r, i) => prims.push(...textPrims(r, 3, [x, end[1] + 1.2 + (rows.length - 1 - i) * 5])));
  return { prims, tag: [x + w / 2, end[1] + 2] };
}
export function boxOf(prims: Prim[]): Box {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  const eat = ([x, y]: P2) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); };
  for (const p of prims) if (p.t === 'line') { eat(p.a); eat(p.b); } else for (const c of p.shape) { eat(c.start); c.segments.forEach(s => eat(s.to)); }
  return b;
}

// ---- Dựng trang ----
// Ô đặt hình theo quy ước chiếu: góc thứ nhất đặt hình bằng ở dưới, hình cạnh phải ở bên trái; góc thứ ba ngược lại.
const CELLS: Record<Angle, Record<MainView, [number, number]>> = {
  first: { front: [1, 1], top: [1, 0], right: [0, 1], iso: [0, 0] },
  third: { front: [0, 0], top: [0, 1], right: [1, 0], iso: [1, 1] },
};
// Chỗ đặt ban đầu của hình cắt và hình trích, tránh bốn ô hình chính; người dùng kéo lại sau.
const SPARE: P2[] = [[.5, .5], [.5, .2], [.5, .8], [.2, .5], [.8, .5]];
const isMain = (v: SheetView): v is SheetView & { kind: MainView } => Object.hasOwn(MAIN_VIEWS, v.kind);
export function viewName(sheet: Sheet, view: SheetView): string {
  const i = sheet.views.filter(v => v.kind === view.kind).findIndex(v => v.id === view.id), letter = String.fromCharCode(65 + i);
  return view.kind === 'section' ? letter + '-' + letter : view.kind === 'detail' ? 'Chi tiết ' + (i + 1) : VIEW_LABELS[view.kind];
}
export function layoutSheet(doc: DrawingDoc, index: number, data: Projections): PageLayout {
  const sheet = doc.sheets[index], [width, height] = PAPERS[sheet.paper], warnings: string[] = [], lost: string[] = [];
  const area = { x: MARGIN + 4, y: MARGIN + TITLE_H + 4, w: width - 2 * MARGIN - 8, h: height - 2 * MARGIN - TITLE_H - 8 };
  const read = (v: SheetView): ViewData | { error: string } => {
    try { return data.views[sourceKey(sourceOf(sheet, v))] ?? { error: 'Đang chiếu hình…' }; }
    catch (e) { return { error: e instanceof Error ? e.message : 'Không lập được hình.' }; }
  };
  const mains = sheet.views.filter(isMain), grid = mains.length > 1 ? 2 : 1;
  const limits = mains.flatMap(v => {
    const d = read(v);
    if ('error' in d || v.scale) return [];
    const b = d.drawing.boundingBox;
    return [Math.min((area.w / grid - 24) / (b.maxX - b.minX || 1), (area.h / grid - 20) / (b.maxY - b.minY || 1))];
  });
  const fit = limits.length ? Math.min(...limits) : 1, scale = sheet.scale ?? STANDARD_SCALES.find(s => s <= fit) ?? fit;

  const placed = new Map<string, Placed>();
  let extra = 0;
  for (const view of sheet.views) {
    const d = read(view), own = view.scale ?? (view.kind === 'detail' ? scale * 2 : scale);
    const cell = isMain(view) ? (grid === 1 ? [.5, .5] : CELLS[sheet.angle][view.kind].map(c => (c + .5) / 2)) : SPARE[extra++ % SPARE.length];
    const center: P2 = view.at ?? [area.x + area.w * cell[0], area.y + area.h * cell[1]];
    const base: Placed = { view, scale: own, origin: center, center, box: [0, 0, 0, 0], prims: [], snaps: [], marks: [] };
    placed.set(view.id, base);
    if ('error' in d) { base.error = d.error; base.prims = textPrims(d.error, 2.5, center, 'center'); base.box = boxOf(base.prims); continue; }
    const { drawing, snaps } = d, bb = drawing.boundingBox, focus: P2 = view.kind === 'detail' ? view.center : [(bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2];
    base.origin = sub(center, mul(focus, own)); base.snaps = snaps;
    const put = (p: P2) => add(base.origin, mul(p, own));
    const draw = (list: ProjectedDrawing2D['visibleSegments'], s: Style) => {
      for (const { from, to } of list) {
        const cut = view.kind === 'detail' ? clipToCircle(from, to, view.center, view.radius) : [from, to] as [P2, P2];
        if (cut) base.prims.push(line(put(cut[0]), put(cut[1]), s));
      }
    };
    // Hình cắt bỏ nét khuất để phần gạch vật liệu dễ đọc.
    if (sheet.hidden && view.kind !== 'section' && view.kind !== 'iso') draw(drawing.hiddenSegments, 'hidden');
    draw(drawing.visibleSegments, 'thick');
    if (drawing.cutOutline) {
      const lines = hatch(drawing.cutOutline.map(e => ({ a: put(e.from), b: put(e.to) })));
      for (const h of lines) if (h.t === 'line') { const c = view.kind === 'detail' ? clipToCircle(h.a, h.b, center, view.radius * own) : [h.a, h.b] as [P2, P2]; if (c) base.prims.push(line(c[0], c[1], 'hatch')); }
    }
    if (view.kind === 'detail') base.prims.push(...ring(center, view.radius * own, 'thin'));
    if (sheet.centers && view.kind !== 'iso') base.prims.push(...centerLines(view.kind === 'detail' ? snaps.filter(s => s.t === 'circle' && len(sub(s.c, view.center)) + s.r <= view.radius) : snaps, put, own));
    base.box = boxOf(base.prims);
    const top: P2 = [(base.box[0] + base.box[2]) / 2, base.box[3] + 4];
    if (view.kind === 'iso' || !isMain(view)) base.prims.push(...textPrims(viewName(sheet, view) + ' (' + scaleText(own) + ')', 3.5, top, 'center'));
    else if (view.scale) base.prims.push(...textPrims(scaleText(own), 3, top, 'center'));
  }
  // Ký hiệu đường cắt và vòng khoanh vẽ trên hình gốc.
  for (const view of sheet.views) {
    if (view.kind !== 'section' && view.kind !== 'detail') continue;
    const parent = placed.get(view.of);
    if (!parent || parent.error) continue;
    const put = (p: P2) => add(parent.origin, mul(p, parent.scale)), b = parent.box, name = viewName(sheet, view);
    if (view.kind === 'detail') {
      const c = put(view.center), r = view.radius * parent.scale;
      parent.prims.push(...ring(c, r, 'thin'), ...textPrims(name.split(' ').pop()!, 3.5, [c[0] + r * .75 + 1, c[1] + r * .75 + 1]));
      continue;
    }
    const c = put([view.cut, view.cut]), v = view.line === 'v', look: P2 = v ? [-1, 0] : [0, -1];
    const p: P2 = v ? [c[0], b[1] - 5] : [b[0] - 5, c[1]], q: P2 = v ? [c[0], b[3] + 5] : [b[2] + 5, c[1]], d = unit(sub(q, p));
    parent.prims.push(line(p, q, 'center'), line(p, add(p, mul(d, 5)), 'cut'), line(q, sub(q, mul(d, 5)), 'cut'));
    for (const e of [p, q]) { const tail = sub(e, mul(look, 8)); parent.prims.push(line(tail, e), arrow(e, look), ...textPrims(name[0], 4, add(tail, v ? [1.5, -2] : [-5, -1]))); }
  }
  for (const mark of sheet.marks) {
    const host = placed.get(mark.view), gone = [mark.a.ref, ...('b' in mark ? [mark.b.ref] : [])].some(r => data.lost.includes(refKey(r)));
    if (!host || host.error) continue;
    let done: ReturnType<typeof drawMark> = null;
    if (!gone) try { done = drawMark(mark, host.snaps, p => add(host.origin, mul(p, host.scale)), host.scale); } catch { done = null; }
    if (done) host.marks.push({ id: mark.id, ...done, box: boxOf(done.prims) }); else lost.push(mark.id);
  }
  for (const p of placed.values()) if (!p.error && (p.box[0] < MARGIN || p.box[1] < MARGIN || p.box[2] > width - MARGIN || p.box[3] > height - MARGIN)) warnings.push(viewName(sheet, p.view) + ' vượt ra ngoài khung. Giảm tỷ lệ hoặc chọn khổ giấy lớn hơn.');
  return { width, height, scale, frame: titleFrame(doc, index, width, height, scale), views: [...placed.values()], lost, warnings };
}
// Dấu tâm cho đường tròn nhìn thẳng và đường tâm cho trục nhìn ngang.
function centerLines(snaps: Snap[], put: (p: P2) => P2, scale: number): Prim[] {
  const out: Prim[] = [], circles = new Map<string, { c: P2; r: number }>(), axes = new Map<string, { c: P2; d: P2; min: number; max: number }>();
  const id = (...n: number[]) => n.map(v => Math.round(v * 1e3)).join();
  for (const s of snaps) {
    if (s.t === 'circle') { const k = id(...s.c), old = circles.get(k); if (!old || old.r < s.r) circles.set(k, { c: s.c, r: s.r }); }
    if (s.t === 'axis') {
      const d = s.d[0] < -1e-9 || (Math.abs(s.d[0]) < 1e-9 && s.d[1] < 0) ? mul(s.d, -1) : s.d, n = perp(d), t = dot(s.c, d), k = id(...d, dot(s.c, n)), old = axes.get(k);
      axes.set(k, { c: mul(n, dot(s.c, n)), d, min: Math.min(old?.min ?? t, t), max: Math.max(old?.max ?? t, t) });
    }
  }
  for (const { c, r } of circles.values()) { const p = put(c), R = r * scale + 2.5; out.push(line([p[0] - R, p[1]], [p[0] + R, p[1]], 'center'), line([p[0], p[1] - R], [p[0], p[1] + R], 'center')); }
  for (const { c, d, min, max } of axes.values()) if (max - min > 1e-6) out.push(line(sub(put(add(c, mul(d, min))), mul(d, 2.5)), add(put(add(c, mul(d, max))), mul(d, 2.5)), 'center'));
  return out;
}
function titleFrame(doc: DrawingDoc, index: number, width: number, height: number, scale: number): Prim[] {
  const sheet = doc.sheets[index], out: Prim[] = [], x0 = width - MARGIN - TITLE_W, y0 = MARGIN, x1 = width - MARGIN, y1 = y0 + TITLE_H, t = doc.title;
  const rect = (a: number, b: number, c: number, d: number) => out.push(line([a, b], [c, b], 'cut'), line([c, b], [c, d], 'cut'), line([c, d], [a, d], 'cut'), line([a, d], [a, b], 'cut'));
  rect(MARGIN, MARGIN, x1, height - MARGIN); rect(x0, y0, x1, y1);
  // Chữ dài được thu nhỏ để vừa ô.
  const cell = (x: number, y: number, w: number, label: string, text: string, size = 3.2) => {
    out.push(...textPrims(label, 1.7, [x + 1.5, y + 5.6]));
    if (text.trim()) out.push(...textPrims(text, Math.min(size, size * (w - 3) / textWidth(readable(text), size)), [x + 1.5, y + 1.3]));
  };
  for (const y of [8, 16, 24]) out.push(line([x0, y0 + y], [x1, y0 + y]));
  out.push(line([x0 + 100, y0], [x0 + 100, y1]), line([x0 + 140, y0], [x0 + 140, y0 + 24]));
  cell(x0, y0 + 24, 100, 'Dự án', t.project, 3.6); cell(x0, y0 + 16, 100, 'Tên bản vẽ', sheet.name); cell(x0, y0 + 8, 100, 'Người vẽ', t.author); cell(x0, y0, 100, 'Vật liệu', t.material);
  cell(x0 + 100, y0 + 24, 80, 'Phép chiếu', sheet.angle === 'first' ? 'Góc thứ nhất' : 'Góc thứ ba');
  cell(x0 + 100, y0 + 16, 40, 'Tỷ lệ', scaleText(scale)); cell(x0 + 140, y0 + 16, 40, 'Khổ giấy', sheet.paper);
  cell(x0 + 100, y0 + 8, 40, 'Phiên bản', t.revision); cell(x0 + 140, y0 + 8, 40, 'Đơn vị', 'mm');
  cell(x0 + 100, y0, 40, 'Trang', index + 1 + '/' + doc.sheets.length); cell(x0 + 140, y0, 40, 'Phần mềm', 'My3D');
  return out;
}

// ---- Bắt điểm ----
export type Hit = { view: string; snap: Snap; f?: number; p: P2 };
// Điểm bắt gần nhất trong tầm chạm (mm giấy). Đỉnh và tâm được ưu tiên hơn cạnh khi cùng ở gần.
export function hitTest(layout: PageLayout, at: P2, want: 'point' | 'line' | 'circle' | 'any', reach = 6): Hit | null {
  let best: { hit: Hit; score: number } | null = null;
  for (const v of layout.views) {
    if (v.error || (want !== 'any' && v.view.kind === 'iso')) continue;
    const p = mul(sub(at, v.origin), 1 / v.scale);
    if (v.view.kind === 'detail' && len(sub(p, v.view.center)) > v.view.radius) continue;
    for (const s of v.snaps) {
      let d = Infinity, f: number | undefined, q: P2 = [0, 0], weight = 0;
      if (s.t === 'point' && (want === 'point' || want === 'any')) { q = s.p; d = len(sub(p, q)); }
      else if (s.t === 'line' && (want === 'line' || want === 'any')) { const e = sub(s.q, s.p); f = Math.max(0, Math.min(1, dot(sub(p, s.p), e) / dot(e, e))); q = add(s.p, mul(e, f)); d = len(sub(p, q)); weight = 2; }
      else if (s.t === 'circle' && want !== 'line') { const r = len(sub(p, s.c)), rim = Math.abs(r - s.r); q = s.c; d = want === 'circle' ? rim : Math.min(r, rim); weight = want !== 'circle' && rim < r ? 1 : 0; }
      const score = d * v.scale + weight;
      if (d * v.scale <= reach && (!best || score < best.score)) best = { hit: { view: v.view.id, snap: s, p: q, ...(f === undefined ? {} : { f }) }, score };
    }
  }
  return best?.hit ?? null;
}
export function anchorOf(hit: Hit, refs: Record<string, MeasureRef>): Anchor {
  const ref = refs[refKey({ bodyId: hit.snap.b, kind: hit.snap.k, index: hit.snap.i })];
  if (!ref) throw Error('Điểm vừa chạm không còn trong mô hình.');
  return { ref, ...(hit.f === undefined ? {} : { f: Number(hit.f.toFixed(4)) }) };
}

// ---- Sửa tài liệu ----
// Ghi chú mới với vị trí chữ mặc định nằm ngoài nét vẽ; người dùng kéo lại sau.
export function newMark(id: string, type: 'h' | 'v' | 'free' | 'angle' | 'diameter' | 'radius' | 'rough' | 'note', hits: Hit[], anchors: Anchor[], scale: number, text = ''): Mark {
  const base = { id, view: hits[0].view, a: anchors[0] }, b = anchors[1], s = hits[0].snap, t = hits[1]?.snap;
  if (type === 'angle') {
    if (s.t !== 'line' || t?.t !== 'line') throw Error('Hãy chạm hai cạnh thẳng.');
    const g = angleBetween([s.p, s.q], [t.p, t.q], null);
    return { ...base, type, b, at: mul(unit(add(g.u1, g.u2)), 15) };
  }
  if (type === 'diameter' || type === 'radius') return { ...base, type, at: mul([Math.SQRT1_2, Math.SQRT1_2], (s.t === 'circle' ? s.r * scale : 0) + 8) };
  if (type === 'rough') return { ...base, type, text, at: [0, 5] };
  if (type === 'note') return { ...base, type, text, at: [15, 12] };
  const half = mul(sub(hits[1].p, hits[0].p), scale / 2), n = perp(unit(half));
  return { ...base, type: 'length', dir: type, b, at: type === 'h' ? [0, Math.abs(half[1]) + 12] : type === 'v' ? [Math.abs(half[0]) + 12, 0] : mul(n[1] < 0 ? mul(n, -1) : n, 12) };
}
export const patchSheet = (doc: DrawingDoc, index: number, change: Partial<Sheet>): DrawingDoc => ({ ...doc, sheets: doc.sheets.map((s, i) => i === index ? { ...s, ...change } : s) });
export function moveSheet(doc: DrawingDoc, index: number, by: -1 | 1): DrawingDoc {
  const to = index + by, sheets = doc.sheets.slice();
  if (to < 0 || to >= sheets.length) return doc;
  [sheets[index], sheets[to]] = [sheets[to], sheets[index]];
  return { ...doc, sheets };
}
// Bỏ một hình kéo theo hình cắt, hình trích lấy từ nó và các ghi chú đặt trên chúng.
export function removeView(sheet: Sheet, id: string): Sheet {
  const gone = new Set([id]);
  for (let grew = true; grew;) { grew = false; for (const v of sheet.views) if ('of' in v && gone.has(v.of) && !gone.has(v.id)) { gone.add(v.id); grew = true; } }
  return { ...sheet, views: sheet.views.filter(v => !gone.has(v.id)), marks: sheet.marks.filter(m => !gone.has(m.view)) };
}

// Đọc từ dự án hoặc tệp: bỏ mục hỏng, giữ phần hợp lệ.
export function sanitizeDrawing(raw: unknown): DrawingDoc | undefined {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as DrawingDoc).sheets)) return undefined;
  const text = (v: unknown, max: number, lines = false) => typeof v === 'string' ? v.replace(lines ? /[\u0000-\u0009\u000b-\u001f]/g : /[\u0000-\u001f]/g, '').slice(0, max) : '';
  const num = (v: unknown, max = 1e6): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;
  const pair = (v: unknown): P2 | undefined => Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1]) ? [v[0], v[1]] : undefined;
  const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
  const ratio = (v: unknown) => num(v, 100) && v >= .0001 ? { scale: v } : {};
  const anchor = (v: unknown): Anchor | undefined => {
    const r = v as Anchor | undefined, ref = sanitizePins([{ id: 'x', key: 'x', a: r?.ref }])[0]?.a;
    return ref && (ref.kind === 'vertex' || ref.kind === 'edge') ? { ref, ...(num(r?.f, 1) && r!.f! >= 0 ? { f: r!.f } : {}) } : undefined;
  };
  const title = ((raw as DrawingDoc).title ?? {}) as Partial<TitleBlock>, sheets: Sheet[] = [];
  for (const r of (raw as DrawingDoc).sheets.slice(0, MAX_SHEETS) as Partial<Sheet>[]) {
    if (!r || !id(r.id) || sheets.some(s => s.id === r.id)) continue;
    const views: SheetView[] = [], marks: Mark[] = [];
    for (const v of (Array.isArray(r.views) ? r.views.slice(0, MAX_SHEET_VIEWS) : []) as SheetView[]) {
      if (!v || !id(v.id) || views.some(x => x.id === v.id)) continue;
      const at = pair(v.at), base = { id: v.id, ...(at ? { at } : {}), ...ratio(v.scale) };
      const parent = 'of' in v ? views.find(x => x.id === v.of) : undefined;
      if (v.kind === 'section') { if (parent && parent.kind !== 'detail' && parent.kind !== 'iso' && (v.line === 'v' || v.line === 'h') && num(v.cut)) views.push({ ...base, kind: 'section', of: v.of, line: v.line, cut: v.cut }); }
      else if (v.kind === 'detail') { const center = pair(v.center); if (parent && parent.kind !== 'detail' && center && num(v.radius) && v.radius > 0) views.push({ ...base, kind: 'detail', of: v.of, center, radius: v.radius }); }
      else if (typeof v.kind === 'string' && Object.hasOwn(MAIN_VIEWS, v.kind)) views.push({ ...base, kind: v.kind });
    }
    for (const m of (Array.isArray(r.marks) ? r.marks.slice(0, MAX_MARKS) : []) as Mark[]) {
      if (!m || !id(m.id) || marks.some(x => x.id === m.id) || !views.some(v => v.id === m.view)) continue;
      const at = pair(m.at), a = anchor(m.a), b = 'b' in m ? anchor(m.b) : undefined;
      if (!at || !a) continue;
      const base = { id: m.id, view: m.view, at, a }, t = 'tol' in m ? m.tol : undefined, tol = t && num(t.up, 1e4) && num(t.down, 1e4) && t.up > t.down ? { tol: { up: t.up, down: t.down } } : {};
      if (m.type === 'length') { if (b && ['free', 'h', 'v'].includes(m.dir)) marks.push({ ...base, type: 'length', dir: m.dir, b, ...tol }); }
      else if (m.type === 'angle') { if (b) marks.push({ ...base, type: 'angle', b, ...tol }); }
      else if (m.type === 'diameter' || m.type === 'radius') marks.push({ ...base, type: m.type, ...tol });
      else if (m.type === 'rough' || m.type === 'note') { const words = text(m.text, 300, true); if (words.trim()) marks.push({ ...base, type: m.type, text: words }); }
    }
    sheets.push({ id: r.id, name: text(r.name, 80) || 'Trang ' + (sheets.length + 1), paper: r.paper && Object.hasOwn(PAPERS, r.paper) ? r.paper : 'A4', angle: r.angle === 'third' ? 'third' : 'first', ...ratio(r.scale),
      hidden: r.hidden !== false, centers: r.centers !== false, ...(typeof r.body === 'string' && r.body && r.body.length <= 160 ? { body: r.body } : {}), views, marks });
  }
  return sheets.length ? { title: { project: text(title.project, 80), author: text(title.author, 80), material: text(title.material, 80), revision: text(title.revision, 20) }, sheets } : undefined;
}
