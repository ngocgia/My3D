// Bản phác thảo nhiều nét lưu theo dự án: đoạn thẳng, đường gấp khúc mở, đa giác,
// chữ nhật, tròn, elip. Mỗi nét giữ điểm gốc để sửa từng nét, kéo đỉnh và dựng lại sau khi mở.
import { makeProfile, outlinePoints, type Outline, type Point, type Shape2D } from './profiles.ts';
import type { SketchConstraint } from './cad/sketch.ts';
import { sanitizePlane, type PlaneFrame } from './sketchPlane.ts';

export type StrokeKind = 'line' | 'polyline' | Shape2D | 'arc3' | 'arcCenter' | 'rectCenter' | 'rect3' | 'regular' | 'slot' | 'spline' | 'bezier';
// params: sweepDeg cho cung theo tâm (dương ngược chiều kim đồng hồ), sides cho đa giác đều, width cho rãnh.
export type StrokeParams = { sweepDeg?: number; sides?: number; width?: number };
export type Stroke = { id: string; kind: StrokeKind; points: Point[]; construction?: boolean; params?: StrokeParams };
// constraints dùng mã phần tử: điểm `nét:chỉ số`, đoạn `nét/e chỉ số`, đường tròn `nét/c`. locked là các điểm bị khóa.
// plane: mặt phẳng phác thảo (mặc định XY); tọa độ nét là tọa độ cục bộ trên mặt phẳng đó.
export type SketchDraft = { version: 1; strokes: Stroke[]; constraints?: SketchConstraint[]; locked?: string[]; plane?: PlaneFrame };
export const STROKE_LABELS: Record<StrokeKind, string> = { line: 'Đoạn thẳng', polyline: 'Đường gấp khúc', polygon: 'Đa giác', rectangle: 'Chữ nhật', circle: 'Tròn', ellipse: 'Elip',
  arc3: 'Cung ba điểm', arcCenter: 'Cung theo tâm', rectCenter: 'Chữ nhật từ tâm', rect3: 'Chữ nhật ba điểm', regular: 'Đa giác đều', slot: 'Rãnh', spline: 'Spline', bezier: 'Đường cong điều khiển' };
const ARC_SEGMENTS = 48;
const OPEN_KINDS: StrokeKind[] = ['line', 'polyline', 'arc3', 'arcCenter', 'spline', 'bezier'];
export const MAX_SPLINE_POINTS = 64;

// Cung qua ba điểm: tâm là giao hai trung trực; báo lỗi khi ba điểm thẳng hàng.
export function arcThroughPoints(a: Point, b: Point, c: Point): { center: Point; radius: number; startDeg: number; sweepDeg: number } {
  // Tính trong hệ tọa độ tại điểm đầu để cung nhỏ ở xa gốc vẫn ổn định.
  const x=b[0]-a[0], y=b[1]-a[1], u=c[0]-a[0], v=c[1]-a[1];
  const d=2*(x*v-y*u), ab=x*x+y*y, ac=u*u+v*v;
  if (Math.abs(d) <= 1e-9*Math.max(ab,ac)) throw Error('Ba điểm thẳng hàng, không tạo được cung tròn.');
  const center:Point=[a[0]+(ab*v-ac*y)/d,a[1]+(x*ac-u*ab)/d];
  const ang = (p: Point) => Math.atan2(p[1] - center[1], p[0] - center[0]) * 180 / Math.PI;
  const norm = (x: number) => ((x % 360) + 360) % 360;
  const s0 = ang(a), toMid = norm(ang(b) - s0), toEnd = norm(ang(c) - s0);
  // Đi ngược chiều kim đồng hồ nếu điểm giữa nằm trên đường tới điểm cuối, ngược lại đi theo chiều kim đồng hồ.
  const sweepDeg = toMid < toEnd ? toEnd : toEnd - 360;
  return { center, radius: Math.hypot(a[0] - center[0], a[1] - center[1]), startDeg: s0, sweepDeg };
}
function arcPoints(center: Point, radius: number, startDeg: number, sweepDeg: number, n = ARC_SEGMENTS): Point[] {
  const count = Math.max(2, Math.ceil(n * Math.abs(sweepDeg) / 360));
  return Array.from({ length: count + 1 }, (_, i) => { const t = (startDeg + sweepDeg * i / count) * Math.PI / 180; return [center[0] + radius * Math.cos(t), center[1] + radius * Math.sin(t)] as Point; });
}
// Điểm hình học (đỉnh hoặc điểm lấy mẫu) của các loại nét dẫn xuất từ điểm định nghĩa và tham số.
function derivedVertices(kind: StrokeKind, points: Point[], params: StrokeParams = {}): Point[] {
  switch (kind) {
    case 'arc3': {
      const a=arcThroughPoints(points[0],points[1],points[2]);
      const mid=Math.atan2(points[1][1]-a.center[1],points[1][0]-a.center[0])*180/Math.PI;
      const first=((mid-a.startDeg)%360+360)%360+(a.sweepDeg<0?-360:0);
      const left=arcPoints(a.center,a.radius,a.startDeg,first);
      const right=arcPoints(a.center,a.radius,mid,a.sweepDeg-first);
      left[0]=points[0];left[left.length-1]=points[1];right[right.length-1]=points[2];
      return [...left,...right.slice(1)];
    }
    case 'arcCenter': {
      const [c, p] = points, r = Math.hypot(p[0] - c[0], p[1] - c[1]), sweep = params.sweepDeg ?? 90;
      if (r < 1e-9) throw Error('Bán kính phải lớn hơn 0.');
      if (!Number.isFinite(sweep) || sweep === 0 || Math.abs(sweep) > 360) throw Error('Góc quét phải khác 0 và không quá 360°.');
      return arcPoints(c, r, Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI, sweep);
    }
    case 'rectCenter': { const [[cx, cy], [x, y]] = points, dx = x - cx, dy = y - cy; return [[cx - dx, cy - dy], [cx + dx, cy - dy], [cx + dx, cy + dy], [cx - dx, cy + dy]]; }
    case 'rect3': {
      // Hai điểm đầu định hướng cạnh; chiều cao là khoảng cách vuông góc của điểm thứ ba.
      const [a, b, c] = points, ux = b[0] - a[0], uy = b[1] - a[1], len = Math.hypot(ux, uy);
      if (len < 1e-9) throw Error('Hai điểm đầu trùng nhau.');
      const nx = -uy / len, ny = ux / len, h = (c[0] - a[0]) * nx + (c[1] - a[1]) * ny;
      return [a, b, [b[0] + nx * h, b[1] + ny * h], [a[0] + nx * h, a[1] + ny * h]];
    }
    case 'regular': {
      const [c, p] = points, n = params.sides ?? 6, r = Math.hypot(p[0] - c[0], p[1] - c[1]), a0 = Math.atan2(p[1] - c[1], p[0] - c[0]);
      if (!Number.isInteger(n) || n < 3 || n > 64) throw Error('Số cạnh phải từ 3 đến 64.');
      return Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(a0 + 2 * Math.PI * i / n), c[1] + r * Math.sin(a0 + 2 * Math.PI * i / n)] as Point);
    }
    case 'slot': {
      // Hai tâm cung và bề rộng; hai cung tiếp tuyến với hai cạnh thẳng.
      const [a, b] = points, w = params.width ?? 10, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 1e-9) throw Error('Hai tâm rãnh trùng nhau.');
      if (!Number.isFinite(w) || w <= 0 || w > LIMIT) throw Error('Bề rộng rãnh phải lớn hơn 0.');
      const t = Math.atan2(dy, dx) * 180 / Math.PI, r = w / 2;
      return [...arcPoints(b, r, t - 90, 180, 32), ...arcPoints(a, r, t + 90, 180, 32)];
    }
    case 'spline': return splinePoints(points);
    case 'bezier': {
      // Đường cong bậc ba: hai đầu cố định, hai điểm giữa là tay nắm điều khiển độ cong.
      const [a, b, c, d] = points;
      return Array.from({ length: 49 }, (_, i) => { const t = i / 48, u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]] as Point; });
    }
    default: return points;
  }
}
// Spline Catmull-Rom hướng tâm đi qua mọi điểm (không tạo vòng xoắn khi điểm dày thưa không đều).
// Được lấy mẫu thành đường gấp khúc 16 đoạn mỗi nhịp, chưa phải NURBS giải tích.
function splinePoints(points: Point[]): Point[] {
  const n = points.length;
  for (let i = 1; i < n; i++) if (Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) < 1e-9) throw Error('Hai điểm liền nhau của spline trùng nhau.');
  if (n === 2) return points;
  const ext = (a: Point, b: Point): Point => [2 * a[0] - b[0], 2 * a[1] - b[1]];
  const P = [ext(points[0], points[1]), ...points, ext(points[n - 1], points[n - 2])];
  const out: Point[] = [points[0]];
  for (let i = 1; i < n; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const knot = (a: Point, b: Point) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
    const t0 = 0, t1 = t0 + knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
    const mix = (a: Point, b: Point, ta: number, tb: number, t: number): Point => { const w = (tb - t) / (tb - ta), v = (t - ta) / (tb - ta); return [w * a[0] + v * b[0], w * a[1] + v * b[1]]; };
    for (let k = 1; k <= 16; k++) {
      const t = t1 + (t2 - t1) * k / 16;
      const a1 = mix(p0, p1, t0, t1, t), a2 = mix(p1, p2, t1, t2, t), a3 = mix(p2, p3, t2, t3, t);
      const b1 = mix(a1, a2, t0, t2, t), b2 = mix(a2, a3, t1, t3, t);
      out.push(k === 16 ? p2 : mix(b1, b2, t1, t2, t));
    }
  }
  return out;
}
export function previewVertices(kind: StrokeKind, points: Point[], params?: StrokeParams): Point[] {
  if (!isComplete(kind, points)) return points;
  try { return strokeVertices({ id: 'xem-truoc', kind, points, params }); } catch { return points; }
}
export const MAX_STROKES = 128;
export const MAX_STROKE_POINTS = 256;
const LIMIT = 100000;
export const emptyDraft = (): SketchDraft => ({ version: 1, strokes: [] });

// Số điểm tối thiểu để nét hợp lệ; đoạn thẳng có đúng hai điểm.
export function requiredPoints(kind: StrokeKind): number { return kind === 'bezier' ? 4 : kind === 'polygon' || kind === 'arc3' || kind === 'rect3' ? 3 : 2; }
// Số điểm định nghĩa tối đa; nét đa giác và gấp khúc nhận nhiều điểm.
export function maxPoints(kind: StrokeKind): number { return kind === 'polygon' || kind === 'polyline' ? MAX_STROKE_POINTS : kind === 'spline' ? MAX_SPLINE_POINTS : requiredPoints(kind); }
export function isComplete(kind: StrokeKind, points: Point[]): boolean {
  return points.length >= requiredPoints(kind) && points.length <= maxPoints(kind);
}
const validPoint = (p: unknown): p is Point => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= LIMIT);

// Kiểm tra một nét: loại, số điểm, tọa độ và hình kín có diện tích.
export function validateStroke(stroke: Stroke): string | null {
  if (!STROKE_LABELS[stroke.kind]) return 'Loại nét không hợp lệ.';
  if (!Array.isArray(stroke.points) || stroke.points.length > MAX_STROKE_POINTS || !stroke.points.every(validPoint)) return 'Tọa độ nét không hợp lệ.';
  if (!isComplete(stroke.kind, stroke.points)) return 'Nét chưa đủ điểm.';
  if (stroke.params !== undefined) {
    const p = stroke.params;
    if (!p || typeof p !== 'object' || Object.entries(p).some(([k, v]) => !['sweepDeg', 'sides', 'width'].includes(k) || typeof v !== 'number' || !Number.isFinite(v))) return 'Tham số nét không hợp lệ.';
  }
  if (['arc3', 'arcCenter', 'rectCenter', 'rect3', 'regular', 'slot', 'spline', 'bezier'].includes(stroke.kind)) {
    let pts: Point[];
    try { pts = derivedVertices(stroke.kind, stroke.points, stroke.params); } catch (e) { return e instanceof Error ? e.message : 'Hình không hợp lệ.'; }
    if (isClosed(stroke)) { try { makeProfile({ kind: 'polygon', points: pts }, stroke.id); } catch (e) { return e instanceof Error ? e.message : 'Hình không hợp lệ.'; } }
    return null;
  }
  if (stroke.kind === 'line' || stroke.kind === 'polyline' || stroke.kind === 'polygon') {
    const n = stroke.points.length, wrap = stroke.kind === 'polygon' ? n : n - 1;
    for (let i = 0; i < wrap; i++) { const a = stroke.points[i], b = stroke.points[(i + 1) % n]; if (a[0] === b[0] && a[1] === b[1]) return 'Hai điểm liền nhau trùng nhau.'; }
    if (stroke.kind !== 'polygon') return null;
  }
  try { makeProfile({ kind: stroke.kind as Shape2D, points: stroke.points }, stroke.id); return null; } catch (e) { return e instanceof Error ? e.message : 'Hình không hợp lệ.'; }
}

// Nét tham gia ràng buộc: đoạn thẳng, gấp khúc, đa giác, đường tròn và cung hở.
const CONSTRAINABLE: StrokeKind[] = ['line', 'polyline', 'polygon', 'circle', 'arc3', 'arcCenter'];
export const isArc = (s: Stroke) => s.kind === 'arc3' || s.kind === 'arcCenter';
export const constrainable = (s: Stroke) => CONSTRAINABLE.includes(s.kind) && !(s.kind === 'arcCenter' && Math.abs(s.params?.sweepDeg ?? 90) > 359.9);
// Tâm, bán kính, góc đầu và góc quét của cung; hai đầu mút là điểm ':1', ':2' với cung theo tâm và ':0', ':2' với cung ba điểm.
export function arcOf(s: Stroke): { center: Point; radius: number; startDeg: number; sweepDeg: number } {
  if (s.kind === 'arc3') return arcThroughPoints(s.points[0], s.points[1], s.points[2]);
  const [c, p] = s.points;
  return { center: c, radius: Math.hypot(p[0] - c[0], p[1] - c[1]), startDeg: Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI, sweepDeg: s.params?.sweepDeg ?? 90 };
}
export function arcEnd(s: Stroke): Point {
  if (s.kind === 'arc3') return s.points[2];
  const { center, radius, startDeg, sweepDeg } = arcOf(s), t = (startDeg + sweepDeg) * Math.PI / 180;
  return [center[0] + radius * Math.cos(t), center[1] + radius * Math.sin(t)];
}
export function segmentCount(s: Stroke): number { return s.kind === 'polygon' ? s.points.length : s.kind === 'line' || s.kind === 'polyline' ? s.points.length - 1 : 0; }
export function elementIds(draft: SketchDraft): { points: Set<string>; lines: Set<string>; circles: Set<string> } {
  const points = new Set<string>(), lines = new Set<string>(), circles = new Set<string>();
  for (const s of draft.strokes) {
    if (!constrainable(s)) continue;
    if (s.kind === 'circle') { points.add(s.id + ':0'); circles.add(s.id + '/c'); continue; }
    if (isArc(s)) { for (let i = 0; i < 3; i++) points.add(s.id + ':' + i); circles.add(s.id + '/c'); continue; }
    s.points.forEach((_, i) => points.add(s.id + ':' + i));
    for (let i = 0; i < segmentCount(s); i++) lines.add(s.id + '/e' + i);
  }
  return { points, lines, circles };
}
const CONSTRAINT_REFS: Record<SketchConstraint['type'], [string, 'points' | 'lines' | 'circles' | 'any'][]> = {
  coincident: [['pointA', 'points'], ['pointB', 'points']], fixed: [['pointId', 'points']], horizontal: [['lineId', 'lines']], vertical: [['lineId', 'lines']],
  parallel: [['lineA', 'lines'], ['lineB', 'lines']], perpendicular: [['lineA', 'lines'], ['lineB', 'lines']], equal: [['entityA', 'any'], ['entityB', 'any']],
  concentric: [['entityA', 'circles'], ['entityB', 'circles']], tangent: [['entityA', 'any'], ['entityB', 'any']], midpoint: [['pointId', 'points'], ['lineId', 'lines']],
  symmetric: [['pointA', 'points'], ['pointB', 'points'], ['axisLineId', 'lines']], distance: [['pointA', 'points'], ['pointB', 'points']],
  angle: [['lineA', 'lines'], ['lineB', 'lines']], radius: [['circleId', 'circles']], pointOnCircle: [['pointId', 'points'], ['circleId', 'circles']],
};
// Giữ ràng buộc có loại hợp lệ, số hữu hạn và mọi tham chiếu còn tồn tại.
export function validConstraints(draft: SketchDraft, list: unknown): SketchConstraint[] {
  if (!Array.isArray(list)) return [];
  const ids = elementIds(draft), seen = new Set<string>();
  return list.filter((c): c is SketchConstraint => {
    if (!c || typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(c.id) || seen.has(c.id) || !(c.type in CONSTRAINT_REFS)) return false;
    const refs = CONSTRAINT_REFS[c.type as SketchConstraint['type']];
    if (!refs.every(([k, set]) => { const v = c[k]; return typeof v === 'string' && (set === 'any' ? ids.lines.has(v) || ids.circles.has(v) : ids[set].has(v)); })) return false;
    for (const k of ['valueMm', 'valueDeg', 'x', 'y']) if (k in c && (typeof c[k] !== 'number' || !Number.isFinite(c[k]))) return false;
    seen.add(c.id); return true;
  }).slice(0, 512);
}
export function sanitizeDraft(value: unknown): SketchDraft {
  const out = emptyDraft();
  const v = value as SketchDraft;
  if (!v || typeof v !== 'object' || !Array.isArray(v.strokes)) return out;
  const ids = new Set<string>();
  for (const s of v.strokes.slice(0, MAX_STROKES)) {
    if (!s || typeof s.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(s.id) || ids.has(s.id)) continue;
    const stroke: Stroke = { id: s.id, kind: s.kind, points: Array.isArray(s.points) ? s.points.map(p => [p?.[0], p?.[1]] as Point) : [] };
    if (s.construction === true) stroke.construction = true;
    if (s.params && typeof s.params === 'object') stroke.params = { ...s.params };
    if (validateStroke(stroke)) continue;
    ids.add(s.id); out.strokes.push(stroke);
  }
  const constraints = validConstraints(out, v.constraints);
  if (constraints.length) out.constraints = constraints;
  const points = elementIds(out).points;
  const locked = Array.isArray(v.locked) ? [...new Set(v.locked.filter(id => typeof id === 'string' && points.has(id)))] : [];
  if (locked.length) out.locked = locked;
  const plane = sanitizePlane(v.plane);
  if (plane) out.plane = plane;
  return out;
}

export function addStroke(draft: SketchDraft, stroke: Stroke): SketchDraft {
  if (draft.strokes.length >= MAX_STROKES) throw Error('Đã đạt giới hạn ' + MAX_STROKES + ' nét.');
  if (draft.strokes.some(s => s.id === stroke.id)) throw Error('Mã nét bị trùng.');
  const error = validateStroke(stroke);
  if (error) throw Error(error);
  return { ...draft, strokes: [...draft.strokes, { ...stroke, points: stroke.points.map(p => [p[0], p[1]] as Point), ...(stroke.params ? { params: { ...stroke.params } } : {}) }] };
}
// Xóa nét kèm các ràng buộc và điểm khóa tham chiếu tới nó.
export function removeStroke(draft: SketchDraft, id: string): SketchDraft {
  const next: SketchDraft = { version: 1, strokes: draft.strokes.filter(s => s.id !== id), ...(draft.plane ? { plane: draft.plane } : {}) };
  const constraints = validConstraints(next, draft.constraints), locked = (draft.locked ?? []).filter(p => !p.startsWith(id + ':'));
  if (constraints.length) next.constraints = constraints;
  if (locked.length) next.locked = locked;
  return next;
}
function replace(draft: SketchDraft, id: string, change: (s: Stroke) => Stroke): SketchDraft {
  const stroke = draft.strokes.find(s => s.id === id);
  if (!stroke) throw Error('Không tìm thấy nét.');
  const next = change(stroke);
  const error = validateStroke(next);
  if (error) throw Error(error);
  const out = { ...draft, strokes: draft.strokes.map(s => s.id === id ? next : s) };
  // Đổi số điểm (ví dụ số cạnh) có thể làm mất phần tử được ràng buộc.
  if (draft.constraints) { const kept = validConstraints(out, draft.constraints); if (kept.length) out.constraints = kept; else delete out.constraints; }
  return out;
}
// Kéo một điểm của nét; các đoạn nối với điểm đó tự cập nhật vì nét được dựng từ danh sách điểm.
export const movePoint = (draft: SketchDraft, id: string, index: number, to: Point) => replace(draft, id, s => {
  if (index < 0 || index >= s.points.length) throw Error('Không tìm thấy điểm.');
  return { ...s, points: s.points.map((p, i) => i === index ? [to[0], to[1]] as Point : p) };
});
export const toggleConstruction = (draft: SketchDraft, id: string) => replace(draft, id, s => {
  const { construction, ...rest } = s; return construction ? rest : { ...rest, construction: true };
});
export function strokeLength(stroke: Stroke): number {
  if(stroke.kind==='arc3'){
    const a=arcThroughPoints(stroke.points[0],stroke.points[1],stroke.points[2]);
    return a.radius*Math.abs(a.sweepDeg)*Math.PI/180;
  }
  if(stroke.kind==='arcCenter'){
    const [[x,y],[u,v]]=stroke.points;
    return Math.hypot(u-x,v-y)*Math.abs(stroke.params?.sweepDeg??90)*Math.PI/180;
  }
  const pts = strokeVertices(stroke), closed = isClosed(stroke);
  let total = 0;
  for (let i = 1; i < pts.length + (closed ? 1 : 0); i++) { const a = pts[i - 1], b = pts[i % pts.length]; total += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  return stroke.kind === 'circle' ? 2 * Math.PI * Math.hypot(stroke.points[1][0] - stroke.points[0][0], stroke.points[1][1] - stroke.points[0][1]) : total;
}
// Đổi chiều dài đoạn thẳng, giữ điểm đầu và hướng.
export const setLineLength = (draft: SketchDraft, id: string, length: number) => replace(draft, id, s => {
  if (s.kind !== 'line') throw Error('Chỉ đổi chiều dài cho đoạn thẳng.');
  if (!Number.isFinite(length) || length <= 0 || length > LIMIT) throw Error('Chiều dài phải lớn hơn 0 và không quá 100.000 mm.');
  const [[x, y], [u, v]] = s.points, d = Math.hypot(u - x, v - y);
  return { ...s, points: [[x, y], [x + (u - x) / d * length, y + (v - y) / d * length]] };
});
export const isClosedKind = (kind: StrokeKind) => !OPEN_KINDS.includes(kind);
export const isClosed = (stroke: Stroke) => isClosedKind(stroke.kind);
const BASIC: StrokeKind[] = ['polygon', 'rectangle', 'circle', 'ellipse'];
export const strokeVertices = (stroke: Stroke): Point[] => BASIC.includes(stroke.kind) ? outlinePoints({ kind: stroke.kind as Shape2D, points: stroke.points }) : derivedVertices(stroke.kind, stroke.points, stroke.params);
// Nét kín không phải dựng phụ dùng làm biên dạng đùn; nét mở dùng làm đường dẫn quét.
// Chữ nhật từ tâm giữ dạng chữ nhật chính xác; rãnh dùng đa giác lấy mẫu cung tròn.
export function profileOf(stroke: Stroke): Outline | null {
  if (!isClosed(stroke) || stroke.construction) return null;
  if (BASIC.includes(stroke.kind)) return { kind: stroke.kind as Shape2D, points: stroke.points };
  if (stroke.kind === 'rectCenter') { const v = strokeVertices(stroke); return { kind: 'rectangle', points: [v[0], v[2]] }; }
  return { kind: 'polygon', points: strokeVertices(stroke) };
}
export function pathOf(stroke: Stroke): Point[] | null {
  return !isClosed(stroke) && !stroke.construction ? strokeVertices(stroke) : null;
}
const setParams = (draft: SketchDraft, id: string, kind: StrokeKind, change: StrokeParams) => replace(draft, id, s => {
  if (s.kind !== kind) throw Error('Tham số không áp dụng cho loại nét này.');
  return { ...s, params: { ...s.params, ...change } };
});
export const setRegularSides = (draft: SketchDraft, id: string, sides: number) => setParams(draft, id, 'regular', { sides });
export function arcByRadius(center:Point,radius:number):Point[]{
  if(!Number.isFinite(radius)||radius<=0||radius>LIMIT)throw Error('Bán kính phải lớn hơn 0 và không quá 100.000 mm.');
  return [center,[center[0]+radius,center[1]]];
}
export const setArcSweep = (draft: SketchDraft, id: string, sweepDeg: number) => setParams(draft, id, 'arcCenter', { sweepDeg });
// Đổi bề rộng và chiều dài tâm đến tâm của rãnh, giữ tâm thứ nhất và hướng.
export const setSlot = (draft: SketchDraft, id: string, width: number, length: number) => replace(draft, id, s => {
  if (s.kind !== 'slot') throw Error('Chỉ áp dụng cho rãnh.');
  if (!Number.isFinite(length) || length <= 0 || length > LIMIT) throw Error('Chiều dài rãnh phải lớn hơn 0.');
  const [[x, y], [u, v]] = s.points, d = Math.hypot(u - x, v - y);
  return { ...s, points: [[x, y], [x + (u - x) / d * length, y + (v - y) / d * length]], params: { ...s.params, width } };
});
// Tìm điểm điều khiển gần vị trí chạm nhất trong bán kính cho trước (đơn vị mm).
export function nearestHandle(draft: SketchDraft, at: Point, radius: number, only?: string): { id: string; index: number } | null {
  let best: { id: string; index: number } | null = null, distance = radius;
  for (const s of draft.strokes) {
    if (only && s.id !== only) continue;
    s.points.forEach((p, index) => { const d = Math.hypot(p[0] - at[0], p[1] - at[1]); if (d <= distance) { distance = d; best = { id: s.id, index }; } });
  }
  return best;
}
