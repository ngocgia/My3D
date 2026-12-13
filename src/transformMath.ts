// Toán biến đổi dùng chung cho xem trước, tay nắm kéo và kiểm thử: ma trận theo đúng thứ tự
// nhân dựng hình áp dụng (tỷ lệ quanh tâm, xoay X rồi Y rồi Z quanh tâm, cuối cùng dịch).
export type V3 = [number, number, number];
export type Xform = { translation: V3; rotationDeg: V3; pivot: V3; scale: number; scaleAxes?: V3 };
export type M4 = number[]; // 16 số, hàng trước (row-major)

export const IDENTITY_XFORM = (): Xform => ({ translation: [0, 0, 0], rotationDeg: [0, 0, 0], pivot: [0, 0, 0], scale: 1 });
const I = (): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul(a: M4, b: M4): M4 {
  const r = new Array<number>(16).fill(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[i * 4 + j] += a[i * 4 + k] * b[k * 4 + j];
  return r;
}
const translate = ([x, y, z]: V3): M4 => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
const scaling = ([x, y, z]: V3): M4 => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
function rotation(axis: number, deg: number): M4 {
  const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), m = I();
  const [a, b] = axis === 0 ? [1, 2] : axis === 1 ? [2, 0] : [0, 1];
  m[a * 4 + a] = c; m[a * 4 + b] = -s; m[b * 4 + a] = s; m[b * 4 + b] = c;
  return m;
}
export function matrixOf(x: Xform): M4 {
  const p = x.pivot, back = translate([-p[0], -p[1], -p[2]]), to = translate(p);
  const s = x.scaleAxes ?? [x.scale, x.scale, x.scale];
  let m = mul(to, mul(scaling(s), back));
  for (let axis = 0; axis < 3; axis++) if (x.rotationDeg[axis]) m = mul(mul(to, mul(rotation(axis, x.rotationDeg[axis]), back)), m);
  return mul(translate(x.translation), m);
}
export const apply = (m: M4, [x, y, z]: V3): V3 => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
// Ma trận 3×4 hàng trước cho nhân dựng hình.
export const affine12 = (m: M4) => m.slice(0, 12);
export const isIdentity = (x: Xform) => x.translation.every(v => v === 0) && x.rotationDeg.every(v => v === 0) && x.scale === 1 && (!x.scaleAxes || x.scaleAxes.every(v => v === 1));

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Tham số t của điểm trên trục (gốc ao, hướng đơn vị ad) gần tia chạm nhất; null khi tia song song trục.
export function closestOnAxis(ro: V3, rd: V3, ao: V3, ad: V3): number | null {
  const w = sub(ao, ro), a = dot(ad, ad), b = dot(ad, rd), c = dot(rd, rd), d = dot(ad, w), e = dot(rd, w), den = a * c - b * b;
  if (Math.abs(den) < 1e-9 * a * c) return null;
  return (b * e - c * d) / den;
}
// Góc (độ) của giao điểm tia với mặt phẳng xoay (tâm, pháp tuyến đơn vị) so với hướng tham chiếu.
export function angleOnPlane(ro: V3, rd: V3, center: V3, normal: V3, ref: V3): number | null {
  const den = dot(rd, normal);
  if (Math.abs(den) < 1e-6) return null;
  const t = dot(sub(center, ro), normal) / den, hit: V3 = [ro[0] + rd[0] * t, ro[1] + rd[1] * t, ro[2] + rd[2] * t];
  const v = sub(hit, center), other = cross(normal, ref);
  return Math.atan2(dot(v, other), dot(v, ref)) * 180 / Math.PI;
}
// Chốt góc: làm tròn 1°, hút về bội 45° khi lệch dưới tol độ.
export function snapAngle(deg: number, tol = 4): number {
  const near45 = Math.round(deg / 45) * 45;
  return Math.abs(deg - near45) <= tol ? near45 : Math.round(deg);
}
// Đưa góc về khoảng (-180, 180].
export const wrap = (deg: number) => { const d = ((deg + 180) % 360 + 360) % 360 - 180; return d === -180 ? 180 : d; };
// Di chuyển từ điểm nguồn tới điểm đích.
export const pointToPoint = (from: V3, to: V3): V3 => sub(to, from);
// Tâm khung bao của nhiều khối.
export function boundsCenter(boxes: { min: V3; max: V3 }[]): V3 {
  if (!boxes.length) return [0, 0, 0];
  const min = [0, 1, 2].map(i => Math.min(...boxes.map(b => b.min[i]))), max = [0, 1, 2].map(i => Math.max(...boxes.map(b => b.max[i])));
  return [0, 1, 2].map(i => (min[i] + max[i]) / 2) as V3;
}
