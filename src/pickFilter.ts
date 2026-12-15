// Logic chọn hình học độc lập với đồ họa: lọc theo loại (khối, mặt, cạnh, điểm)
// và chọn nhiều khối bằng vùng quét trên màn hình. Dùng chung cho vùng vẽ và kiểm thử.
export type PickFilter = 'all' | 'body' | 'face' | 'edge' | 'vertex';
export const PICK_FILTERS: readonly PickFilter[] = ['all', 'body', 'face', 'edge', 'vertex'];
export const PICK_FILTER_LABELS: Record<PickFilter, string> = { all: 'Tất cả', body: 'Khối', face: 'Mặt', edge: 'Cạnh', vertex: 'Điểm' };

import { targetSignature, type PickRefs } from './topoRef.ts';
import type { PlaneFrame } from './cad/schema.ts';
type V3 = [number, number, number];
export type PickBody = {
  boundingBox?: {min:V3;max:V3};
  bodyId: string;
  faces: { startTriangle: number; triangleCount: number; areaMm2?: number; planeFrame?: PlaneFrame }[];
  edges: { points: ArrayLike<number>; lengthMm?: number }[];
  vertices: { position: V3 }[];
};
// plane: hệ trục của mặt phẳng được chọn (để phác thảo trên mặt); point: tọa độ điểm được chọn.
// axis: hai đầu của cạnh được chọn (để xoay quanh cạnh); bỏ qua cạnh khép kín.
export type PickResult = PickRefs & { bodyId: string; face: number; edge: number; vertex: number; length: number; area: number; plane?: PlaneFrame; point?: V3; axis?: [V3, V3] };

function segmentDistance2(p: V3, pts: ArrayLike<number>, i: number): number {
  const ax = pts[i - 3], ay = pts[i - 2], az = pts[i - 1], bx = pts[i], by = pts[i + 1], bz = pts[i + 2];
  const dx = bx - ax, dy = by - ay, dz = bz - az, len = dx * dx + dy * dy + dz * dz;
  let t = len > 0 ? ((p[0] - ax) * dx + (p[1] - ay) * dy + (p[2] - az) * dz) / len : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx - p[0], y = ay + t * dy - p[1], z = az + t * dz - p[2];
  return x * x + y * y + z * z;
}

// triangle: chỉ số tam giác trúng; point: điểm chạm theo tọa độ khối. Trả null khi bộ lọc không cho chọn.
export function resolvePick(body: PickBody, triangle: number, point: V3, filter: PickFilter): PickResult | null {
  const face = body.faces.findIndex(f => triangle >= f.startTriangle && triangle < f.startTriangle + f.triangleCount);
  let edge = -1, best = Infinity;
  if (filter === 'all' || filter === 'edge') body.edges.forEach(({ points }, index) => {
    for (let i = 3; i < points.length; i += 3) { const d = segmentDistance2(point, points, i); if (d < best) { best = d; edge = index; } }
  });
  let vertex = -1; best = Infinity;
  if (filter === 'vertex') body.vertices.forEach(({ position: v }, index) => {
    const d = (v[0] - point[0]) ** 2 + (v[1] - point[1]) ** 2 + (v[2] - point[2]) ** 2;
    if (d < best) { best = d; vertex = index; }
  });
  const result: PickResult = { bodyId: body.bodyId, face: -1, edge: -1, vertex: -1, length: 0, area: 0 };
  switch (filter) {
    case 'body': return result;
    case 'face': if (face < 0) return null; result.face = face; break;
    case 'edge': if (edge < 0) return null; result.edge = edge; break;
    case 'vertex': if (vertex < 0) return null; result.vertex = vertex; break;
    default: result.face = face; result.edge = edge;
  }
  if (body.boundingBox) {
    if (result.edge >= 0) result.edgeRef = targetSignature(body, 'edge', result.edge);
    if (result.face >= 0) result.faceRef = targetSignature(body, 'face', result.face);
  }
  result.length = body.edges[result.edge]?.lengthMm ?? 0;
  result.area = body.faces[result.face]?.areaMm2 ?? 0;
  const frame = body.faces[result.face]?.planeFrame;
  if (frame) result.plane = { origin: [...frame.origin], normal: [...frame.normal], xAxis: [...frame.xAxis] };
  if (result.vertex >= 0) result.point = [...body.vertices[result.vertex].position];
  const pts = body.edges[result.edge]?.points;
  if (pts && pts.length >= 6) {
    const n = pts.length, a: V3 = [pts[0], pts[1], pts[2]], b: V3 = [pts[n - 3], pts[n - 2], pts[n - 1]];
    if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 1e-9) result.axis = [a, b];
  }
  return result;
}

export type ScreenRect = { x0: number; y0: number; x1: number; y1: number };
// Quét từ trái sang phải: chỉ chọn khối nằm trọn trong vùng. Từ phải sang trái: chọn cả khối chạm vùng.
export function boxSelect(rect: ScreenRect, projected: { id: string; points: [number, number][] }[]): string[] {
  const left = Math.min(rect.x0, rect.x1), right = Math.max(rect.x0, rect.x1), top = Math.min(rect.y0, rect.y1), bottom = Math.max(rect.y0, rect.y1);
  const windowMode = rect.x1 >= rect.x0;
  return projected.filter(({ points }) => {
    if (!points.length) return false;
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    return windowMode ? minX >= left && maxX <= right && minY >= top && maxY <= bottom
      : maxX >= left && minX <= right && maxY >= top && minY <= bottom;
  }).map(p => p.id);
}
// Chạm vào khối khi đang chọn nhiều: thêm nếu chưa có, bỏ nếu đã có.
export const toggleSelection = (ids: string[], id: string) => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
