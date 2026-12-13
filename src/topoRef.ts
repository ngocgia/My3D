// Dấu nhận dạng hình học của cạnh hoặc mặt mà bước bo, vát, khoét vỏ, dịch mặt trỏ tới.
// Sau khi sửa bước phía trước, chỉ số cạnh hoặc mặt có thể trỏ sang đối tượng khác: so dấu để báo
// mất tham chiếu thay vì âm thầm áp lên đích khác. Dấu là hướng (không phải độ dài) nên đổi kích thước vẫn khớp.
type V3 = [number, number, number];
export type TopoSig = { dir?: V3; normal?: V3 };
type BodyLike = { faces: { planeFrame?: { normal: number[] } }[]; edges: { points: ArrayLike<number> }[] };

const unit = (v: number[]): V3 | undefined => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : undefined; };
const chord = (pts: ArrayLike<number>): V3 | undefined => { const n = pts.length; return n >= 6 ? unit([pts[n - 3] - pts[0], pts[n - 2] - pts[1], pts[n - 1] - pts[2]]) : undefined; };

// Dấu từ lựa chọn khi tạo bước: hướng hai đầu cạnh, hoặc pháp tuyến mặt phẳng.
export function sigOf(kind: 'edge' | 'face', pick: { axis?: [number[], number[]]; plane?: { normal: number[] } }): TopoSig | undefined {
  if (kind === 'edge' && pick.axis) { const d = unit(pick.axis[1].map((v, i) => v - pick.axis![0][i])); return d && { dir: d }; }
  if (kind === 'face' && pick.plane) { const n = unit(pick.plane.normal); return n && { normal: n }; }
  return undefined;
}
// Lý do không khớp (để báo người dùng), hoặc null khi chỉ số còn trỏ đúng loại đối tượng.
export function refProblem(body: BodyLike, kind: 'edge' | 'face', index: number, sig?: TopoSig): string | null {
  const list = kind === 'edge' ? body.edges : body.faces;
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return kind === 'edge' ? 'cạnh được chọn không còn tồn tại' : 'mặt được chọn không còn tồn tại';
  if (!sig) return null;
  if (kind === 'edge' && sig.dir) {
    const d = chord(body.edges[index].points);
    if (!d || Math.abs(d[0] * sig.dir[0] + d[1] * sig.dir[1] + d[2] * sig.dir[2]) < 0.999) return 'chỉ số cạnh giờ trỏ sang cạnh khác hướng';
  }
  if (kind === 'face' && sig.normal) {
    const n = body.faces[index].planeFrame?.normal, u = n && unit(n);
    if (!u || u[0] * sig.normal[0] + u[1] * sig.normal[1] + u[2] * sig.normal[2] < 0.999) return 'chỉ số mặt giờ trỏ sang mặt khác hướng';
  }
  return null;
}
