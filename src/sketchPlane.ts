// Mặt phẳng phác thảo: hệ trục cục bộ (gốc, pháp tuyến, trục X) lưu cùng phác thảo và bước dựng.
// Dựng mặt phẳng từ mặt có sẵn, cách một mặt, qua ba điểm, giữa hai mặt song song, nghiêng theo bản lề,
// và chiếu đường 3D lên mặt phẳng để dùng làm nét phác thảo.
import type { PlaneFrame, Vec3 } from './cad/schema.ts';
import type { Point } from './profiles.ts';

export type { PlaneFrame };
export const XY: PlaneFrame = { origin: [0, 0, 0], normal: [0, 0, 1], xAxis: [1, 0, 0] };
export const STANDARD: Record<'XY' | 'XZ' | 'YZ', PlaneFrame> = {
  XY, XZ: { origin: [0, 0, 0], normal: [0, -1, 0], xAxis: [1, 0, 0] }, YZ: { origin: [0, 0, 0], normal: [1, 0, 0], xAxis: [0, 1, 0] },
};
const LIMIT = 100000;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Vec3) => Math.hypot(...a);
const unit = (a: Vec3): Vec3 => mul(a, 1 / len(a));
const clean = (a: Vec3): Vec3 => a.map(v => Math.abs(v) < 1e-12 ? 0 : v) as Vec3;

// Hệ trục trực chuẩn giống nhân dựng hình: x chiếu vuông góc với pháp tuyến, y = z × x.
export function axes(plane: PlaneFrame): { o: Vec3; x: Vec3; y: Vec3; z: Vec3 } {
  const z = unit(plane.normal), x = unit(sub(plane.xAxis, mul(z, dot(plane.xAxis, z))));
  return { o: plane.origin, x, y: cross(z, x), z };
}
const finite3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= LIMIT);
// Kiểm tra mặt phẳng đọc từ tệp: tọa độ hữu hạn, pháp tuyến khác không, trục X không song song pháp tuyến.
export function sanitizePlane(v: unknown): PlaneFrame | undefined {
  const p = v as PlaneFrame;
  if (!p || typeof p !== 'object' || !finite3(p.origin) || !finite3(p.normal) || !finite3(p.xAxis)) return undefined;
  if (len(p.normal) < 1e-9 || len(cross(p.normal, p.xAxis)) < 1e-9 * len(p.normal) * Math.max(len(p.xAxis), 1e-300)) return undefined;
  const a = axes(p);
  return { origin: [...p.origin] as Vec3, normal: clean(a.z), xAxis: clean(a.x) };
}
export const toWorld = (plane: PlaneFrame, [u, v]: Point): Vec3 => { const a = axes(plane); return add(a.o, add(mul(a.x, u), mul(a.y, v))); };
export const toLocal = (plane: PlaneFrame, p: Vec3): Point => { const a = axes(plane), d = sub(p, a.o); return [dot(d, a.x), dot(d, a.y)]; };
export const distanceTo = (plane: PlaneFrame, p: Vec3) => dot(sub(p, plane.origin), axes(plane).z);

// Mặt phẳng cách mặt gốc một khoảng (dương theo pháp tuyến, âm ngược pháp tuyến).
export function offsetPlane(plane: PlaneFrame, distance: number): PlaneFrame {
  if (!Number.isFinite(distance) || Math.abs(distance) > LIMIT) throw Error('Độ lệch mặt phẳng không hợp lệ.');
  const a = axes(plane);
  return { origin: clean(add(a.o, mul(a.z, distance))), normal: a.z, xAxis: a.x };
}
// Mặt phẳng qua ba điểm: gốc tại điểm đầu, trục X hướng tới điểm thứ hai.
export function planeThrough(a: Vec3, b: Vec3, c: Vec3): PlaneFrame {
  const n = cross(sub(b, a), sub(c, a)), scale = Math.max(len(sub(b, a)), len(sub(c, a)), 1e-300);
  if (len(sub(b, a)) < 1e-9 || len(n) < 1e-9 * scale * scale) throw Error('Ba điểm thẳng hàng hoặc trùng nhau, không xác định được mặt phẳng.');
  return { origin: a, normal: clean(unit(n)), xAxis: clean(unit(sub(b, a))) };
}
// Mặt phẳng giữa hai mặt song song: cách đều hai mặt, giữ hướng của mặt thứ nhất.
export function midPlane(p: PlaneFrame, q: PlaneFrame): PlaneFrame {
  const a = axes(p), b = axes(q);
  if (Math.abs(Math.abs(dot(a.z, b.z)) - 1) > 1e-6) throw Error('Hai mặt không song song.');
  return offsetPlane(p, distanceTo(p, q.origin) / 2);
}
// Mặt phẳng nghiêng: quay quanh trục X hoặc Y của mặt gốc (bản lề qua gốc) một góc tính bằng độ.
export function angledPlane(plane: PlaneFrame, hinge: 'x' | 'y', deg: number): PlaneFrame {
  if (!Number.isFinite(deg) || Math.abs(deg) > 360) throw Error('Góc nghiêng không hợp lệ.');
  const a = axes(plane), t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  // Quay pháp tuyến quanh bản lề; trục còn lại quay theo để giữ hệ trực chuẩn.
  if (hinge === 'x') return { origin: a.o, normal: clean(add(mul(a.z, c), mul(a.y, -s))), xAxis: a.x };
  return { origin: a.o, normal: clean(add(mul(a.z, c), mul(a.x, s))), xAxis: clean(add(mul(a.x, c), mul(a.z, -s))) };
}
// Góc nhị diện giữa hai mặt phẳng (độ, 0 đến 180).
export const dihedral = (p: PlaneFrame, q: PlaneFrame) => Math.acos(Math.max(-1, Math.min(1, dot(axes(p).z, axes(q).z)))) * 180 / Math.PI;

// Chiếu dãy điểm 3D [x0, y0, z0, ...] lên mặt phẳng thành nét 2D, bỏ điểm trùng liên tiếp.
export function projectPoints(plane: PlaneFrame, flat: ArrayLike<number>): Point[] {
  const out: Point[] = [];
  for (let i = 0; i + 2 < flat.length; i += 3) {
    const p = toLocal(plane, [flat[i], flat[i + 1], flat[i + 2]]), last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) out.push([Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6]);
  }
  return out;
}
// Tên ngắn tiếng Việt của mặt phẳng để hiện trong bảng.
export function planeLabel(plane: PlaneFrame | undefined): string {
  if (!plane) return 'Mặt phẳng XY';
  const p = sanitizePlane(plane);
  if (!p) return 'Mặt phẳng không hợp lệ';
  for (const [name, s] of Object.entries(STANDARD)) if (len(sub(p.normal, s.normal)) < 1e-9 && len(sub(p.xAxis, s.xAxis)) < 1e-9 && len(p.origin) < 1e-9) return 'Mặt phẳng ' + name;
  const f = (v: number) => String(Number(v.toFixed(3))).replace('.', ',');
  return 'Gốc (' + p.origin.map(f).join('; ') + ') • pháp tuyến (' + p.normal.map(f).join('; ') + ')';
}
