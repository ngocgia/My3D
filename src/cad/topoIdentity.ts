// Định danh và xác minh đúng đích tô-pô (cạnh, mặt) cho #105.
// Sử dụng đặc trưng hướng/pháp tuyến/trục kết hợp vị trí tương đối so với hộp bao khối
// để phân biệt các cạnh song song, mặt cùng hướng và đối tượng cong trên cùng một khối.
// Hộp bao suy biến và trường hợp mơ hồ luôn được báo lỗi để yêu cầu chọn lại, không âm thầm đổi đích.
// Giữ tương thích ngược với dữ liệu TopoSig cũ (không có chữ ký hoặc chỉ có dir/normal).

export type Vec3 = [number, number, number];
export type TopoTargetKind = 'edge' | 'face';

export interface BoundingBox3D {
  min: Vec3;
  max: Vec3;
}

export interface BoundingBoxInfo {
  min: Vec3;
  max: Vec3;
  span: Vec3;
  maxSpan: number;
  valid: boolean;
  /** Trục nào của hộp bao bị suy biến (chiều dài nhỏ hơn hoặc bằng ngưỡng). */
  degenerateAxes: [boolean, boolean, boolean];
  /** True khi hộp bao thiếu, chứa số không hữu hạn, bị đảo min > max hoặc có trục suy biến. */
  degenerate: boolean;
}

/** Dạng cạnh tối giản, tương thích với TopologyMesh, PickBody và BodyLike của topoRef.ts. */
export interface TopoEdgeLike {
  points: ArrayLike<number>;
  curveType?: 'line' | 'circle' | 'ellipse' | 'bspline' | 'other';
  lengthMm?: number;
  radiusMm?: number;
  circle?: { center: readonly number[]; axis: readonly number[] };
}

/** Dạng mặt tối giản, tương thích với TopologyMesh, PickBody và BodyLike của topoRef.ts. */
export interface TopoFaceLike {
  startTriangle?: number;
  triangleCount?: number;
  surfaceType?: 'plane' | 'cylinder' | 'cone' | 'sphere' | 'torus' | 'bspline' | 'other';
  areaMm2?: number;
  planeFrame?: { origin?: readonly number[]; normal: readonly number[]; xAxis?: readonly number[] };
  radiusMm?: number;
  axis?: { origin: readonly number[]; direction: readonly number[] };
  /** Tâm mặt tùy chọn dùng khi đầu vào chưa mang bộ đệm tam giác đầy đủ. */
  center?: readonly number[];
}

/** Dạng khối tối giản, tương thích trực tiếp với TopologyMesh, PickBody và BodyLike cũ. */
export interface TopoBodyLike {
  faces: readonly TopoFaceLike[];
  edges: readonly TopoEdgeLike[];
  positions?: ArrayLike<number>;
  indices?: ArrayLike<number>;
  vertices?: readonly { position: readonly number[] }[];
  boundingBox?: { min: readonly number[]; max: readonly number[] };
}

/** Dữ liệu lựa chọn tương thích với PickInfo, PickResult và tham số của sigOf cũ. */
export interface TopoPickLike {
  axis?: [readonly number[], readonly number[]];
  plane?: { origin?: readonly number[]; normal: readonly number[]; xAxis?: readonly number[] };
  cylinder?: { axis: { origin: readonly number[]; direction: readonly number[] }; radius?: number; at?: readonly number[] };
  point?: readonly number[];
  /** Tâm hình học của cạnh hoặc mặt nếu bộ chọn đã tính từ lưới khối. */
  center?: readonly number[];
  /** Hộp bao khối tại thời điểm chọn (tùy chọn). */
  boundingBox?: { min: readonly number[]; max: readonly number[] };
}

/** Chữ ký nhận dạng tô-pô mở rộng từ TopoSig cũ ({ dir?, normal? }). */
export interface TopoIdentitySig {
  /** Hướng dây cung đơn vị của cạnh hở (tương thích ngược TopoSig cũ). */
  dir?: Vec3;
  /** Pháp tuyến đơn vị của mặt phẳng (tương thích ngược TopoSig cũ). */
  normal?: Vec3;
  /** Trục đơn vị của cạnh cong khép kín/cung tròn hoặc mặt trụ/nón. */
  axis?: Vec3;
  /** Vị trí tương đối [rx, ry, rz] của tâm đối tượng so với hộp bao khối. */
  relPos?: Vec3;
  /** True nếu cạnh là đường khép kín (ví dụ đường tròn đầy đủ). */
  closed?: boolean;
  /** True nếu chữ ký được tạo khi hộp bao khối suy biến; luôn yêu cầu chọn lại khi kiểm tra. */
  degenerateBox?: boolean;
}

export interface ExtractedEdgeFeature {
  dir?: Vec3;
  axis?: Vec3;
  centroid?: Vec3;
  closed: boolean;
}

export interface ExtractedFaceFeature {
  normal?: Vec3;
  axis?: Vec3;
  centroid?: Vec3;
}

export interface TopoMatchOptions {
  /** Ngưỡng cos góc hướng cạnh hoặc trục (mặc định 0.999, khớp src/topoRef.ts). */
  directionCosTolerance?: number;
  /** Ngưỡng cos góc pháp tuyến mặt phẳng (mặc định 0.999, khớp src/topoRef.ts). */
  normalCosTolerance?: number;
  /** Ngưỡng sai lệch Euclid tối đa trong không gian tọa độ tương đối hộp bao (mặc định 0.05). */
  relPosTolerance?: number;
  /** Khoảng cách tối thiểu giữa đích và ứng viên khác để không bị coi là mơ hồ (mặc định 0.01). */
  ambiguityRelPosTolerance?: number;
  /** Hệ số tách biệt giữa ứng viên gần nhì và sai lệch của đích hiện tại (mặc định 2.5). */
  dominanceRatio?: number;
  /** Ngưỡng chiều dài tối thiểu mỗi trục hộp bao để không coi là suy biến (mặc định 1e-6 mm). */
  degenerateSpanEps?: number;
}

export type TopoVerifyStatus =
  | 'matched'
  | 'legacy'
  | 'missing'
  | 'mismatch'
  | 'ambiguous'
  | 'degenerate';

export interface TopoVerifyResult {
  /** True khi chỉ số hiện tại an toàn để dựng tiếp. */
  ok: boolean;
  status: TopoVerifyStatus;
  /** True khi phải báo lỗi và yêu cầu người dùng chọn lại, không âm thầm đổi đích. */
  requireRepick: boolean;
  /** Lý do không khớp bằng tiếng Việt, hoặc null khi hợp lệ (tương thích refProblem). */
  problem: string | null;
  /** Sai lệch vị trí tương đối của phần tử tại chỉ số hiện tại (nếu tính được). */
  relPosDistance?: number;
  /** Các chỉ số ứng viên phù hợp trên cùng khối (chỉ phục vụ chẩn đoán, không tự đổi đích). */
  candidateIndices: number[];
}

export const DEFAULT_DIRECTION_COS_TOLERANCE = 0.999;
export const DEFAULT_NORMAL_COS_TOLERANCE = 0.999;
export const DEFAULT_REL_POS_TOLERANCE = 0.05;
export const DEFAULT_AMBIGUITY_REL_POS_TOLERANCE = 0.01;
export const DEFAULT_DOMINANCE_RATIO = 2.5;
export const DEFAULT_DEGENERATE_SPAN_EPS = 1e-6;

const DEGENERATE_RATIO_EPS = 1e-9;
const UNIT_EPS = 1e-9;
const SANITIZE_UNIT_TOL = 1e-4;
const SANITIZE_REL_POS_LIMIT = 1000;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function toFiniteVec3(value: unknown): Vec3 | undefined {
  if (!Array.isArray(value) || value.length !== 3) return undefined;
  const x = value[0];
  const y = value[1];
  const z = value[2];
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(z)) return undefined;
  return [x, y, z];
}

function unitVec3(value: readonly number[] | undefined): Vec3 | undefined {
  if (!value || value.length !== 3) return undefined;
  const x = value[0];
  const y = value[1];
  const z = value[2];
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(z)) return undefined;
  const length = Math.hypot(x, y, z);
  if (!(length > UNIT_EPS)) return undefined;
  return [x / length, y / length, z / length];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function normalizeOptions(options?: TopoMatchOptions): Required<TopoMatchOptions> {
  const dirCos = options?.directionCosTolerance;
  const normalCos = options?.normalCosTolerance;
  const relPosTol = options?.relPosTolerance;
  const ambigTol = options?.ambiguityRelPosTolerance;
  const domRatio = options?.dominanceRatio;
  const spanEps = options?.degenerateSpanEps;
  return {
    directionCosTolerance: isFiniteNumber(dirCos) && dirCos >= 0 && dirCos <= 1 ? dirCos : DEFAULT_DIRECTION_COS_TOLERANCE,
    normalCosTolerance: isFiniteNumber(normalCos) && normalCos >= -1 && normalCos <= 1 ? normalCos : DEFAULT_NORMAL_COS_TOLERANCE,
    relPosTolerance: isFiniteNumber(relPosTol) && relPosTol >= 0 ? relPosTol : DEFAULT_REL_POS_TOLERANCE,
    ambiguityRelPosTolerance: isFiniteNumber(ambigTol) && ambigTol >= 0 ? ambigTol : DEFAULT_AMBIGUITY_REL_POS_TOLERANCE,
    dominanceRatio: isFiniteNumber(domRatio) && domRatio >= 1 ? domRatio : DEFAULT_DOMINANCE_RATIO,
    degenerateSpanEps: isFiniteNumber(spanEps) && spanEps > 0 ? spanEps : DEFAULT_DEGENERATE_SPAN_EPS,
  };
}

function invalidBoundingBoxInfo(): BoundingBoxInfo {
  return {
    min: [0, 0, 0],
    max: [0, 0, 0],
    span: [0, 0, 0],
    maxSpan: 0,
    valid: false,
    degenerateAxes: [true, true, true],
    degenerate: true,
  };
}

function buildBoundingBoxInfo(min: Vec3, max: Vec3, spanEps: number): BoundingBoxInfo {
  const rawSpan: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  if (rawSpan[0] < -spanEps || rawSpan[1] < -spanEps || rawSpan[2] < -spanEps) {
    return invalidBoundingBoxInfo();
  }
  const span: Vec3 = [
    Math.max(0, rawSpan[0]),
    Math.max(0, rawSpan[1]),
    Math.max(0, rawSpan[2]),
  ];
  const maxSpan = Math.max(span[0], span[1], span[2]);
  const axisDegenerate = (length: number): boolean =>
    length <= spanEps || (maxSpan > 0 && length / maxSpan <= DEGENERATE_RATIO_EPS);
  const degenerateAxes: [boolean, boolean, boolean] = [
    axisDegenerate(span[0]),
    axisDegenerate(span[1]),
    axisDegenerate(span[2]),
  ];
  return {
    min: [...min],
    max: [...max],
    span,
    maxSpan,
    valid: true,
    degenerateAxes,
    degenerate: degenerateAxes[0] || degenerateAxes[1] || degenerateAxes[2],
  };
}

/** Phân tích hộp bao trực tiếp từ cặp min/max, kiểm tra hữu hạn và trục suy biến. */
export function analyzeBoundingBox(
  box: { min: readonly number[]; max: readonly number[] } | undefined,
  spanEps = DEFAULT_DEGENERATE_SPAN_EPS,
): BoundingBoxInfo {
  if (!box) return invalidBoundingBoxInfo();
  const min = toFiniteVec3(box.min);
  const max = toFiniteVec3(box.max);
  if (!min || !max) return invalidBoundingBoxInfo();
  const eps = isFiniteNumber(spanEps) && spanEps > 0 ? spanEps : DEFAULT_DEGENERATE_SPAN_EPS;
  return buildBoundingBoxInfo(min, max, eps);
}

/**
 * Lấy hộp bao của khối: ưu tiên `body.boundingBox` (hộp bao giải tích từ nhân B-rep);
 * chỉ tự tính từ lưới/cạnh/đỉnh/mặt khi dữ liệu tối giản chưa kèm `boundingBox`.
 */
export function computeBoundingBoxInfo(
  body: TopoBodyLike,
  spanEps = DEFAULT_DEGENERATE_SPAN_EPS,
): BoundingBoxInfo {
  const eps = isFiniteNumber(spanEps) && spanEps > 0 ? spanEps : DEFAULT_DEGENERATE_SPAN_EPS;
  if (body.boundingBox !== undefined) {
    return analyzeBoundingBox(body.boundingBox, eps);
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let hasPoint = false;

  const includePoint = (x: number, y: number, z: number): boolean => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
    hasPoint = true;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
    return true;
  };

  if (body.positions && body.positions.length >= 3) {
    const count = Math.floor(body.positions.length / 3) * 3;
    for (let i = 0; i < count; i += 3) {
      if (!includePoint(body.positions[i], body.positions[i + 1], body.positions[i + 2])) {
        return invalidBoundingBoxInfo();
      }
    }
  }
  for (const edge of body.edges) {
    const pts = edge.points;
    const count = Math.floor(pts.length / 3) * 3;
    for (let i = 0; i < count; i += 3) {
      if (!includePoint(pts[i], pts[i + 1], pts[i + 2])) {
        return invalidBoundingBoxInfo();
      }
    }
  }
  if (body.vertices) {
    for (const vertex of body.vertices) {
      const p = toFiniteVec3(vertex.position);
      if (!p || !includePoint(p[0], p[1], p[2])) return invalidBoundingBoxInfo();
    }
  }
  if (!hasPoint) {
    for (const face of body.faces) {
      const p = toFiniteVec3(face.center) ?? toFiniteVec3(face.planeFrame?.origin) ?? toFiniteVec3(face.axis?.origin);
      if (p) includePoint(p[0], p[1], p[2]);
    }
  }

  if (!hasPoint) return invalidBoundingBoxInfo();
  return buildBoundingBoxInfo([minX, minY, minZ], [maxX, maxY, maxZ], eps);
}

/** Chuẩn hóa tọa độ điểm theo hộp bao không suy biến về miền vị trí tương đối. */
export function computeRelativePosition(
  point: readonly number[],
  box: BoundingBoxInfo,
): Vec3 | undefined {
  if (!box.valid || box.degenerate) return undefined;
  const p = toFiniteVec3(point);
  if (!p) return undefined;
  return [
    (p[0] - box.min[0]) / box.span[0],
    (p[1] - box.min[1]) / box.span[1],
    (p[2] - box.min[2]) / box.span[2],
  ];
}

/** Trích xuất đặc trưng hình học của cạnh: tâm theo độ dài cung, trạng thái khép kín, hướng dây cung và trục cong. */
export function extractEdgeFeature(edge: TopoEdgeLike): ExtractedEdgeFeature {
  const pts = edge.points;
  const vertexCount = Math.floor(pts.length / 3);
  const circleAxis = unitVec3(edge.circle?.axis);

  if (vertexCount <= 0) {
    return {
      axis: circleAxis,
      centroid: toFiniteVec3(edge.circle?.center),
      closed: false,
    };
  }

  // Kiểm tra toàn bộ tọa độ điểm cạnh phải hữu hạn.
  for (let i = 0; i < vertexCount * 3; i++) {
    if (!Number.isFinite(pts[i])) {
      return { axis: circleAxis, closed: false };
    }
  }

  if (vertexCount === 1) {
    return {
      axis: circleAxis,
      centroid: [pts[0], pts[1], pts[2]],
      closed: false,
    };
  }

  // Tính trọng tâm có trọng số theo độ dài từng đoạn gấp khúc để bất biến khi chia lưới cạnh khác mật độ.
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let totalLen = 0;
  for (let i = 3; i < vertexCount * 3; i += 3) {
    const ax = pts[i - 3];
    const ay = pts[i - 2];
    const az = pts[i - 1];
    const bx = pts[i];
    const by = pts[i + 1];
    const bz = pts[i + 2];
    const segLen = Math.hypot(bx - ax, by - ay, bz - az);
    if (segLen > 0) {
      totalLen += segLen;
      sumX += segLen * (ax + bx) * 0.5;
      sumY += segLen * (ay + by) * 0.5;
      sumZ += segLen * (az + bz) * 0.5;
    }
  }

  const last = (vertexCount - 1) * 3;
  const dx = pts[last] - pts[0];
  const dy = pts[last + 1] - pts[1];
  const dz = pts[last + 2] - pts[2];
  const chordLen = Math.hypot(dx, dy, dz);
  const closed = totalLen > UNIT_EPS && chordLen <= Math.max(1e-6, totalLen * 1e-4);

  const centroid: Vec3 = totalLen > 1e-12
    ? [sumX / totalLen, sumY / totalLen, sumZ / totalLen]
    : [pts[0], pts[1], pts[2]];

  const dir = !closed && chordLen > UNIT_EPS ? unitVec3([dx, dy, dz]) : undefined;

  let axis = circleAxis;
  if (!axis && closed && vertexCount >= 3) {
    // Phương pháp Newell xác định pháp tuyến mặt phẳng chứa vòng cạnh cong khép kín.
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let i = 0; i < vertexCount; i++) {
      const i3 = i * 3;
      const j3 = ((i + 1) % vertexCount) * 3;
      const x1 = pts[i3];
      const y1 = pts[i3 + 1];
      const z1 = pts[i3 + 2];
      const x2 = pts[j3];
      const y2 = pts[j3 + 1];
      const z2 = pts[j3 + 2];
      nx += (y1 - y2) * (z1 + z2);
      ny += (z1 - z2) * (x1 + x2);
      nz += (x1 - x2) * (y1 + y2);
    }
    axis = unitVec3([nx, ny, nz]);
  }

  return { dir, axis, centroid, closed };
}

/**
 * Trích xuất đặc trưng hình học của mặt: pháp tuyến mặt phẳng, trục mặt cong và tâm mặt.
 * Ưu tiên trọng tâm theo diện tích tam giác của chính mặt đó để phân biệt các mặt đồng phẳng tách rời
 * (vì planeFrame.origin từ OpenCASCADE chỉ là một điểm bất kỳ trên mặt phẳng vô hạn).
 */
export function extractFaceFeature(body: TopoBodyLike, face: TopoFaceLike): ExtractedFaceFeature {
  const normal = unitVec3(face.planeFrame?.normal);
  const axis = unitVec3(face.axis?.direction);
  let centroid: Vec3 | undefined;

  if (
    body.positions &&
    body.indices &&
    typeof face.startTriangle === 'number' &&
    typeof face.triangleCount === 'number' &&
    Number.isInteger(face.startTriangle) &&
    Number.isInteger(face.triangleCount) &&
    face.startTriangle >= 0 &&
    face.triangleCount > 0 &&
    (face.startTriangle + face.triangleCount) * 3 <= body.indices.length
  ) {
    const pos = body.positions;
    const idx = body.indices;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let totalArea = 0;
    let meshValid = true;

    for (let t = face.startTriangle; t < face.startTriangle + face.triangleCount; t++) {
      const i = idx[3 * t] * 3;
      const j = idx[3 * t + 1] * 3;
      const k = idx[3 * t + 2] * 3;
      if (
        !Number.isInteger(i) || !Number.isInteger(j) || !Number.isInteger(k) ||
        i < 0 || j < 0 || k < 0 ||
        i + 2 >= pos.length || j + 2 >= pos.length || k + 2 >= pos.length
      ) {
        meshValid = false;
        break;
      }
      const x0 = pos[i], y0 = pos[i + 1], z0 = pos[i + 2];
      const x1 = pos[j], y1 = pos[j + 1], z1 = pos[j + 2];
      const x2 = pos[k], y2 = pos[k + 1], z2 = pos[k + 2];
      if (
        !Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(z0) ||
        !Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(z1) ||
        !Number.isFinite(x2) || !Number.isFinite(y2) || !Number.isFinite(z2)
      ) {
        meshValid = false;
        break;
      }
      const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
      const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
      const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * 0.5;
      if (area > 0) {
        totalArea += area;
        sumX += area * (x0 + x1 + x2) / 3;
        sumY += area * (y0 + y1 + y2) / 3;
        sumZ += area * (z0 + z1 + z2) / 3;
      }
    }

    if (meshValid && totalArea > 1e-12) {
      centroid = [sumX / totalArea, sumY / totalArea, sumZ / totalArea];
    }
  }

  if (!centroid) {
    centroid = toFiniteVec3(face.center)
      ?? toFiniteVec3(face.planeFrame?.origin)
      ?? toFiniteVec3(face.axis?.origin);
  }

  return { normal, axis, centroid };
}

/**
 * Tạo chữ ký nhận dạng đầy đủ từ khối và chỉ số cạnh/mặt.
 * Khi hộp bao suy biến, không ghi NaN/Infinity vào `relPos` mà gắn `degenerateBox: true`.
 */
export function createTopoSignature(
  body: TopoBodyLike,
  kind: TopoTargetKind,
  index: number,
  options?: Pick<TopoMatchOptions, 'degenerateSpanEps'>,
): TopoIdentitySig | undefined {
  const list = kind === 'edge' ? body.edges : body.faces;
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return undefined;

  const rawSpanEps = options?.degenerateSpanEps;
  const spanEps = isFiniteNumber(rawSpanEps) && rawSpanEps > 0
    ? rawSpanEps
    : DEFAULT_DEGENERATE_SPAN_EPS;
  const box = computeBoundingBoxInfo(body, spanEps);

  if (kind === 'edge') {
    const feat = extractEdgeFeature(body.edges[index]);
    const sig: TopoIdentitySig = { closed: feat.closed };
    if (feat.dir) sig.dir = feat.dir;
    if (feat.axis) sig.axis = feat.axis;
    if (box.degenerate) {
      sig.degenerateBox = true;
    } else if (feat.centroid) {
      const relPos = computeRelativePosition(feat.centroid, box);
      if (relPos) sig.relPos = relPos;
    }
    return sig.dir || sig.axis || sig.relPos || sig.degenerateBox ? sig : undefined;
  }

  const feat = extractFaceFeature(body, body.faces[index]);
  const sig: TopoIdentitySig = {};
  if (feat.normal) sig.normal = feat.normal;
  if (feat.axis) sig.axis = feat.axis;
  if (box.degenerate) {
    sig.degenerateBox = true;
  } else if (feat.centroid) {
    const relPos = computeRelativePosition(feat.centroid, box);
    if (relPos) sig.relPos = relPos;
  }
  return sig.normal || sig.axis || sig.relPos || sig.degenerateBox ? sig : undefined;
}

/**
 * Tạo chữ ký nhận dạng từ dữ liệu lựa chọn (`PickInfo`/`PickResult`) kèm hộp bao tùy chọn.
 * Tương thích với `sigOf` trong `src/topoRef.ts`. Với mặt phẳng, chỉ gắn `relPos` khi có `pick.center`
 * để tránh lệch với trọng tâm tam giác do `plane.origin` của OpenCASCADE có thể nằm ở góc mặt.
 */
export function createTopoSignatureFromPick(
  kind: TopoTargetKind,
  pick: TopoPickLike,
  boundingBox?: { min: readonly number[]; max: readonly number[] },
  options?: Pick<TopoMatchOptions, 'degenerateSpanEps'>,
): TopoIdentitySig | undefined {
  const boxInput = boundingBox ?? pick.boundingBox;
  const rawSpanEps = options?.degenerateSpanEps;
  const spanEps = isFiniteNumber(rawSpanEps) && rawSpanEps > 0
    ? rawSpanEps
    : DEFAULT_DEGENERATE_SPAN_EPS;
  const box = boxInput ? analyzeBoundingBox(boxInput, spanEps) : undefined;

  if (kind === 'edge') {
    const sig: TopoIdentitySig = {};
    let center = toFiniteVec3(pick.center);
    if (pick.axis) {
      const a = toFiniteVec3(pick.axis[0]);
      const b = toFiniteVec3(pick.axis[1]);
      if (a && b) {
        const dir = unitVec3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
        if (dir) {
          sig.dir = dir;
          sig.closed = false;
        }
        if (!center) {
          center = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
        }
      }
    }
    if (box) {
      if (box.degenerate) {
        sig.degenerateBox = true;
      } else if (center) {
        const relPos = computeRelativePosition(center, box);
        if (relPos) sig.relPos = relPos;
      }
    }
    return sig.dir || sig.axis || sig.relPos || sig.degenerateBox ? sig : undefined;
  }

  const sig: TopoIdentitySig = {};
  const normal = unitVec3(pick.plane?.normal);
  if (normal) sig.normal = normal;
  const cylAxis = unitVec3(pick.cylinder?.axis.direction);
  if (cylAxis) sig.axis = cylAxis;
  const center = toFiniteVec3(pick.center);
  if (box) {
    if (box.degenerate) {
      sig.degenerateBox = true;
    } else if (center) {
      const relPos = computeRelativePosition(center, box);
      if (relPos) sig.relPos = relPos;
    }
  }
  return sig.normal || sig.axis || sig.relPos || sig.degenerateBox ? sig : undefined;
}

/**
 * Chuẩn hóa chữ ký nhận dạng đọc từ tệp JSON cũ hoặc mới.
 * Giữ lại các trường hợp lệ (`dir`, `normal`, `axis`, `relPos`, `closed`, `degenerateBox`) và loại bỏ trường lạ.
 */
export function sanitizeTopoSignature(raw: unknown): TopoIdentitySig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;

  const sanitizeUnit = (value: unknown): Vec3 | undefined => {
    const v = toFiniteVec3(value);
    if (!v) return undefined;
    const len = Math.hypot(v[0], v[1], v[2]);
    if (Math.abs(len - 1) >= SANITIZE_UNIT_TOL) return undefined;
    return [v[0] / len, v[1] / len, v[2] / len];
  };

  const dir = sanitizeUnit(r.dir);
  const normal = sanitizeUnit(r.normal);
  const axis = sanitizeUnit(r.axis);
  const rawRelPos = toFiniteVec3(r.relPos);
  const relPos = rawRelPos && rawRelPos.every(v => Math.abs(v) <= SANITIZE_REL_POS_LIMIT)
    ? rawRelPos
    : undefined;
  const closed = typeof r.closed === 'boolean' ? r.closed : undefined;
  const degenerateBox = r.degenerateBox === true ? true : undefined;

  if (!dir && !normal && !axis && !relPos && !degenerateBox) return undefined;
  const out: TopoIdentitySig = {};
  if (dir) out.dir = dir;
  if (normal) out.normal = normal;
  if (axis) out.axis = axis;
  if (relPos) out.relPos = relPos;
  if (closed !== undefined) out.closed = closed;
  if (degenerateBox) out.degenerateBox = true;
  return out;
}

interface ParsedSig {
  dir?: Vec3;
  normal?: Vec3;
  axis?: Vec3;
  relPos?: Vec3;
  closed?: boolean;
  degenerateBox: boolean;
  invalidReason?: string;
}

function parseSignature(sig: TopoIdentitySig): ParsedSig {
  const out: ParsedSig = {
    closed: typeof sig.closed === 'boolean' ? sig.closed : undefined,
    degenerateBox: sig.degenerateBox === true,
  };
  if (sig.dir !== undefined) {
    const d = unitVec3(sig.dir);
    if (!d) return { ...out, invalidReason: 'chữ ký hướng cạnh không hợp lệ' };
    out.dir = d;
  }
  if (sig.normal !== undefined) {
    const n = unitVec3(sig.normal);
    if (!n) return { ...out, invalidReason: 'chữ ký pháp tuyến mặt không hợp lệ' };
    out.normal = n;
  }
  if (sig.axis !== undefined) {
    const a = unitVec3(sig.axis);
    if (!a) return { ...out, invalidReason: 'chữ ký trục hình học không hợp lệ' };
    out.axis = a;
  }
  if (sig.relPos !== undefined) {
    const rp = toFiniteVec3(sig.relPos);
    if (!rp) return { ...out, invalidReason: 'chữ ký vị trí tương đối không hợp lệ' };
    out.relPos = rp;
  }
  return out;
}

function edgeOrientationProblem(
  feat: ExtractedEdgeFeature,
  sig: ParsedSig,
  opts: Required<TopoMatchOptions>,
): string | null {
  if (sig.closed !== undefined && feat.closed !== sig.closed) {
    return 'chỉ số cạnh giờ trỏ sang cạnh khác dạng hở/khép kín';
  }
  if (sig.dir) {
    if (!feat.dir || Math.abs(dot3(feat.dir, sig.dir)) < opts.directionCosTolerance) {
      return 'chỉ số cạnh giờ trỏ sang cạnh khác hướng';
    }
  }
  if (sig.axis) {
    if (!feat.axis || Math.abs(dot3(feat.axis, sig.axis)) < opts.directionCosTolerance) {
      return 'chỉ số cạnh giờ trỏ sang cạnh cong khác hướng';
    }
  }
  return null;
}

function faceOrientationProblem(
  feat: ExtractedFaceFeature,
  sig: ParsedSig,
  opts: Required<TopoMatchOptions>,
): string | null {
  if (sig.normal) {
    if (!feat.normal || dot3(feat.normal, sig.normal) < opts.normalCosTolerance) {
      return 'chỉ số mặt giờ trỏ sang mặt khác hướng';
    }
  }
  if (sig.axis) {
    if (!feat.axis || Math.abs(dot3(feat.axis, sig.axis)) < opts.directionCosTolerance) {
      return 'chỉ số mặt giờ trỏ sang mặt cong khác trục';
    }
  }
  return null;
}

/**
 * Kiểm tra chỉ số cạnh/mặt có còn trỏ đúng đích ban đầu hay không.
 * - Tương thích dữ liệu cũ: chấp nhận khi không có `sig` hoặc `sig` cũ chỉ có `dir`/`normal` mà hướng tại `index` vẫn khớp.
 * - Khi có `relPos`: xác minh hộp bao không suy biến, khớp hướng/pháp tuyến/trục, khớp vị trí tương đối,
 *   và kiểm tra mọi ứng viên song song/cùng hướng khác trên cùng khối để phát hiện mơ hồ.
 * - Không bao giờ âm thầm đổi sang chỉ số khác; mọi trường hợp lệch, suy biến hoặc mơ hồ đều trả `requireRepick: true`.
 */
export function verifyTopoTarget(
  body: TopoBodyLike,
  kind: TopoTargetKind,
  index: number,
  sig?: TopoIdentitySig,
  options?: TopoMatchOptions,
): TopoVerifyResult {
  const list = kind === 'edge' ? body.edges : body.faces;
  if (!Number.isInteger(index) || index < 0 || index >= list.length) {
    return {
      ok: false,
      status: 'missing',
      requireRepick: true,
      problem: kind === 'edge' ? 'cạnh được chọn không còn tồn tại' : 'mặt được chọn không còn tồn tại',
      candidateIndices: [],
    };
  }

  if (!sig) {
    return {
      ok: true,
      status: 'legacy',
      requireRepick: false,
      problem: null,
      candidateIndices: [index],
    };
  }

  const parsed = parseSignature(sig);
  if (parsed.invalidReason) {
    return {
      ok: false,
      status: 'mismatch',
      requireRepick: true,
      problem: parsed.invalidReason,
      candidateIndices: [],
    };
  }

  if (parsed.degenerateBox) {
    return {
      ok: false,
      status: 'degenerate',
      requireRepick: true,
      problem: kind === 'edge'
        ? 'hộp bao suy biến lúc lưu tham chiếu cạnh, hãy chọn lại'
        : 'hộp bao suy biến lúc lưu tham chiếu mặt, hãy chọn lại',
      candidateIndices: [],
    };
  }

  const hasOrientation = Boolean(parsed.dir || parsed.normal || parsed.axis || parsed.closed !== undefined);
  if (!hasOrientation && !parsed.relPos) {
    return {
      ok: true,
      status: 'legacy',
      requireRepick: false,
      problem: null,
      candidateIndices: [index],
    };
  }

  const opts = normalizeOptions(options);
  const box = parsed.relPos ? computeBoundingBoxInfo(body, opts.degenerateSpanEps) : undefined;
  if (parsed.relPos && (!box || !box.valid || box.degenerate)) {
    return {
      ok: false,
      status: 'degenerate',
      requireRepick: true,
      problem: kind === 'edge'
        ? 'hộp bao vật thể suy biến, không thể xác minh vị trí tương đối của cạnh'
        : 'hộp bao vật thể suy biến, không thể xác minh vị trí tương đối của mặt',
      candidateIndices: [],
    };
  }

  const extractAt = (i: number): { orientationProblem: string | null; centroid?: Vec3 } => {
    if (kind === 'edge') {
      const feat = extractEdgeFeature(body.edges[i]);
      return {
        orientationProblem: edgeOrientationProblem(feat, parsed, opts),
        centroid: feat.centroid,
      };
    }
    const feat = extractFaceFeature(body, body.faces[i]);
    return {
      orientationProblem: faceOrientationProblem(feat, parsed, opts),
      centroid: feat.centroid,
    };
  };

  const target = extractAt(index);

  // Dữ liệu cũ không có relPos: giữ tương thích ngược với src/topoRef.ts (chỉ kiểm tra hướng/pháp tuyến tại index).
  if (!parsed.relPos) {
    const legacyCandidates: number[] = [];
    for (let i = 0; i < list.length; i++) {
      const item = i === index ? target : extractAt(i);
      if (!item.orientationProblem) legacyCandidates.push(i);
    }
    if (target.orientationProblem) {
      return {
        ok: false,
        status: 'mismatch',
        requireRepick: true,
        problem: target.orientationProblem,
        candidateIndices: legacyCandidates,
      };
    }
    return {
      ok: true,
      status: 'legacy',
      requireRepick: false,
      problem: null,
      candidateIndices: legacyCandidates,
    };
  }

  // Thu thập toàn bộ ứng viên cùng hướng kèm khoảng cách vị trí tương đối để vừa phát hiện đổi thứ tự vừa phát hiện mơ hồ.
  const scoredMatches: Array<{ index: number; dist: number }> = [];
  let targetRelPosDist: number | undefined;

  for (let i = 0; i < list.length; i++) {
    const item = i === index ? target : extractAt(i);
    if (item.orientationProblem) continue;
    const relPos = item.centroid && box ? computeRelativePosition(item.centroid, box) : undefined;
    if (!relPos) continue;
    const dist = dist3(relPos, parsed.relPos);
    if (i === index) targetRelPosDist = dist;
    scoredMatches.push({ index: i, dist });
  }

  const withinTolerance = scoredMatches
    .filter(m => m.dist <= opts.relPosTolerance)
    .sort((a, b) => a.dist - b.dist || a.index - b.index);

  if (target.orientationProblem) {
    return {
      ok: false,
      status: 'mismatch',
      requireRepick: true,
      problem: target.orientationProblem,
      candidateIndices: withinTolerance.map(m => m.index),
    };
  }

  if (targetRelPosDist === undefined) {
    return {
      ok: false,
      status: 'degenerate',
      requireRepick: true,
      problem: kind === 'edge'
        ? 'cạnh được chọn bị suy biến, không tính được vị trí tương đối'
        : 'mặt được chọn bị suy biến, không tính được vị trí tương đối',
      candidateIndices: withinTolerance.map(m => m.index),
    };
  }

  if (targetRelPosDist > opts.relPosTolerance) {
    const problem = kind === 'edge'
      ? (parsed.dir
        ? 'chỉ số cạnh giờ trỏ sang cạnh song song ở vị trí khác'
        : 'chỉ số cạnh giờ trỏ sang cạnh ở vị trí khác')
      : (parsed.normal
        ? 'chỉ số mặt giờ trỏ sang mặt cùng hướng ở vị trí khác'
        : 'chỉ số mặt giờ trỏ sang mặt ở vị trí khác');
    return {
      ok: false,
      status: 'mismatch',
      requireRepick: true,
      problem,
      relPosDistance: targetRelPosDist,
      candidateIndices: withinTolerance.map(m => m.index),
    };
  }

  // Kiểm tra các ứng viên cùng hướng khác nằm quá gần vùng đích -> mơ hồ, yêu cầu chọn lại thay vì đoán.
  const ambiguityLimit = Math.max(
    targetRelPosDist * opts.dominanceRatio,
    targetRelPosDist + opts.ambiguityRelPosTolerance,
  );
  const competitors = scoredMatches.filter(m => m.index !== index && m.dist <= ambiguityLimit);

  if (competitors.length > 0) {
    const ambiguousList = [
      { index, dist: targetRelPosDist },
      ...competitors,
    ].sort((a, b) => a.dist - b.dist || a.index - b.index);
    const problem = kind === 'edge'
      ? (parsed.dir
        ? 'có nhiều cạnh song song ở vị trí tương đối gần nhau, hãy chọn lại để tránh nhầm đích'
        : 'có nhiều cạnh ở vị trí tương đối gần nhau, hãy chọn lại để tránh nhầm đích')
      : (parsed.normal
        ? 'có nhiều mặt cùng hướng ở vị trí tương đối gần nhau, hãy chọn lại để tránh nhầm đích'
        : 'có nhiều mặt ở vị trí tương đối gần nhau, hãy chọn lại để tránh nhầm đích');
    return {
      ok: false,
      status: 'ambiguous',
      requireRepick: true,
      problem,
      relPosDistance: targetRelPosDist,
      candidateIndices: ambiguousList.map(m => m.index),
    };
  }

  return {
    ok: true,
    status: 'matched',
    requireRepick: false,
    problem: null,
    relPosDistance: targetRelPosDist,
    candidateIndices: [index],
  };
}

/** Hàm gọn tương thích trực tiếp chữ ký của `refProblem` trong `src/topoRef.ts`. */
export function topoRefProblem(
  body: TopoBodyLike,
  kind: TopoTargetKind,
  index: number,
  sig?: TopoIdentitySig,
  options?: TopoMatchOptions,
): string | null {
  return verifyTopoTarget(body, kind, index, sig, options).problem;
}
