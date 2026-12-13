// Nhãn kích thước bám vật thể: chiều dài cạnh đang chọn, hoặc ba kích thước hộp bao của khối đang chọn.
// Điểm neo ở tọa độ nhân (Z hướng lên); vùng vẽ đổi sang tọa độ cảnh và chiếu lên màn hình mỗi khung hình.
type V3 = [number, number, number];
export type DimLabel = { at: V3; text: string; axis?: 0 | 1 | 2 };
type BodyLike = { boundingBox: { min: number[]; max: number[] }; edges: { points: ArrayLike<number> }[] };

export const fmtMm = (v: number) => (Math.round(v * 100) / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' mm';

// Điểm giữa theo chiều dài của một đường gấp khúc (x, y, z liên tiếp).
export function polylineMidpoint(points: ArrayLike<number>): { at: V3; length: number } {
  const n = Math.floor(points.length / 3);
  if (!n) return { at: [0, 0, 0], length: 0 };
  const p = (i: number): V3 => [points[3 * i], points[3 * i + 1], points[3 * i + 2]];
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot(...p(i).map((v, k) => v - p(i - 1)[k]) as V3);
  let walked = 0;
  for (let i = 1; i < n; i++) {
    const a = p(i - 1), b = p(i), seg = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (walked + seg >= total / 2 && seg > 0) {
      const t = (total / 2 - walked) / seg;
      return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], length: total };
    }
    walked += seg;
  }
  return { at: p(0), length: total };
}

export function labelsFor(body: BodyLike, pick?: { edge: number; face: number; length?: number }): DimLabel[] {
  const edge = pick && pick.edge >= 0 ? body.edges[pick.edge] : undefined;
  if (edge) {
    const mid = polylineMidpoint(edge.points);
    return [{ at: mid.at, text: fmtMm(pick?.length && pick.length > 0 ? pick.length : mid.length) }];
  }
  if (pick && pick.face >= 0) return [];
  const { min, max } = body.boundingBox, c = min.map((v, i) => (v + max[i]) / 2);
  return [
    { at: [c[0], min[1], min[2]], text: 'X ' + fmtMm(max[0] - min[0]), axis: 0 },
    { at: [max[0], c[1], min[2]], text: 'Y ' + fmtMm(max[1] - min[1]), axis: 1 },
    { at: [max[0], min[1], c[2]], text: 'Z ' + fmtMm(max[2] - min[2]), axis: 2 },
  ];
}

// Đẩy nhãn ra khỏi vùng tròn của tay nắm (tọa độ màn hình) để không che chỗ chạm.
export function avoidCircle(p: [number, number], center: [number, number], radius: number): [number, number] {
  const dx = p[0] - center[0], dy = p[1] - center[1], d = Math.hypot(dx, dy);
  if (d >= radius) return p;
  if (d < 1e-6) return [center[0], center[1] - radius];
  return [center[0] + dx / d * radius, center[1] + dy / d * radius];
}
