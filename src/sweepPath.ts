// Đường dẫn quét lấy từ nét phác thảo: cung tròn giữ chính xác qua ba điểm, đường cong khác
// đi qua các điểm lấy mẫu (tối đa 64) rồi được nội suy trơn khi dựng khối.
import { pathOf, type Stroke } from './sketchDoc.ts';
import type { Point } from './profiles.ts';

export type PathCurve = 'arc' | 'spline';
export type SweepRoute = { path: Point[]; curve?: PathCurve; preview: Point[] };
export const MAX_PATH_POINTS = 64;

export function routeOf(stroke: Stroke): SweepRoute | null {
  const all = pathOf(stroke);
  if (!all || all.length < 2) return null;
  const pts = all.map(([x, z]): Point => [x, z]), last = pts[pts.length - 1];
  if (stroke.kind === 'arc3' || stroke.kind === 'arcCenter') {
    // Cung kín cả vòng không xác định được bằng ba điểm.
    if (pts.length < 3 || Math.hypot(last[0] - pts[0][0], last[1] - pts[0][1]) < 1e-6) return null;
    return { path: [pts[0], pts[pts.length >> 1], last], curve: 'arc', preview: pts };
  }
  if (stroke.kind === 'spline' || stroke.kind === 'bezier') {
    const n = Math.min(pts.length, MAX_PATH_POINTS);
    const path = Array.from({ length: n }, (_, i) => pts[Math.round(i * (pts.length - 1) / (n - 1))]);
    return path.length < 3 ? { path, preview: path } : { path, curve: 'spline', preview: pts };
  }
  return pts.length <= MAX_PATH_POINTS ? { path: pts, preview: pts } : null;
}
