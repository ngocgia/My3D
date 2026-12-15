// Công cụ sửa nét phác thảo: cắt đoạn thừa, kéo dài, tạo đường song song, đối xứng và sao chép theo dãy.
// Tính giao trực tiếp với đoạn thẳng, đường tròn và cung. Các nét cong khác dùng mẫu.
import { dragPoint } from './sketchConstraints.ts';
import type { Point } from './profiles.ts';
import { addStroke, arcThroughPoints, isClosed, MAX_STROKES, removeStroke, strokeVertices, validateStroke, type SketchDraft, type Stroke } from './sketchDoc.ts';

const EPS = 1e-9;
const LIMIT = 100000;
type Seg = [Point, Point];
const CHAIN = ['line', 'polyline', 'polygon'];
const POLY = ['rectangle', 'rectCenter', 'rect3', 'regular'];

const dist = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const norm360 = (x: number) => ((x % 360) + 360) % 360;
const angleOf = (c: Point, p: Point) => Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI;
const onCircle = (c: Point, r: number, deg: number): Point => [c[0] + r * Math.cos(deg * Math.PI / 180), c[1] + r * Math.sin(deg * Math.PI / 180)];

// Các đoạn thẳng của một nét (đa giác lấy mẫu với nét cong), dùng làm nét cắt.
function segmentsOf(s: Stroke): Seg[] {
  const v = strokeVertices(s), out: Seg[] = [];
  for (let i = 0; i < v.length - 1 + (isClosed(s) && v.length > 2 ? 1 : 0); i++) out.push([v[i], v[(i + 1) % v.length]]);
  return out;
}
// Giao của đường thẳng p→q (tham số t) với đoạn a→b (u trong [0, 1]).
function lineSeg(p: Point, q: Point, [a, b]: Seg): number | null {
  const dx = q[0] - p[0], dy = q[1] - p[1], ex = b[0] - a[0], ey = b[1] - a[1];
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < EPS * Math.max(1, Math.hypot(dx, dy) * Math.hypot(ex, ey))) return null;
  const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den, u = ((a[0] - p[0]) * dy - (a[1] - p[1]) * dx) / den;
  return u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}
// Giao của đường thẳng p→q với đường tròn, trả các tham số t.
function lineCircle(p: Point, q: Point, c: Point, r: number): number[] {
  const dx = q[0] - p[0], dy = q[1] - p[1], fx = p[0] - c[0], fy = p[1] - c[1];
  const length = Math.hypot(dx, dy);
  if (length <= EPS) return [];
  const ux = dx / length, uy = dy / length;
  const along = -(fx * ux + fy * uy), across = Math.abs(fx * uy - fy * ux);
  if (across > r + EPS) return [];
  const half = Math.sqrt(Math.max(0, (r - across) * (r + across)));
  return half <= EPS ? [along / length] : [(along - half) / length, (along + half) / length];
}
const circleOf = (s: Stroke) => ({ c: s.points[0], r: dist(s.points[0], s.points[1]) });
function onArc(arc: NonNullable<ReturnType<typeof arcOf>>, point: Point) {
  const delta = norm360(angleOf(arc.c, point) - arc.start);
  return delta <= arc.sweep + 1e-8 || 360 - delta < 1e-8;
}
// Chỉ nhận giao điểm thuộc phần cung thật sự được vẽ.
function cuts(draft: SketchDraft, p: Point, q: Point, skip: (s: Stroke, seg: number) => boolean): number[] {
  const out: number[] = [];
  for (const s of draft.strokes) {
    if (s.kind === 'circle') { if (!skip(s, -1)) out.push(...lineCircle(p, q, circleOf(s).c, circleOf(s).r)); continue; }
    const arc = arcOf(s);
    if (arc) {
      if (!skip(s, -1)) for (const t of lineCircle(p, q, arc.c, arc.r))
        if (onArc(arc, lerp(p, q, t))) out.push(t);
      continue;
    }
    segmentsOf(s).forEach((seg, i) => { if (skip(s, i)) return; const t = lineSeg(p, q, seg); if (t !== null) out.push(t); });
  }
  return out;
}
// Góc (độ) các giao điểm của một đường tròn với mọi nét khác.
function circleCuts(draft: SketchDraft, self: string, c: Point, r: number): number[] {
  const out: number[] = [];
  for (const s of draft.strokes) {
    if (s.id === self) continue;
    const arc = arcOf(s);
    const o = s.kind === 'circle' ? circleOf(s) : arc;
    if (o) {
      const d = dist(c, o.c);
      if (d < EPS || d > r + o.r || d < Math.abs(r - o.r)) continue;
      const a = (r * r - o.r * o.r + d * d) / (2 * d), base = angleOf(c, o.c), h = Math.acos(Math.max(-1, Math.min(1, a / r))) * 180 / Math.PI;
      for (const angle of [base + h, base - h])
        if (!arc || onArc(arc, onCircle(c, r, angle))) out.push(norm360(angle));
      continue;
    }
    for (const [a, b] of segmentsOf(s)) for (const t of lineCircle(a, b, c, r)) if (t >= -1e-9 && t <= 1 + 1e-9) out.push(norm360(angleOf(c, lerp(a, b, t))));
  }
  const sorted = out.sort((a,b)=>a-b).filter((a,i,list)=>i===0 || a-list[i-1]>1e-7);
  if (sorted.length>1 && sorted[0]+360-sorted[sorted.length-1]<1e-7) sorted.pop();
  return sorted;
}

function replaceWith(draft: SketchDraft, old: Stroke, pieces: Omit<Stroke, 'id'>[], newId: (i: number) => string): SketchDraft {
  let next = removeStroke(draft, old.id);
  pieces.forEach((p, i) => { next = addStroke(next, { ...p, id: newId(i), ...(old.construction ? { construction: true } : {}) }); });
  return next;
}
// Nét chuỗi điểm (đoạn, gấp khúc, đa giác và các dạng chữ nhật, đa giác đều) dưới dạng danh sách đỉnh.
function chainOf(s: Stroke): { pts: Point[]; closed: boolean } | null {
  if (CHAIN.includes(s.kind)) return { pts: s.points, closed: s.kind === 'polygon' };
  if (POLY.includes(s.kind)) return { pts: strokeVertices(s), closed: true };
  return null;
}
const chainStroke = (pts: Point[]): Omit<Stroke, 'id'> => ({ kind: pts.length === 2 ? 'line' : 'polyline', points: pts });
// Cung chuẩn hóa ngược chiều kim đồng hồ: tâm, bán kính, góc đầu và góc quét dương.
function arcOf(s: Stroke): { c: Point; r: number; start: number; sweep: number } | null {
  if (s.kind === 'arcCenter') {
    const [c, p] = s.points, w = s.params?.sweepDeg ?? 90, a = angleOf(c, p);
    return w > 0 ? { c, r: dist(c, p), start: a, sweep: w } : { c, r: dist(c, p), start: a + w, sweep: -w };
  }
  if (s.kind === 'arc3') {
    const a = arcThroughPoints(s.points[0], s.points[1], s.points[2]);
    return a.sweepDeg > 0 ? { c: a.center, r: a.radius, start: a.startDeg, sweep: a.sweepDeg } : { c: a.center, r: a.radius, start: a.startDeg + a.sweepDeg, sweep: -a.sweepDeg };
  }
  return null;
}
const arcStroke = (c: Point, r: number, start: number, sweep: number): Omit<Stroke, 'id'> => ({ kind: 'arcCenter', points: [c, onCircle(c, r, start)], params: { sweepDeg: sweep } });

// Cắt đoạn thừa: xóa phần nét nằm giữa hai giao điểm gần vị trí chạm nhất.
// Không có giao điểm thì xóa cả nét. newId sinh mã cho các phần còn lại.
export function trimAt(draft: SketchDraft, at: Point, radius: number, newId: (i: number) => string): SketchDraft {
  const hit = strokeAt(draft, at, radius);
  if (!hit) throw Error('Chạm gần một nét để cắt.');
  const s = hit.stroke;
  if (draft.locked?.some(key=>key.startsWith(s.id+':')))
    throw Error('Nét có điểm đang khóa. Mở khóa trước khi cắt.');
  const chain = chainOf(s);
  if (chain) {
    const { pts, closed } = chain, n = pts.length, i = hit.segment, a = pts[i], b = pts[(i + 1) % n];
    const t = projectT(a, b, at);
    const ts = cuts(draft, a, b, (o, k) => o.id === s.id && (k === i || (CHAIN.includes(s.kind) || POLY.includes(s.kind)) && isNeighbour(k, i, n, closed)))
      .filter(x => x > 1e-7 && x < 1 - 1e-7);
    if (ts.some(x => Math.abs(x-t)<EPS)) throw Error('Chạm vào phần cần cắt, tránh đúng giao điểm.');
    const lo = Math.max(0, ...ts.filter(x => x < t)), hi = Math.min(1, ...ts.filter(x => x > t));
    if (!ts.length && n === 2 && !closed) return removeStroke(draft, s.id);
    const pieces: Point[][] = [];
    if (closed) {
      // Đa giác kín bị cắt thành một đường gấp khúc mở đi vòng qua các đỉnh còn lại.
      const chainPts: Point[] = [lerp(a, b, hi)];
      for (let k = 1; k <= n; k++) chainPts.push(pts[(i + k) % n]);
      chainPts.push(lerp(a, b, lo));
      pieces.push(dedupe(chainPts));
    } else {
      pieces.push(dedupe([...pts.slice(0, i + 1), lerp(a, b, lo)]), dedupe([lerp(a, b, hi), ...pts.slice(i + 1)]));
    }
    return replaceWith(draft, s, pieces.filter(p => p.length >= 2).map(chainStroke), newId);
  }
  if (s.kind === 'circle') {
    const { c, r } = circleOf(s), angles = circleCuts(draft, s.id, c, r);
    if (angles.length < 2) return removeStroke(draft, s.id);
    const ta = norm360(angleOf(c, at));
    if (angles.some(a=>Math.min(norm360(a-ta),norm360(ta-a))<1e-7)) throw Error('Chạm vào phần cần cắt, tránh đúng giao điểm.');
    const above = Math.min(...angles.map(x => norm360(x - ta)).filter(x => x > 1e-7)), below = Math.min(...angles.map(x => norm360(ta - x)).filter(x => x > 1e-7));
    const start = ta + above, sweep = 360 - above - below;
    return replaceWith(draft, s, sweep > 1e-6 ? [arcStroke(c, r, start, sweep)] : [], newId);
  }
  const arc = arcOf(s);
  if (arc) {
    const phi = norm360(angleOf(arc.c, at) - arc.start);
    if (phi > arc.sweep) throw Error('Chạm vào phần cung cần cắt.');
    const inner = circleCuts(draft, s.id, arc.c, arc.r).map(x => norm360(x - arc.start)).filter(x => x > 1e-7 && x < arc.sweep - 1e-7);
    if (!inner.length) return removeStroke(draft, s.id);
    if (inner.some(x=>Math.abs(x-phi)<1e-7)) throw Error('Chạm vào phần cần cắt, tránh đúng giao điểm.');
    const lo = Math.max(0, ...inner.filter(x => x < phi)), hi = Math.min(arc.sweep, ...inner.filter(x => x > phi));
    const pieces: Omit<Stroke, 'id'>[] = [];
    if (lo > 1e-6) pieces.push(arcStroke(arc.c, arc.r, arc.start, lo));
    if (arc.sweep - hi > 1e-6) pieces.push(arcStroke(arc.c, arc.r, arc.start + hi, arc.sweep - hi));
    return replaceWith(draft, s, pieces, newId);
  }
  throw Error('Chưa cắt được elip, rãnh và đường cong spline.');
}
const isNeighbour = (k: number, i: number, n: number, closed: boolean) => k === i - 1 || k === i + 1 || (closed && (k === (i + 1) % n || k === (i - 1 + n) % n));
function dedupe(pts: Point[]): Point[] { return pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 1e-7); }
function projectT(a: Point, b: Point, p: Point): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  return l2 < EPS ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
}
// Nét gần vị trí chạm: chỉ số đoạn với nét chuỗi điểm, -1 với đường tròn và cung.
export function strokeAt(draft: SketchDraft, at: Point, radius: number): { stroke: Stroke; segment: number } | null {
  let best: { stroke: Stroke; segment: number } | null = null, d = radius;
  for (const s of draft.strokes) {
    const chain = chainOf(s);
    if (chain) {
      const { pts, closed } = chain;
      for (let i = 0; i < pts.length - 1 + (closed ? 1 : 0); i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], x = dist(lerp(a, b, projectT(a, b, at)), at);
        if (x <= d) { d = x; best = { stroke: s, segment: i }; }
      }
      continue;
    }
    const c = s.kind === 'circle' ? circleOf(s) : arcOf(s);
    if (c) {
      const arc = arcOf(s);
      if (arc && !onArc(arc, at)) continue;
      const x = Math.abs(dist(c.c, at) - c.r);
      if (x <= d) { d = x; best = { stroke: s, segment: -1 }; }
      continue;
    }
    for (const [a, b] of segmentsOf(s)) { const x = dist(lerp(a, b, projectT(a, b, at)), at); if (x <= d) { d = x; best = { stroke: s, segment: -1 }; } }
  }
  return best;
}

// Kéo dài đầu gần vị trí chạm của đoạn hoặc đường gấp khúc tới giao điểm gần nhất phía trước.
export function extendAt(draft: SketchDraft, at: Point, radius: number): SketchDraft {
  const hit = strokeAt(draft, at, radius);
  if (!hit || (hit.stroke.kind !== 'line' && hit.stroke.kind !== 'polyline')) throw Error('Chạm gần đầu một đoạn thẳng hoặc đường gấp khúc để kéo dài.');
  const s = hit.stroke, n = s.points.length, atEnd = dist(at, s.points[n - 1]) < dist(at, s.points[0]);
  const [p, q] = atEnd ? [s.points[n - 2], s.points[n - 1]] : [s.points[1], s.points[0]];
  const lastSeg = atEnd ? n - 2 : 0;
  const ts = cuts(draft, p, q, (o, k) => o.id === s.id && (k === lastSeg || Math.abs(k - lastSeg) === 1)).filter(t => t > 1 + 1e-7);
  if (!ts.length) throw Error('Không có nét nào phía trước để kéo dài tới.');
  const end = lerp(p, q, Math.min(...ts));
  if (dist(q, end) > LIMIT) throw Error('Điểm kéo dài quá xa.');
  const index = atEnd ? n - 1 : 0;
  const key = s.id + ':' + index;
  if (draft.locked?.includes(key)) throw Error('Điểm đang khóa. Mở khóa để kéo dài.');
  if (end.some(v=>!Number.isFinite(v)||Math.abs(v)>LIMIT)) throw Error('Điểm kéo dài vượt giới hạn tọa độ.');
  if (draft.constraints?.length) return dragPoint(draft,key,end);
  const points = s.points.map((x, i) => i === index ? end : x);
  return { ...draft, strokes: draft.strokes.map(x => x.id === s.id ? { ...x, points } : x) };
}

// Đường song song: dời từng đoạn theo pháp tuyến rồi nối các đoạn tại giao điểm (góc nhọn).
// distance dương lệch sang trái chiều vẽ; bothSides tạo cả hai phía.
export function offsetStroke(draft: SketchDraft, id: string, distance: number, bothSides: boolean, newId: (i: number) => string): SketchDraft {
  const s = draft.strokes.find(x => x.id === id);
  if (!s) throw Error('Không tìm thấy nét.');
  if (!Number.isFinite(distance) || distance === 0 || Math.abs(distance) > LIMIT) throw Error('Độ lệch phải khác 0 và không quá 100.000 mm.');
  const results = (bothSides ? [Math.abs(distance), -Math.abs(distance)] : [distance]).map(d => offsetOne(s, d));
  let next = draft;
  results.forEach((r, i) => { next = addStroke(next, { ...r, id: newId(i), ...(s.construction ? { construction: true } : {}) }); });
  return next;
}
function offsetOne(s: Stroke, d: number): Omit<Stroke, 'id'> {
  if (s.kind === 'circle') {
    const { c, r } = circleOf(s);
    // Với đường tròn, lệch dương là ra ngoài.
    if (r + d <= 1e-6) throw Error('Độ lệch vào trong lớn hơn bán kính.');
    const k = (r + d) / r;
    return { kind: 'circle', points: [c, [c[0] + (s.points[1][0] - c[0]) * k, c[1] + (s.points[1][1] - c[1]) * k]] };
  }
  const arc = arcOf(s);
  if (arc) {
    // Cung lệch theo bán kính, giữ tâm và góc quét; lệch dương là ra ngoài.
    if (arc.r + d <= 1e-6) throw Error('Độ lệch vào trong lớn hơn bán kính cung.');
    const reverse = s.kind === 'arcCenter'
      ? (s.params?.sweepDeg ?? 90) < 0
      : arcThroughPoints(s.points[0], s.points[1], s.points[2]).sweepDeg < 0;
    return reverse ? arcStroke(arc.c, arc.r+d, arc.start+arc.sweep, -arc.sweep)
      : arcStroke(arc.c, arc.r+d, arc.start, arc.sweep);
  }
  const chain = chainOf(s);
  if (!chain) throw Error('Chưa tạo đường song song cho elip, rãnh và đường cong spline.');
  const { pts, closed } = chain, n = pts.length, m = closed ? n : n - 1;
  const lines: Seg[] = [];
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n], len = dist(a, b), nx = -(b[1] - a[1]) / len * d, ny = (b[0] - a[0]) / len * d;
    lines.push([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny]]);
  }
  const join = (l1: Seg, l2: Seg): Point => {
    const dx = l1[1][0] - l1[0][0], dy = l1[1][1] - l1[0][1], ex = l2[1][0] - l2[0][0], ey = l2[1][1] - l2[0][1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) return l1[1];
    const t = ((l2[0][0] - l1[0][0]) * ey - (l2[0][1] - l1[0][1]) * ex) / den;
    return lerp(l1[0], l1[1], t);
  };
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    if (!closed && i === 0) out.push(lines[0][0]);
    else if (!closed && i === n - 1) out.push(lines[m - 1][1]);
    else out.push(join(lines[(i - 1 + m) % m], lines[i % m]));
  }
  // Khi một cạnh co hết rồi đảo hướng, đường lệch đã vượt qua tâm hoặc góc lõm.
  for (let i=0; i<m; i++) {
    const j=(i+1)%n, dx=pts[j][0]-pts[i][0], dy=pts[j][1]-pts[i][1];
    if ((out[j][0]-out[i][0])*dx + (out[j][1]-out[i][1])*dy <= EPS*Math.hypot(dx,dy))
      throw Error('Độ lệch quá lớn, cạnh bị co hết hoặc đảo hướng.');
  }
  const kind = closed ? 'polygon' : s.kind === 'line' ? 'line' : 'polyline';
  const stroke = { id: 'tam', kind, points: out } as Stroke;
  const err = validateStroke(stroke);
  if (err) throw Error('Độ lệch làm nét suy biến: ' + err);
  return { kind, points: out };
}

// Đối xứng các nét qua trục (đoạn thẳng a→b), giữ nét gốc.
export function mirrorStrokes(draft: SketchDraft, ids: string[], axis: Seg, newId: (i: number) => string): SketchDraft {
  const [a, b] = axis, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  if (len < 1e-9) throw Error('Trục đối xứng phải có độ dài.');
  const ux = dx / len, uy = dy / len;
  const reflect = ([x, y]: Point): Point => { const t = (x - a[0]) * ux + (y - a[1]) * uy, px = a[0] + t * ux, py = a[1] + t * uy; return [2 * px - x, 2 * py - y]; };
  const aligned = Math.abs(ux) < 1e-12 || Math.abs(uy) < 1e-12;
  const strokes = ids.map(id => draft.strokes.find(s => s.id === id));
  if (!strokes.length || strokes.some(s => !s)) throw Error('Chọn nét cần đối xứng.');
  if (draft.strokes.length + strokes.length > MAX_STROKES) throw Error('Đã đạt giới hạn ' + MAX_STROKES + ' nét.');
  let next = draft;
  strokes.forEach((s, i) => {
    let mirrored: Omit<Stroke, 'id'>;
    if (s!.kind === 'ellipse' && !aligned) throw Error('Elip chỉ đối xứng được qua trục ngang hoặc đứng.');
    if ((s!.kind === 'rectangle' || s!.kind === 'rectCenter') && !aligned) mirrored = { kind: 'polygon', points: strokeVertices(s!).map(reflect) };
    else if (s!.kind === 'arcCenter') mirrored = { kind: 'arcCenter', points: s!.points.map(reflect), params: { ...s!.params, sweepDeg: -(s!.params?.sweepDeg ?? 90) } };
    else mirrored = { kind: s!.kind, points: s!.points.map(reflect), ...(s!.params ? { params: { ...s!.params } } : {}) };
    next = addStroke(next, { ...mirrored, id: newId(i), ...(s!.construction ? { construction: true } : {}) });
  });
  return next;
}

// Sao chép theo dãy: count bản tính cả nét gốc, mỗi bản dời thêm (dx, dy); không nhân đôi nét gốc.
export function patternStrokes(draft: SketchDraft, ids: string[], count: number, dx: number, dy: number, newId: (copy: number, i: number) => string): SketchDraft {
  if (!Number.isInteger(count) || count < 2 || count > 64) throw Error('Số lượng phải từ 2 đến 64.');
  if (![dx, dy].every(Number.isFinite) || Math.hypot(dx, dy) < 1e-9 || Math.abs(dx) > LIMIT || Math.abs(dy) > LIMIT) throw Error('Bước dãy phải khác 0 và nằm trong giới hạn.');
  const strokes = ids.map(id => draft.strokes.find(s => s.id === id));
  if (!strokes.length || strokes.some(s => !s)) throw Error('Chọn nét cần sao chép.');
  if (draft.strokes.length + strokes.length * (count - 1) > MAX_STROKES) throw Error('Dãy vượt giới hạn ' + MAX_STROKES + ' nét.');
  let next = draft;
  for (let k = 1; k < count; k++) strokes.forEach((s, i) => {
    next = addStroke(next, { ...s!, id: newId(k, i), points: s!.points.map(([x, y]) => [x + dx * k, y + dy * k] as Point) });
  });
  return next;
}
