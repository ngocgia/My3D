// Bản phác thảo nhiều nét lưu theo dự án: đoạn thẳng, đường gấp khúc mở, đa giác,
// chữ nhật, tròn, elip. Mỗi nét giữ điểm gốc để sửa từng nét, kéo đỉnh và dựng lại sau khi mở.
import { makeProfile, outlinePoints, type Outline, type Point, type Shape2D } from './profiles.ts';

export type StrokeKind = 'line' | 'polyline' | Shape2D;
export type Stroke = { id: string; kind: StrokeKind; points: Point[]; construction?: boolean };
export type SketchDraft = { version: 1; strokes: Stroke[] };
export const STROKE_LABELS: Record<StrokeKind, string> = { line: 'Đoạn thẳng', polyline: 'Đường gấp khúc', polygon: 'Đa giác', rectangle: 'Chữ nhật', circle: 'Tròn', ellipse: 'Elip' };
export const MAX_STROKES = 128;
export const MAX_STROKE_POINTS = 256;
const LIMIT = 100000;
export const emptyDraft = (): SketchDraft => ({ version: 1, strokes: [] });

// Số điểm tối thiểu để nét hợp lệ; đoạn thẳng có đúng hai điểm.
export function requiredPoints(kind: StrokeKind): number { return kind === 'polygon' ? 3 : 2; }
export function isComplete(kind: StrokeKind, points: Point[]): boolean {
  if (kind === 'line') return points.length === 2;
  if (kind === 'rectangle' || kind === 'circle' || kind === 'ellipse') return points.length === 2;
  return points.length >= requiredPoints(kind);
}
const validPoint = (p: unknown): p is Point => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= LIMIT);

// Kiểm tra một nét: loại, số điểm, tọa độ và hình kín có diện tích.
export function validateStroke(stroke: Stroke): string | null {
  if (!STROKE_LABELS[stroke.kind]) return 'Loại nét không hợp lệ.';
  if (!Array.isArray(stroke.points) || stroke.points.length > MAX_STROKE_POINTS || !stroke.points.every(validPoint)) return 'Tọa độ nét không hợp lệ.';
  if (!isComplete(stroke.kind, stroke.points)) return 'Nét chưa đủ điểm.';
  if (stroke.kind === 'line' || stroke.kind === 'polyline' || stroke.kind === 'polygon') {
    const n = stroke.points.length, wrap = stroke.kind === 'polygon' ? n : n - 1;
    for (let i = 0; i < wrap; i++) { const a = stroke.points[i], b = stroke.points[(i + 1) % n]; if (a[0] === b[0] && a[1] === b[1]) return 'Hai điểm liền nhau trùng nhau.'; }
    if (stroke.kind !== 'polygon') return null;
  }
  try { makeProfile({ kind: stroke.kind, points: stroke.points }, stroke.id); return null; } catch (e) { return e instanceof Error ? e.message : 'Hình không hợp lệ.'; }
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
    if (validateStroke(stroke)) continue;
    ids.add(s.id); out.strokes.push(stroke);
  }
  return out;
}

export function addStroke(draft: SketchDraft, stroke: Stroke): SketchDraft {
  if (draft.strokes.length >= MAX_STROKES) throw Error('Đã đạt giới hạn ' + MAX_STROKES + ' nét.');
  if (draft.strokes.some(s => s.id === stroke.id)) throw Error('Mã nét bị trùng.');
  const error = validateStroke(stroke);
  if (error) throw Error(error);
  return { ...draft, strokes: [...draft.strokes, { ...stroke, points: stroke.points.map(p => [p[0], p[1]] as Point) }] };
}
export const removeStroke = (draft: SketchDraft, id: string): SketchDraft => ({ ...draft, strokes: draft.strokes.filter(s => s.id !== id) });
function replace(draft: SketchDraft, id: string, change: (s: Stroke) => Stroke): SketchDraft {
  const stroke = draft.strokes.find(s => s.id === id);
  if (!stroke) throw Error('Không tìm thấy nét.');
  const next = change(stroke);
  const error = validateStroke(next);
  if (error) throw Error(error);
  return { ...draft, strokes: draft.strokes.map(s => s.id === id ? next : s) };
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
export const isClosed = (stroke: Stroke) => stroke.kind !== 'line' && stroke.kind !== 'polyline';
export const strokeVertices = (stroke: Stroke): Point[] => isClosed(stroke) ? outlinePoints({ kind: stroke.kind as Shape2D, points: stroke.points }) : stroke.points;
// Nét kín không phải dựng phụ dùng làm biên dạng đùn; nét mở dùng làm đường dẫn quét.
export function profileOf(stroke: Stroke): Outline | null {
  return isClosed(stroke) && !stroke.construction ? { kind: stroke.kind as Shape2D, points: stroke.points } : null;
}
export function pathOf(stroke: Stroke): Point[] | null {
  return !isClosed(stroke) && !stroke.construction ? stroke.points : null;
}
// Tìm điểm điều khiển gần vị trí chạm nhất trong bán kính cho trước (đơn vị mm).
export function nearestHandle(draft: SketchDraft, at: Point, radius: number, only?: string): { id: string; index: number } | null {
  let best: { id: string; index: number } | null = null, distance = radius;
  for (const s of draft.strokes) {
    if (only && s.id !== only) continue;
    s.points.forEach((p, index) => { const d = Math.hypot(p[0] - at[0], p[1] - at[1]); if (d <= distance) { distance = d; best = { id: s.id, index }; } });
  }
  return best;
}
