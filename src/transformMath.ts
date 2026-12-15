// Toán biến đổi dùng chung cho xem trước, tay nắm kéo và kiểm thử: ma trận theo đúng thứ tự
// nhân dựng hình áp dụng (tỷ lệ quanh tâm, xoay X rồi Y rồi Z quanh tâm, cuối cùng dịch).
export type V3 = [number, number, number];
// axisRotation: xoay quanh một trục bất kỳ (ví dụ một cạnh), áp sau xoay X, Y, Z và trước khi dịch.
export type AxisRotation = { origin: V3; direction: V3; deg: number };
export type Xform = { translation: V3; rotationDeg: V3; pivot: V3; scale: number; scaleAxes?: V3; axisRotation?: AxisRotation };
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
  if (x.axisRotation && x.axisRotation.deg) m = mul(axisMatrix(x.axisRotation), m);
  return mul(translate(x.translation), m);
}
// Ma trận xoay quanh trục đi qua origin theo hướng direction (công thức Rodrigues).
export function axisMatrix({ origin, direction, deg }: AxisRotation): M4 {
  const l = Math.hypot(...direction);
  if (l < 1e-12) throw Error('Trục xoay phải có hướng.');
  const [x, y, z] = direction.map(v => v / l), t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), k = 1 - c;
  const r: M4 = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, 0, y * x * k + z * s, c + y * y * k, y * z * k - x * s, 0, z * x * k - y * s, z * y * k + x * s, c + z * z * k, 0, 0, 0, 0, 1];
  return mul(translate(origin), mul(r, translate([-origin[0], -origin[1], -origin[2]])));
}
export const apply = (m: M4, [x, y, z]: V3): V3 => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
// Ma trận 3×4 hàng trước cho nhân dựng hình.
export const affine12 = (m: M4) => m.slice(0, 12);
export const isIdentity = (x: Xform) => x.translation.every(v => v === 0) && x.rotationDeg.every(v => v === 0) && x.scale === 1 && (!x.scaleAxes || x.scaleAxes.every(v => v === 1)) && !x.axisRotation?.deg;
// Ma trận đồng dạng (xoay, dịch, tỷ lệ đều): nhân giữ nguyên dạng hình học giải tích.
export function isSimilarity(m: M4): boolean {
  const cols = [0, 1, 2].map(j => [m[j], m[4 + j], m[8 + j]] as V3), n = cols.map(c => Math.hypot(...c));
  const tol = 1e-9 * Math.max(...n, 1);
  return Math.abs(n[0] - n[1]) < tol && Math.abs(n[1] - n[2]) < tol && Math.abs(dot(cols[0], cols[1])) < tol * n[0] && Math.abs(dot(cols[1], cols[2])) < tol * n[0] && Math.abs(dot(cols[0], cols[2])) < tol * n[0];
}
// Phép xoay quanh điểm gốc đưa hướng đơn vị a về hướng đơn vị want; không trả gì khi hai hướng đã trùng.
function turnOnto(a: V3, want: V3, origin: V3): AxisRotation | undefined {
  let axis = cross(a, want);
  const s = Math.hypot(...axis), deg = Math.atan2(s, dot(a, want)) * 180 / Math.PI;
  if (deg < 1e-9) return undefined;
  // Hai hướng ngược nhau: xoay 180° quanh một trục bất kỳ vuông góc.
  if (s < 1e-9) axis = Math.abs(a[0]) < .9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
  const l = Math.hypot(...axis);
  return { origin, direction: [axis[0] / l, axis[1] / l, axis[2] / l], deg };
}
// Căn hai trục (hai mặt trụ): xoay ít nhất để hai trục cùng phương rồi dời vuông góc cho trùng nhau.
// Vị trí dọc theo trục được giữ nguyên; flip quay đầu vật nguồn 180°.
export function alignAxes(source: { origin: V3; direction: V3 }, target: { origin: V3; direction: V3 }, flip = false): { axisRotation?: AxisRotation; translation: V3 } {
  const unit = (v: V3): V3 => { const l = Math.hypot(...v); if (l < 1e-12) throw Error('Trục phải có hướng.'); return [v[0] / l, v[1] / l, v[2] / l]; };
  const a = unit(source.direction), b = unit(target.direction), sign = (dot(a, b) < 0 ? -1 : 1) * (flip ? -1 : 1);
  const axisRotation = turnOnto(a, b.map(v => v * sign) as V3, source.origin);
  const w = sub(target.origin, source.origin), along = dot(w, b);
  return { ...(axisRotation ? { axisRotation } : {}), translation: w.map((v, i) => v - b[i] * along) as V3 };
}
// Căn hai mặt phẳng: xoay để pháp tuyến mặt nguồn ngược hướng mặt đích (hoặc cùng hướng khi đảo),
// rồi dịch theo pháp tuyến đích để mặt nguồn nằm trên mặt đích.
export function alignPlanes(source: { origin: V3; normal: V3 }, target: { origin: V3; normal: V3 }, flip = false): { axisRotation?: AxisRotation; translation: V3 } {
  const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
  const axisRotation = turnOnto(unit(source.normal), flip ? unit(target.normal) : unit(target.normal).map(v => -v) as V3, source.origin);
  const n = unit(target.normal), gap = dot(sub(target.origin, source.origin), n);
  return { ...(axisRotation ? { axisRotation } : {}), translation: [n[0] * gap, n[1] * gap, n[2] * gap] };
}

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
