import { createTopoSignature, sanitizeTopoSignature, verifyTopoTarget, type TopoBodyLike, type TopoIdentitySig, type TopoTargetKind } from './cad/topoIdentity.ts';

type V3 = [number, number, number];
export type TopoSig = TopoIdentitySig & { geometry?: string; measure?: number };
export type PickRefs = { edgeRef?: TopoSig; faceRef?: TopoSig };

// Lấy dấu từ đúng cạnh hoặc mặt, không dùng tọa độ ngón tay làm tâm.
export function targetSignature(body: TopoBodyLike, kind: TopoTargetKind, index: number): TopoSig | undefined {
  const sig = createTopoSignature(body, kind, index);
  if (!sig) return undefined;
  const geometry = kind === 'edge' ? body.edges[index].curveType : body.faces[index].surfaceType;
  const measure = kind === 'edge' ? body.edges[index].lengthMm : body.faces[index].areaMm2;
  return {...sig, ...(geometry ? {geometry} : {}), ...(measure && Number.isFinite(measure) && measure > 0 ? {measure} : {})};
}

export function readSignature(raw: unknown): TopoSig | undefined {
  if (raw == null) return undefined;
  const sig = sanitizeTopoSignature(raw);
  const value = raw as Record<string,unknown>;
  if (!sig || ['dir','normal','axis','relPos','closed','degenerateBox'].some(key => key in value && !(key in sig)))
    throw Error('Dấu nhận dạng cạnh hoặc mặt không hợp lệ.');
  const {geometry,measure} = value;
  if (geometry !== undefined) {
    if (typeof geometry !== 'string' || !['line','circle','ellipse','bspline','other','plane','cylinder','cone','sphere','torus'].includes(geometry))
      throw Error('Loại hình học của tham chiếu không hợp lệ.');
  }
  if (measure !== undefined && (typeof measure !== 'number' || !Number.isFinite(measure) || measure <= 0))
    throw Error('Kích thước tham chiếu không hợp lệ.');
  return {...sig, ...(typeof geometry === 'string' ? {geometry} : {}), ...(typeof measure === 'number' ? {measure} : {})};
}

const unit = (v: number[]): V3 | undefined => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : undefined; };

// Dấu từ lựa chọn khi tạo bước: hướng hai đầu cạnh, hoặc pháp tuyến mặt phẳng.
export function sigOf(kind: 'edge' | 'face', pick: PickRefs & { axis?: [number[], number[]]; plane?: { normal: number[] } }): TopoSig | undefined {
  const saved = kind === 'edge' ? pick.edgeRef : pick.faceRef;
  if (saved) return saved;
  if (kind === 'edge' && pick.axis) { const d = unit(pick.axis[1].map((v, i) => v - pick.axis![0][i])); return d && { dir: d }; }
  if (kind === 'face' && pick.plane) { const n = unit(pick.plane.normal); return n && { normal: n }; }
  return undefined;
}
// Lý do không khớp (để báo người dùng), hoặc null khi chỉ số còn trỏ đúng loại đối tượng.
export function refProblem(body: TopoBodyLike, kind: TopoTargetKind, index: number, sig?: TopoSig): string | null {
  const check = verifyTopoTarget(body, kind, index, sig);
  if (check.status === 'missing' || !sig) return check.problem;
  const geometry = kind === 'edge' ? body.edges[index].curveType : body.faces[index].surfaceType;
  if (sig.geometry && geometry !== sig.geometry) return 'loại hình học của đối tượng đã thay đổi';
  if (check.status !== 'ambiguous' || !sig.relPos || !sig.measure) return check.problem;

  // Hai vòng tròn đồng tâm có thể khác chu vi. Chỉ nhận khi đúng một ứng viên
  // khớp cả tâm và kích thước đã lưu, đồng thời vẫn ở đúng chỉ số đã chọn.
  const matches = check.candidateIndices.filter(i => {
    const now = targetSignature(body, kind, i);
    return now?.geometry === sig.geometry && now?.relPos && now.measure &&
      now.relPos.every((v,k) => Math.abs(v - sig.relPos![k]) < 1e-6) &&
      Math.abs(now.measure - sig.measure!) <= 1e-7 * sig.measure!;
  });
  return matches.length === 1 && matches[0] === index ? null : check.problem;
}
