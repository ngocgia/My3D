// Nhận dạng nét vẽ tay (ngón tay hoặc bút): gần thẳng thành đoạn thẳng, gần tròn và khép kín
// thành đường tròn; còn lại gợi ý spline qua các điểm đã rút gọn. Người dùng nhận hoặc bỏ gợi ý.
import type { Point } from './profiles.ts';
import { MAX_SPLINE_POINTS, type Stroke } from './sketchDoc.ts';

export type Recognition = { kind: 'line' | 'circle' | 'spline'; points: Point[]; label: string };
const dist = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function segDist(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return dist(p, [a[0] + t * dx, a[1] + t * dy]);
}
// Rút gọn Douglas-Peucker giữ hình dạng trong sai số eps.
export function simplify(pts: Point[], eps: number): Point[] {
  if (pts.length < 3) return pts;
  let far = 0, index = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i], pts[0], pts[pts.length - 1]); if (d > far) { far = d; index = i; } }
  if (far <= eps) return [pts[0], pts[pts.length - 1]];
  const left = simplify(pts.slice(0, index + 1), eps), right = simplify(pts.slice(index), eps);
  return [...left.slice(0, -1), ...right];
}
export function recognize(raw: Point[]): Recognition | null {
  const pts = raw.filter((p, i) => i === 0 || dist(p, raw[i - 1]) > 1e-6);
  if (pts.length < 2) return null;
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += dist(pts[i - 1], pts[i]);
  if (length < 1e-3) return null;
  const first = pts[0], last = pts[pts.length - 1];
  // Gần thẳng: mọi điểm cách dây cung dưới 4% chiều dài nét.
  const chord = dist(first, last);
  if (chord > 0.9 * length && pts.every(p => segDist(p, first, last) <= 0.04 * length)) return { kind: 'line', points: [first, last], label: 'Đoạn thẳng' };
  // Gần tròn: khép kín, bán kính đều (độ lệch dưới 12%) và quét đủ một vòng.
  if (pts.length >= 8 && chord < 0.15 * length) {
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const radii = pts.map(p => Math.hypot(p[0] - cx, p[1] - cy)), r = radii.reduce((s, x) => s + x, 0) / radii.length;
    const spread = Math.max(...radii.map(x => Math.abs(x - r)));
    let turn = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = Math.atan2(pts[i - 1][1] - cy, pts[i - 1][0] - cx), b = Math.atan2(pts[i][1] - cy, pts[i][0] - cx);
      turn += Math.atan2(Math.sin(b - a), Math.cos(b - a));
    }
    if (r > 1e-3 && spread < 0.12 * r && Math.abs(turn) > 1.7 * Math.PI) return { kind: 'circle', points: [[cx, cy], [cx + r, cy]], label: 'Đường tròn' };
  }
  return freehandSpline(pts);
}
// Giữ nguyên nét tay dưới dạng spline qua các điểm rút gọn (tối đa 64 điểm).
export function freehandSpline(raw: Point[]): Recognition | null {
  const pts = raw.filter((p, i) => i === 0 || dist(p, raw[i - 1]) > 1e-6);
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += dist(pts[i - 1], pts[i]);
  if (pts.length < 2 || length < 1e-3) return null;
  let eps = length * 0.01, simple = simplify(pts, eps);
  while (simple.length > MAX_SPLINE_POINTS) { eps *= 1.5; simple = simplify(pts, eps); }
  return simple.length < 2 ? null : { kind: 'spline', points: simple, label: 'Spline' };
}
export const recognitionStroke = (r: Recognition, id: string): Stroke => ({ id, kind: r.kind, points: r.points });
