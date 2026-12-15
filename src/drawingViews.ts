// Hướng nhìn của từng hình chiếu và các điểm bắt để ghi kích thước.
// Điểm bắt lấy từ cạnh, đỉnh của nhân và mang tham chiếu tới mô hình, nên số đo theo kịp khi sửa khối.
import type { TopologyMesh, ProjectedDrawing2D } from './cad/kernelInterface.ts';
import { locate, measureRef, type MeasureRef } from './measure.ts';

export type V3 = [number, number, number];
export type P2 = [number, number];
export type MainView = 'front' | 'top' | 'right' | 'iso';
// cut: giữ phần có toạ độ dọc theo hướng nhìn không vượt quá giá trị này (mm).
export type ViewSource = { direction: V3; up: V3; cut?: number; body?: string };
export const MAIN_VIEWS: Record<MainView, { direction: V3; up: V3 }> = {
  front: { direction: [0, -1, 0], up: [0, 0, 1] },
  top: { direction: [0, 0, 1], up: [0, 1, 0] },
  right: { direction: [1, 0, 0], up: [0, 0, 1] },
  iso: { direction: [1, -1, 1], up: [0, 0, 1] },
};
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
export function frameOf({ direction, up }: Pick<ViewSource, 'direction' | 'up'>) {
  const z = unit(direction), x = unit(cross(unit(up), z));
  return { x, y: cross(z, x), z };
}
// Hình cắt đặt trên một hình chiếu: đường cắt đứng nhìn từ bên phải, đường cắt ngang nhìn từ trên xuống.
export function sectionSource(parent: Pick<ViewSource, 'direction' | 'up'>, line: 'v' | 'h', at: number): ViewSource {
  const f = frameOf(parent);
  return line === 'v' ? { direction: f.x, up: f.y, cut: at } : { direction: f.y, up: f.z.map(v => v === 0 ? 0 : -v) as V3, cut: at };
}

export type Snap = { b: string; i: number } & (
  | { k: 'vertex'; t: 'point'; p: P2 }
  | { k: 'edge'; t: 'line'; p: P2; q: P2 }
  | { k: 'edge'; t: 'circle'; c: P2; r: number }
  | { k: 'edge'; t: 'axis'; c: P2; d: P2; r: number });
export type ViewData = { drawing: ProjectedDrawing2D; snaps: Snap[] };
export const MAX_SNAPS = 4000;
type Body = Pick<TopologyMesh, 'bodyId' | 'edges' | 'vertices'>;
export function snapsOf(bodies: Body[], source: ViewSource): Snap[] {
  const f = frameOf(source), out: Snap[] = [], flat = (p: ArrayLike<number>): P2 => [dot(p, f.x), dot(p, f.y)];
  const kept = (p: ArrayLike<number>) => source.cut === undefined || dot(p, f.z) <= source.cut + 1e-6;
  for (const b of bodies) {
    if (source.body && b.bodyId !== source.body) continue;
    b.vertices.forEach((v, i) => { if (kept(v.position)) out.push({ b: b.bodyId, i, k: 'vertex', t: 'point', p: flat(v.position) }); });
    b.edges.forEach((e, i) => {
      const p = e.points, n = p.length, a = [p[0], p[1], p[2]], z = [p[n - 3], p[n - 2], p[n - 1]], base = { b: b.bodyId, i, k: 'edge' as const };
      if (e.curveType === 'line') {
        const P = flat(a), Q = flat(z);
        // Cạnh vuông góc với mặt giấy chiếu thành một điểm, không ghi kích thước theo cạnh được.
        if (kept(a) && kept(z) && Math.hypot(Q[0] - P[0], Q[1] - P[1]) > 1e-6) out.push({ ...base, t: 'line', p: P, q: Q });
      } else if (e.circle && e.radiusMm && kept(e.circle.center)) {
        const along = Math.abs(dot(unit([...e.circle.axis]), f.z));
        if (along > 1 - 1e-9) out.push({ ...base, t: 'circle', c: flat(e.circle.center), r: e.radiusMm });
        else if (along < 1e-6) out.push({ ...base, t: 'axis', c: flat(e.circle.center), d: flat(unit([...e.circle.axis])), r: e.radiusMm });
      }
    });
    if (out.length > MAX_SNAPS) return [];
  }
  return out;
}
export const refKey = (r: Pick<MeasureRef, 'bodyId' | 'kind' | 'index'>) => r.bodyId + '/' + r.kind + '/' + r.index;
// Bảng tham chiếu đầy đủ của mọi điểm bắt, gửi một lần cho tất cả hình chiếu.
export function snapRefs(bodies: TopologyMesh[], lists: Snap[][]): Record<string, MeasureRef> {
  const out: Record<string, MeasureRef> = {};
  for (const s of lists.flat()) {
    const key = refKey({ bodyId: s.b, kind: s.k, index: s.i });
    if (!out[key]) out[key] = measureRef(bodies.find(b => b.bodyId === s.b)!, s.k, s.i);
  }
  return out;
}
// Tham chiếu đã lưu không còn khớp với mô hình hiện tại.
export const lostRefs = (bodies: TopologyMesh[], refs: MeasureRef[]): string[] => refs.filter(r => !locate(bodies, r)).map(refKey);
