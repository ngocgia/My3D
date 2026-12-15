// Hình học dựng phụ: mặt phẳng và trục lưu cùng dự án, dùng làm mặt phẳng phác thảo hoặc trục xoay.
// Tọa độ theo hệ của bộ dựng hình (trục Z hướng lên), giống dữ liệu chọn mặt và cạnh.
import { sanitizePlane, type PlaneFrame } from './sketchPlane.ts';

export type V3 = [number, number, number];
export type Axis = { origin: V3; direction: V3 };
export type ConstructItem =
  | { id: string; name: string; kind: 'plane'; plane: PlaneFrame; hidden?: boolean }
  | { id: string; name: string; kind: 'axis'; axis: Axis; hidden?: boolean };
export const MAX_CONSTRUCT = 64;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3, what: string): V3 => { const l = len(a); if (!(l > 1e-9)) throw Error(what); return mul(a, 1 / l); };
// Trục x bất kỳ vuông góc với pháp tuyến, ưu tiên gần trục X của hệ.
function perpendicular(n: V3): V3 {
  const ref: V3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  return unit(sub(ref, mul(n, dot(ref, n))), 'Không dựng được hệ trục.');
}

// Trục qua hai điểm: từ chối hai điểm trùng nhau.
export function axisThrough(a: V3, b: V3): Axis {
  if (len(sub(b, a)) < 1e-6) throw Error('Hai điểm trùng nhau, không xác định được trục.');
  return { origin: [...a], direction: unit(sub(b, a), '') };
}

// Trục giao tuyến của hai mặt phẳng: báo khi hai mặt song song.
export function planeIntersection(p: PlaneFrame, q: PlaneFrame): Axis {
  const n1 = unit(p.normal as V3, 'Pháp tuyến không hợp lệ.'), n2 = unit(q.normal as V3, 'Pháp tuyến không hợp lệ.');
  const d = cross(n1, n2);
  if (len(d) < 1e-6) throw Error('Hai mặt phẳng song song, không có giao tuyến.');
  const h1 = dot(n1, p.origin as V3), h2 = dot(n2, q.origin as V3), dd = dot(d, d);
  // Điểm trên giao tuyến gần gốc nhất: (h1·(n2 × d) + h2·(d × n1)) / |d|².
  const point = mul(add(mul(cross(n2, d), h1), mul(cross(d, n1), h2)), 1 / dd);
  return { origin: point, direction: unit(d, '') };
}

// Mặt phẳng tiếp xúc mặt trụ tại vị trí chạm: pháp tuyến hướng từ trục ra điểm chạm.
export function tangentPlane(axis: Axis, radius: number, at: V3): PlaneFrame {
  if (!(radius > 0)) throw Error('Bán kính mặt trụ không hợp lệ.');
  const dir = unit(axis.direction, 'Trục mặt trụ không hợp lệ.'), rel = sub(at, axis.origin), along = dot(rel, dir);
  const normal = unit(sub(rel, mul(dir, along)), 'Điểm chạm nằm trên trục, hãy chạm vào mặt trụ.');
  return { origin: add(add(axis.origin, mul(dir, along)), mul(normal, radius)), normal, xAxis: dir };
}

// Mặt phẳng vuông góc với đường cong (chuỗi điểm) tại điểm gần vị trí chạm nhất.
export function normalPlaneAt(points: ArrayLike<number>, at: V3): PlaneFrame {
  if (points.length < 6) throw Error('Cạnh quá ngắn.');
  let best = Infinity, origin: V3 = [0, 0, 0], tangent: V3 = [1, 0, 0];
  for (let i = 3; i + 2 < points.length; i += 3) {
    const a: V3 = [points[i - 3], points[i - 2], points[i - 1]], b: V3 = [points[i], points[i + 1], points[i + 2]], ab = sub(b, a), l2 = dot(ab, ab);
    if (l2 < 1e-18) continue;
    const t = Math.max(0, Math.min(1, dot(sub(at, a), ab) / l2)), p = add(a, mul(ab, t)), d = len(sub(at, p));
    if (d < best) { best = d; origin = p; tangent = ab; }
  }
  if (best === Infinity) throw Error('Cạnh suy biến.');
  const normal = unit(tangent, 'Cạnh suy biến.');
  return { origin, normal, xAxis: perpendicular(normal) };
}

// Với cung tròn, dùng dây gần nhất để giới hạn điểm chọn trong cung rồi chiếu lên đường tròn thật.
export function edgePlane(edge: { points: ArrayLike<number>; radiusMm?: number; circle?: { center: V3; axis: V3 } }, at: V3): PlaneFrame {
  const sampled = normalPlaneAt(edge.points, at);
  if (!edge.circle || !edge.radiusMm) return sampled;
  const { center, axis } = edge.circle;
  const frame = tangentPlane({ origin: center, direction: axis }, edge.radiusMm, sampled.origin);
  const radial = frame.normal;
  return { origin: add(center, mul(radial, edge.radiusMm)), normal: unit(cross(axis, radial), 'Cung tròn không hợp lệ.'), xAxis: radial };
}

// Mặt phẳng chứa trục, quay quanh trục theo góc (để phác thảo quanh trục).
export function planeOnAxis(axis: Axis, deg = 0): PlaneFrame {
  const x = unit(axis.direction, 'Trục không hợp lệ.'), y0 = perpendicular(x), z0 = cross(x, y0), r = deg * Math.PI / 180;
  const normal = add(mul(z0, Math.cos(r)), mul(y0, -Math.sin(r)));
  return { origin: [...axis.origin], normal, xAxis: x };
}

// ---- Danh sách hình học dựng phụ ----
function nextName(list: ConstructItem[], kind: ConstructItem['kind']) {
  const base = kind === 'plane' ? 'Mặt phẳng phụ ' : 'Trục phụ ';
  let n = list.filter(i => i.kind === kind).length + 1;
  while (list.some(i => i.name === base + n)) n++;
  return base + n;
}
export function addConstruct(list: ConstructItem[], item: { kind: 'plane'; plane: PlaneFrame } | { kind: 'axis'; axis: Axis }, id: string, name?: string): ConstructItem[] {
  if (list.length >= MAX_CONSTRUCT) throw Error(`Tối đa ${MAX_CONSTRUCT} mặt phẳng và trục phụ.`);
  const label = name?.trim() || nextName(list, item.kind);
  return [...list, item.kind === 'plane' ? { id, name: label, kind: 'plane', plane: item.plane } : { id, name: label, kind: 'axis', axis: item.axis }];
}
export const setHidden = (list: ConstructItem[], id: string, hidden: boolean) => list.map(i => i.id === id ? (hidden ? { ...i, hidden: true } : (({ hidden: _h, ...rest }) => rest as ConstructItem)(i)) : i);
export const renameConstruct = (list: ConstructItem[], id: string, name: string) => name.trim() ? list.map(i => i.id === id ? { ...i, name: name.trim().slice(0, 80) } : i) : list;
export const removeConstruct = (list: ConstructItem[], id: string) => list.filter(i => i.id !== id);

// Đọc lại từ tệp: bỏ mục hỏng thay vì chặn mở dự án.
export function sanitizeConstructs(value: unknown): ConstructItem[] {
  if (!Array.isArray(value)) return [];
  const out: ConstructItem[] = [], seen = new Set<string>();
  const vec = (v: unknown): V3 | undefined => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e7) ? [v[0], v[1], v[2]] : undefined;
  for (const raw of value.slice(0, MAX_CONSTRUCT)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id || r.id.length > 80 || seen.has(r.id) || typeof r.name !== 'string') continue;
    const name = r.name.trim().slice(0, 80) || 'Hình dựng phụ', hidden = r.hidden === true ? { hidden: true as const } : {};
    if (r.kind === 'plane') { const plane = sanitizePlane(r.plane); if (!plane) continue; out.push({ id: r.id, name, kind: 'plane', plane, ...hidden }); }
    else if (r.kind === 'axis' && r.axis && typeof r.axis === 'object') {
      const a = r.axis as Record<string, unknown>, origin = vec(a.origin), direction = vec(a.direction);
      if (!origin || !direction || len(direction) < 1e-9) continue;
      out.push({ id: r.id, name, kind: 'axis', axis: { origin, direction: mul(direction, 1 / len(direction)) }, ...hidden });
    } else continue;
    seen.add(r.id);
  }
  return out;
}
