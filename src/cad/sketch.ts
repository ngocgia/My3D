// Động cơ Phác thảo 2D (Sketching Engine) chuẩn Shapr3D:
// - Thực thể 2D: Điểm, Đoạn thẳng, Đường tròn, Cung tròn, Elip, Spline, Hình chữ nhật, Đa giác đều.
// - Bộ giải ràng buộc 2D (Levenberg-Marquardt) hỗ trợ 14 loại ràng buộc hình học & kích thước.
// - Tự động nhận diện vùng kín & lỗ rỗng (Planar Half-Edge Face Extraction) để kéo đùn (Extrude).
// - Bắt điểm thông minh (Snap), Cắt đoạn (Trim), Offset 2D, Đối xứng 2D (Mirror).

export interface Vec2 {
  x: number;
  y: number;
}

export interface SketchPoint {
  id: string;
  x: number;
  y: number;
  fixed?: boolean;
}

export type SketchEntity =
  | { id: string; type: 'line'; startId: string; endId: string; construction: boolean }
  | { id: string; type: 'circle'; centerId: string; radius: number; construction: boolean }
  | { id: string; type: 'arc'; centerId: string; startId: string; endId: string; ccw: boolean; construction: boolean }
  | { id: string; type: 'ellipse'; centerId: string; rx: number; ry: number; rotationRad: number; construction: boolean }
  | { id: string; type: 'spline'; pointIds: string[]; closed: boolean; construction: boolean };

export type SketchConstraint =
  | { id: string; type: 'coincident'; pointA: string; pointB: string }
  | { id: string; type: 'fixed'; pointId: string; x: number; y: number }
  | { id: string; type: 'horizontal'; lineId: string }
  | { id: string; type: 'vertical'; lineId: string }
  | { id: string; type: 'parallel'; lineA: string; lineB: string }
  | { id: string; type: 'perpendicular'; lineA: string; lineB: string }
  | { id: string; type: 'equal'; entityA: string; entityB: string }
  | { id: string; type: 'concentric'; entityA: string; entityB: string }
  | { id: string; type: 'tangent'; entityA: string; entityB: string }
  | { id: string; type: 'midpoint'; pointId: string; lineId: string }
  | { id: string; type: 'symmetric'; pointA: string; pointB: string; axisLineId: string }
  | { id: string; type: 'distance'; pointA: string; pointB: string; valueMm: number }
  | { id: string; type: 'angle'; lineA: string; lineB: string; valueDeg: number }
  | { id: string; type: 'radius'; circleId: string; valueMm: number }
  | { id: string; type: 'pointOnCircle'; pointId: string; circleId: string };

export interface SketchDocument {
  id: string;
  points: SketchPoint[];
  entities: SketchEntity[];
  constraints: SketchConstraint[];
}

export interface ClosedProfile2D {
  id: string;
  outer: Vec2[];
  holes: Vec2[][];
  areaMm2: number;
  centroid: Vec2;
  sourceEntityIds: string[];
}

export interface ConstraintSolveResult {
  sketch: SketchDocument;
  converged: boolean;
  iterations: number;
  maxError: number;
  degreesOfFreedom: number;
  status: 'under-constrained' | 'fully-constrained' | 'over-constrained';
}

export interface SnapResult {
  point: Vec2;
  kind: 'endpoint' | 'midpoint' | 'center' | 'intersection' | 'grid' | 'free';
  sourceId?: string;
}

export function createEmptySketch(id = 'sketch-1'): SketchDocument {
  return { id, points: [], entities: [], constraints: [] };
}

function cloneSketch(sketch: SketchDocument): SketchDocument {
  return {
    id: sketch.id,
    points: sketch.points.map(p => ({ ...p })),
    entities: sketch.entities.map(e => (e.type === 'spline' ? { ...e, pointIds: [...e.pointIds] } : { ...e })),
    constraints: sketch.constraints.map(c => ({ ...c })),
  };
}

// Tạo nhanh hình chữ nhật kèm sẵn ràng buộc ngang/dọc chuẩn Shapr3D.
export function addRectangleToSketch(
  sketch: SketchDocument,
  x: number,
  y: number,
  width: number,
  height: number,
  prefix: string,
  construction = false,
): SketchDocument {
  const next = cloneSketch(sketch);
  const p1 = `${prefix}-p1`;
  const p2 = `${prefix}-p2`;
  const p3 = `${prefix}-p3`;
  const p4 = `${prefix}-p4`;
  next.points.push(
    { id: p1, x, y },
    { id: p2, x: x + width, y },
    { id: p3, x: x + width, y: y + height },
    { id: p4, x, y: y + height },
  );
  const l1 = `${prefix}-l1`;
  const l2 = `${prefix}-l2`;
  const l3 = `${prefix}-l3`;
  const l4 = `${prefix}-l4`;
  next.entities.push(
    { id: l1, type: 'line', startId: p1, endId: p2, construction },
    { id: l2, type: 'line', startId: p2, endId: p3, construction },
    { id: l3, type: 'line', startId: p3, endId: p4, construction },
    { id: l4, type: 'line', startId: p4, endId: p1, construction },
  );
  next.constraints.push(
    { id: `${prefix}-c1`, type: 'horizontal', lineId: l1 },
    { id: `${prefix}-c2`, type: 'vertical', lineId: l2 },
    { id: `${prefix}-c3`, type: 'horizontal', lineId: l3 },
    { id: `${prefix}-c4`, type: 'vertical', lineId: l4 },
  );
  return next;
}

// Tạo nhanh đa giác đều N cạnh (từ 3 tới 64 cạnh).
export function addRegularPolygonToSketch(
  sketch: SketchDocument,
  centerX: number,
  centerY: number,
  radius: number,
  sides: number,
  prefix: string,
  construction = false,
): SketchDocument {
  const n = Math.max(3, Math.min(64, Math.round(sides)));
  const next = cloneSketch(sketch);
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n;
    const pid = `${prefix}-p${i}`;
    ids.push(pid);
    next.points.push({ id: pid, x: centerX + radius * Math.cos(angle), y: centerY + radius * Math.sin(angle) });
  }
  for (let i = 0; i < n; i++) {
    next.entities.push({
      id: `${prefix}-l${i}`,
      type: 'line',
      startId: ids[i],
      endId: ids[(i + 1) % n],
      construction,
    });
  }
  return next;
}

// Giải hệ tuyến tính A * x = b bằng khử Gauss có chọn phần tử trụ theo cột.
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, idx) => [...row, b[idx]]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivot = row;
      }
    }
    if (maxVal < 1e-14) return null;
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      if (Math.abs(factor) < 1e-16) continue;
      for (let j = col; j <= n; j++) M[row][j] -= factor * M[col][j];
    }
  }
  return M.map(row => row[n]);
}

// Bộ giải ràng buộc 2D bằng phương pháp Levenberg-Marquardt (Damped Gauss-Newton).
export function solveSketchConstraints(
  input: SketchDocument,
  options: { maxIterations?: number; tolerance?: number } = {},
): ConstraintSolveResult {
  const maxIterations = options.maxIterations ?? 80;
  const tolerance = options.tolerance ?? 1e-6;
  const sketch = cloneSketch(input);

  const pointMap = new Map<string, SketchPoint>();
  sketch.points.forEach(p => pointMap.set(p.id, p));
  const entityMap = new Map<string, SketchEntity>();
  sketch.entities.forEach(e => entityMap.set(e.id, e));

  // Lập danh sách biến ẩn (tọa độ các điểm không cố định và bán kính đường tròn).
  type VarRef =
    | { kind: 'px'; point: SketchPoint }
    | { kind: 'py'; point: SketchPoint }
    | { kind: 'cr'; entity: Extract<SketchEntity, { type: 'circle' }> };

  const vars: VarRef[] = [];
  for (const p of sketch.points) {
    if (!p.fixed) {
      vars.push({ kind: 'px', point: p }, { kind: 'py', point: p });
    }
  }
  for (const e of sketch.entities) {
    if (e.type === 'circle') {
      vars.push({ kind: 'cr', entity: e });
    }
  }

  const getVar = (v: VarRef) => (v.kind === 'px' ? v.point.x : v.kind === 'py' ? v.point.y : v.entity.radius);
  const setVar = (v: VarRef, value: number) => {
    if (v.kind === 'px') v.point.x = value;
    else if (v.kind === 'py') v.point.y = value;
    else v.entity.radius = Math.max(1e-4, value);
  };

  function getLinePoints(lineId: string): [SketchPoint, SketchPoint] | null {
    const ent = entityMap.get(lineId);
    if (!ent || ent.type !== 'line') return null;
    const a = pointMap.get(ent.startId);
    const b = pointMap.get(ent.endId);
    return a && b ? [a, b] : null;
  }

  function getCenter(entityId: string): SketchPoint | null {
    const ent = entityMap.get(entityId);
    if (!ent || (ent.type !== 'circle' && ent.type !== 'arc' && ent.type !== 'ellipse')) return null;
    return pointMap.get(ent.centerId) ?? null;
  }

  // Tính véc-tơ sai số (residuals) cho toàn bộ ràng buộc hiện tại.
  function evaluateResiduals(): number[] {
    const r: number[] = [];
    for (const c of sketch.constraints) {
      switch (c.type) {
        case 'coincident': {
          const a = pointMap.get(c.pointA);
          const b = pointMap.get(c.pointB);
          if (a && b) { r.push(a.x - b.x, a.y - b.y); }
          break;
        }
        case 'fixed': {
          const p = pointMap.get(c.pointId);
          if (p) { r.push(p.x - c.x, p.y - c.y); }
          break;
        }
        case 'horizontal': {
          const pts = getLinePoints(c.lineId);
          if (pts) r.push(pts[1].y - pts[0].y);
          break;
        }
        case 'vertical': {
          const pts = getLinePoints(c.lineId);
          if (pts) r.push(pts[1].x - pts[0].x);
          break;
        }
        case 'distance': {
          const a = pointMap.get(c.pointA);
          const b = pointMap.get(c.pointB);
          if (a && b) {
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            r.push(d - c.valueMm);
          }
          break;
        }
        case 'parallel': {
          const l1 = getLinePoints(c.lineA);
          const l2 = getLinePoints(c.lineB);
          if (l1 && l2) {
            const ux = l1[1].x - l1[0].x;
            const uy = l1[1].y - l1[0].y;
            const vx = l2[1].x - l2[0].x;
            const vy = l2[1].y - l2[0].y;
            const scale = Math.max(1e-6, Math.hypot(ux, uy) * Math.hypot(vx, vy));
            r.push((ux * vy - uy * vx) / scale * 10);
          }
          break;
        }
        case 'perpendicular': {
          const l1 = getLinePoints(c.lineA);
          const l2 = getLinePoints(c.lineB);
          if (l1 && l2) {
            const ux = l1[1].x - l1[0].x;
            const uy = l1[1].y - l1[0].y;
            const vx = l2[1].x - l2[0].x;
            const vy = l2[1].y - l2[0].y;
            const scale = Math.max(1e-6, Math.hypot(ux, uy) * Math.hypot(vx, vy));
            r.push((ux * vx + uy * vy) / scale * 10);
          }
          break;
        }
        case 'angle': {
          const l1 = getLinePoints(c.lineA);
          const l2 = getLinePoints(c.lineB);
          if (l1 && l2) {
            const ux = l1[1].x - l1[0].x;
            const uy = l1[1].y - l1[0].y;
            const vx = l2[1].x - l2[0].x;
            const vy = l2[1].y - l2[0].y;
            const lu = Math.max(1e-6, Math.hypot(ux, uy));
            const lv = Math.max(1e-6, Math.hypot(vx, vy));
            const targetRad = (c.valueDeg * Math.PI) / 180;
            const cosVal = (ux * vx + uy * vy) / (lu * lv);
            const sinVal = (ux * vy - uy * vx) / (lu * lv);
            const diff = Math.atan2(sinVal, cosVal) - targetRad;
            r.push(Math.atan2(Math.sin(diff), Math.cos(diff)) * 10);
          }
          break;
        }
        case 'equal': {
          const eA = entityMap.get(c.entityA);
          const eB = entityMap.get(c.entityB);
          if (eA?.type === 'line' && eB?.type === 'line') {
            const l1 = getLinePoints(eA.id);
            const l2 = getLinePoints(eB.id);
            if (l1 && l2) {
              r.push(Math.hypot(l1[1].x - l1[0].x, l1[1].y - l1[0].y) - Math.hypot(l2[1].x - l2[0].x, l2[1].y - l2[0].y));
            }
          } else if (eA?.type === 'circle' && eB?.type === 'circle') {
            r.push(eA.radius - eB.radius);
          }
          break;
        }
        case 'concentric': {
          const cA = getCenter(c.entityA);
          const cB = getCenter(c.entityB);
          if (cA && cB) r.push(cA.x - cB.x, cA.y - cB.y);
          break;
        }
        case 'radius': {
          const ent = entityMap.get(c.circleId);
          if (ent?.type === 'circle') r.push(ent.radius - c.valueMm);
          break;
        }
        case 'pointOnCircle': {
          const ent = entityMap.get(c.circleId);
          const p = pointMap.get(c.pointId);
          const center = getCenter(c.circleId);
          if (ent?.type === 'circle' && p && center) r.push(Math.hypot(p.x - center.x, p.y - center.y) - ent.radius);
          break;
        }
        case 'midpoint': {
          const p = pointMap.get(c.pointId);
          const l = getLinePoints(c.lineId);
          if (p && l) {
            r.push(p.x - (l[0].x + l[1].x) / 2, p.y - (l[0].y + l[1].y) / 2);
          }
          break;
        }
        case 'symmetric': {
          const a = pointMap.get(c.pointA);
          const b = pointMap.get(c.pointB);
          const axis = getLinePoints(c.axisLineId);
          if (a && b && axis) {
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            const dx = axis[1].x - axis[0].x;
            const dy = axis[1].y - axis[0].y;
            const len = Math.max(1e-6, Math.hypot(dx, dy));
            // Trung điểm của AB nằm trên trục đối xứng.
            r.push(((mx - axis[0].x) * dy - (my - axis[0].y) * dx) / len);
            // Đoạn AB vuông góc trục đối xứng.
            r.push(((b.x - a.x) * dx + (b.y - a.y) * dy) / len);
          }
          break;
        }
        case 'tangent': {
          const eA = entityMap.get(c.entityA);
          const eB = entityMap.get(c.entityB);
          if (eA?.type === 'line' && eB?.type === 'circle') {
            const l = getLinePoints(eA.id);
            const center = pointMap.get(eB.centerId);
            if (l && center) {
              const dx = l[1].x - l[0].x;
              const dy = l[1].y - l[0].y;
              const len = Math.max(1e-6, Math.hypot(dx, dy));
              const dist = Math.abs((center.x - l[0].x) * dy - (center.y - l[0].y) * dx) / len;
              r.push(dist - eB.radius);
            }
          } else if (eA?.type === 'circle' && eB?.type === 'line') {
            const l = getLinePoints(eB.id);
            const center = pointMap.get(eA.centerId);
            if (l && center) {
              const dx = l[1].x - l[0].x;
              const dy = l[1].y - l[0].y;
              const len = Math.max(1e-6, Math.hypot(dx, dy));
              const dist = Math.abs((center.x - l[0].x) * dy - (center.y - l[0].y) * dx) / len;
              r.push(dist - eA.radius);
            }
          } else if (eA?.type === 'circle' && eB?.type === 'circle') {
            const cA = pointMap.get(eA.centerId);
            const cB = pointMap.get(eB.centerId);
            if (cA && cB) {
              const d = Math.hypot(cB.x - cA.x, cB.y - cA.y);
              r.push(d - (eA.radius + eB.radius));
            }
          }
          break;
        }
      }
    }
    return r;
  }

  let residuals = evaluateResiduals();
  const numEq = residuals.length;
  const numVars = vars.length;
  if (numEq === 0 || numVars === 0) {
    const maxErr = residuals.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const dof = numVars - numEq;
    return {
      sketch,
      converged: maxErr <= tolerance,
      iterations: 0,
      maxError: maxErr,
      degreesOfFreedom: dof,
      status: dof > 0 ? 'under-constrained' : dof === 0 ? 'fully-constrained' : 'over-constrained',
    };
  }

  let lambda = 1e-3;
  let iterations = 0;
  let cost = residuals.reduce((sum, v) => sum + v * v, 0);
  let maxError = residuals.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const h = 1e-6;

  while (iterations < maxIterations && maxError > tolerance) {
    iterations++;
    // Tính ma trận Jacobian bằng sai phân trung tâm.
    const J: number[][] = Array.from({ length: numEq }, () => new Array<number>(numVars).fill(0));
    for (let j = 0; j < numVars; j++) {
      const orig = getVar(vars[j]);
      setVar(vars[j], orig + h);
      const rPlus = evaluateResiduals();
      setVar(vars[j], orig - h);
      const rMinus = evaluateResiduals();
      setVar(vars[j], orig);
      for (let i = 0; i < numEq; i++) {
        J[i][j] = (rPlus[i] - rMinus[i]) / (2 * h);
      }
    }

    // Tạo hệ chuẩn (J^T * J + lambda * I) * delta = -J^T * r.
    const H: number[][] = Array.from({ length: numVars }, () => new Array<number>(numVars).fill(0));
    const g = new Array<number>(numVars).fill(0);
    for (let i = 0; i < numVars; i++) {
      for (let j = i; j < numVars; j++) {
        let sum = 0;
        for (let k = 0; k < numEq; k++) sum += J[k][i] * J[k][j];
        H[i][j] = sum;
        H[j][i] = sum;
      }
      H[i][i] += lambda;
      let gSum = 0;
      for (let k = 0; k < numEq; k++) gSum += J[k][i] * residuals[k];
      g[i] = -gSum;
    }

    const delta = solveLinearSystem(H, g);
    if (!delta) {
      lambda *= 10;
      if (lambda > 1e8) break;
      continue;
    }

    const prevVals = vars.map(getVar);
    for (let j = 0; j < numVars; j++) setVar(vars[j], prevVals[j] + delta[j]);

    const nextResiduals = evaluateResiduals();
    const nextCost = nextResiduals.reduce((sum, v) => sum + v * v, 0);

    if (nextCost < cost) {
      residuals = nextResiduals;
      cost = nextCost;
      maxError = residuals.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      lambda = Math.max(1e-7, lambda * 0.3);
    } else {
      for (let j = 0; j < numVars; j++) setVar(vars[j], prevVals[j]);
      lambda *= 5;
      if (lambda > 1e8) break;
    }
  }

  const dof = numVars - numEq;
  const status: ConstraintSolveResult['status'] =
    maxError > tolerance && dof < 0
      ? 'over-constrained'
      : dof > 0
        ? 'under-constrained'
        : dof === 0
          ? 'fully-constrained'
          : 'over-constrained';

  return {
    sketch,
    converged: maxError <= tolerance,
    iterations,
    maxError,
    degreesOfFreedom: dof,
    status,
  };
}

// --- Hình học phẳng & Nhận diện vùng kín (Closed Profile Detection) ---

export function polygonSignedArea(points: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function polygonCentroid(points: Vec2[]): Vec2 {
  const area = polygonSignedArea(points);
  if (Math.abs(area) < 1e-9) {
    const avgX = points.reduce((s, p) => s + p.x, 0) / Math.max(1, points.length);
    const avgY = points.reduce((s, p) => s + p.y, 0) / Math.max(1, points.length);
    return { x: avgX, y: avgY };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const cross = a.x * b.y - b.x * a.y;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  return { x: cx / (6 * area), y: cy / (6 * area) };
}

export function pointInPolygon(point: Vec2, polygon: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect = yi > point.y !== yj > point.y && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function segmentIntersection2D(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): { point: Vec2; t: number; u: number } | null {
  const rX = a2.x - a1.x;
  const rY = a2.y - a1.y;
  const sX = b2.x - b1.x;
  const sY = b2.y - b1.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-10) return null;
  const qpx = b1.x - a1.x;
  const qpy = b1.y - a1.y;
  const t = (qpx * sY - qpy * sX) / denom;
  const u = (qpx * rY - qpy * rX) / denom;
  if (t >= -1e-7 && t <= 1 + 1e-7 && u >= -1e-7 && u <= 1 + 1e-7) {
    return {
      point: { x: a1.x + t * rX, y: a1.y + t * rY },
      t: Math.max(0, Math.min(1, t)),
      u: Math.max(0, Math.min(1, u)),
    };
  }
  return null;
}

// Tự động tìm mọi vùng kín tối giản và lỗ rỗng bên trong phác thảo 2D.
export function detectClosedProfiles(sketch: SketchDocument, circleSegments = 48): ClosedProfile2D[] {
  const pointMap = new Map<string, SketchPoint>();
  sketch.points.forEach(p => pointMap.set(p.id, p));

  interface RawLoop {
    points: Vec2[];
    area: number;
    sourceEntityIds: string[];
  }
  const candidateLoops: RawLoop[] = [];

  // 1. Đường tròn độc lập (không phải đường gióng) tạo ngay 1 vòng kín.
  for (const entity of sketch.entities) {
    if (entity.construction) continue;
    if (entity.type === 'circle') {
      const center = pointMap.get(entity.centerId);
      if (!center || entity.radius <= 1e-6) continue;
      const pts: Vec2[] = [];
      for (let i = 0; i < circleSegments; i++) {
        const a = (2 * Math.PI * i) / circleSegments;
        pts.push({ x: center.x + entity.radius * Math.cos(a), y: center.y + entity.radius * Math.sin(a) });
      }
      candidateLoops.push({
        points: pts,
        area: Math.PI * entity.radius * entity.radius,
        sourceEntityIds: [entity.id],
      });
    }
  }

  // 2. Gom toàn bộ đoạn thẳng (và xấp xỉ cung tròn thành đa tuyến ngắn) rồi tách tại các giao điểm.
  interface RawSeg { a: Vec2; b: Vec2; entityId: string }
  const rawSegs: RawSeg[] = [];
  for (const entity of sketch.entities) {
    if (entity.construction) continue;
    if (entity.type === 'line') {
      const a = pointMap.get(entity.startId);
      const b = pointMap.get(entity.endId);
      if (a && b && Math.hypot(b.x - a.x, b.y - a.y) > 1e-5) {
        rawSegs.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, entityId: entity.id });
      }
    } else if (entity.type === 'arc') {
      const c = pointMap.get(entity.centerId);
      const s = pointMap.get(entity.startId);
      const e = pointMap.get(entity.endId);
      if (c && s && e) {
        const r = Math.hypot(s.x - c.x, s.y - c.y);
        if (r > 1e-5) {
          const a0 = Math.atan2(s.y - c.y, s.x - c.x);
          const a1 = Math.atan2(e.y - c.y, e.x - c.x);
          let sweep = entity.ccw ? a1 - a0 : a0 - a1;
          while (sweep <= 0) sweep += 2 * Math.PI;
          const steps = Math.max(8, Math.ceil((sweep / (2 * Math.PI)) * circleSegments));
          let prev: Vec2 = { x: s.x, y: s.y };
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const ang = entity.ccw ? a0 + sweep * t : a0 - sweep * t;
            const next: Vec2 = i === steps ? { x: e.x, y: e.y } : { x: c.x + r * Math.cos(ang), y: c.y + r * Math.sin(ang) };
            rawSegs.push({ a: prev, b: next, entityId: entity.id });
            prev = next;
          }
        }
      }
    }
  }

  // Tách các đoạn thẳng cắt nhau ở giữa để tạo đồ thị phẳng (planar graph).
  const splitParams: number[][] = rawSegs.map(() => [0, 1]);
  for (let i = 0; i < rawSegs.length; i++) {
    for (let j = i + 1; j < rawSegs.length; j++) {
      const hit = segmentIntersection2D(rawSegs[i].a, rawSegs[i].b, rawSegs[j].a, rawSegs[j].b);
      if (hit) {
        if (hit.t > 1e-5 && hit.t < 1 - 1e-5) splitParams[i].push(hit.t);
        if (hit.u > 1e-5 && hit.u < 1 - 1e-5) splitParams[j].push(hit.u);
      }
    }
  }

  // Hợp nhất đỉnh trùng nhau trong bán kính eps = 1e-4 mm.
  const eps = 1e-4;
  const vertices: Vec2[] = [];
  function getOrAddVertex(p: Vec2): number {
    for (let i = 0; i < vertices.length; i++) {
      if (Math.hypot(vertices[i].x - p.x, vertices[i].y - p.y) <= eps) return i;
    }
    vertices.push({ x: p.x, y: p.y });
    return vertices.length - 1;
  }

  interface HalfEdge {
    id: number;
    from: number;
    to: number;
    twin: number;
    angle: number;
    entityId: string;
  }

  const halfEdges: HalfEdge[] = [];
  const edgeKeys = new Set<string>();

  for (let i = 0; i < rawSegs.length; i++) {
    const ts = splitParams[i].sort((a, b) => a - b);
    const seg = rawSegs[i];
    for (let k = 0; k < ts.length - 1; k++) {
      if (ts[k + 1] - ts[k] < 1e-6) continue;
      const pA = { x: seg.a.x + (seg.b.x - seg.a.x) * ts[k], y: seg.a.y + (seg.b.y - seg.a.y) * ts[k] };
      const pB = { x: seg.a.x + (seg.b.x - seg.a.x) * ts[k + 1], y: seg.a.y + (seg.b.y - seg.a.y) * ts[k + 1] };
      const u = getOrAddVertex(pA);
      const v = getOrAddVertex(pB);
      if (u === v) continue;
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);

      const idAB = halfEdges.length;
      const idBA = idAB + 1;
      const dx = vertices[v].x - vertices[u].x;
      const dy = vertices[v].y - vertices[u].y;
      halfEdges.push(
        { id: idAB, from: u, to: v, twin: idBA, angle: Math.atan2(dy, dx), entityId: seg.entityId },
        { id: idBA, from: v, to: u, twin: idAB, angle: Math.atan2(-dy, -dx), entityId: seg.entityId },
      );
    }
  }

  // Sắp xếp các nửa cạnh đi ra tại mỗi đỉnh theo góc tăng dần (ngược chiều kim đồng hồ).
  const outgoing: number[][] = Array.from({ length: vertices.length }, () => []);
  for (const he of halfEdges) outgoing[he.from].push(he.id);
  for (const list of outgoing) list.sort((a, b) => halfEdges[a].angle - halfEdges[b].angle);

  // Ánh xạ cạnh tiếp theo quanh mặt bên trái (CCW minimal face):
  // Tại đỉnh đến `he.to`, tìm vị trí của `he.twin` rồi lùi 1 bước theo thứ tự CCW.
  const nextEdge = new Array<number>(halfEdges.length).fill(-1);
  for (const he of halfEdges) {
    const list = outgoing[he.to];
    const idx = list.indexOf(he.twin);
    if (idx !== -1) {
      nextEdge[he.id] = list[(idx - 1 + list.length) % list.length];
    }
  }

  const visited = new Uint8Array(halfEdges.length);
  for (let i = 0; i < halfEdges.length; i++) {
    if (visited[i]) continue;
    const cycle: number[] = [];
    let cur = i;
    let guard = 0;
    while (cur !== -1 && !visited[cur] && guard < halfEdges.length + 2) {
      visited[cur] = 1;
      cycle.push(cur);
      cur = nextEdge[cur];
      guard++;
    }
    if (cur !== i || cycle.length < 3) continue;

    // Loại các cạnh treo (dangling edge: đi vào rồi đi ngược ra chính twin của nó).
    const cleanCycle = cycle.filter(id => !cycle.includes(halfEdges[id].twin));
    if (cleanCycle.length < 3) continue;

    const pts = cleanCycle.map(id => vertices[halfEdges[id].from]);
    const signedArea = polygonSignedArea(pts);
    // Chỉ nhận chu trình ngược chiều kim đồng hồ (diện tích dương = miền kín hữu hạn).
    if (signedArea > 1e-4) {
      const entityIds = Array.from(new Set(cleanCycle.map(id => halfEdges[id].entityId)));
      candidateLoops.push({ points: pts, area: signedArea, sourceEntityIds: entityIds });
    }
  }

  // Phân cấp lỗ rỗng bên trong miền bao (outer loop chứa trực tiếp hole loop).
  candidateLoops.sort((a, b) => b.area - a.area);
  const parentIndex = new Array<number>(candidateLoops.length).fill(-1);
  for (let i = 0; i < candidateLoops.length; i++) {
    const sample = candidateLoops[i].points[0];
    // Tìm vòng bao nhỏ nhất chứa điểm mẫu của vòng i.
    for (let j = i - 1; j >= 0; j--) {
      if (pointInPolygon(sample, candidateLoops[j].points)) {
        parentIndex[i] = j;
        break;
      }
    }
  }

  const profiles: ClosedProfile2D[] = [];
  for (let i = 0; i < candidateLoops.length; i++) {
    const holes: Vec2[][] = [];
    let holesArea = 0;
    const sourceIds = new Set(candidateLoops[i].sourceEntityIds);
    for (let k = 0; k < candidateLoops.length; k++) {
      if (parentIndex[k] === i) {
        holes.push(candidateLoops[k].points);
        holesArea += candidateLoops[k].area;
        candidateLoops[k].sourceEntityIds.forEach(id => sourceIds.add(id));
      }
    }
    profiles.push({
      id: `profile-${i + 1}`,
      outer: candidateLoops[i].points,
      holes,
      areaMm2: Math.max(0, candidateLoops[i].area - holesArea),
      centroid: polygonCentroid(candidateLoops[i].points),
      sourceEntityIds: Array.from(sourceIds),
    });
  }

  return profiles;
}

// --- Bắt điểm thông minh (Smart Snapping) ---

export function snapSketchPoint(
  cursor: Vec2,
  sketch: SketchDocument,
  options: { snapRadiusMm: number; gridStepMm: number; snapToGrid?: boolean },
): SnapResult {
  const { snapRadiusMm, gridStepMm, snapToGrid = true } = options;
  const pointMap = new Map<string, SketchPoint>();
  sketch.points.forEach(p => pointMap.set(p.id, p));

  // 1. Ưu tiên cao nhất: đỉnh hiện có (endpoint) và tâm (center).
  const centerIds = new Set<string>();
  for (const e of sketch.entities) {
    if (e.type === 'circle' || e.type === 'arc' || e.type === 'ellipse') centerIds.add(e.centerId);
  }
  let bestDist = snapRadiusMm;
  let best: SnapResult | null = null;

  for (const p of sketch.points) {
    const d = Math.hypot(cursor.x - p.x, cursor.y - p.y);
    if (d <= bestDist) {
      bestDist = d;
      best = { point: { x: p.x, y: p.y }, kind: centerIds.has(p.id) ? 'center' : 'endpoint', sourceId: p.id };
    }
  }
  if (best) return best;

  // 2. Trung điểm đoạn thẳng (midpoint).
  for (const e of sketch.entities) {
    if (e.type !== 'line') continue;
    const a = pointMap.get(e.startId);
    const b = pointMap.get(e.endId);
    if (!a || !b) continue;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const d = Math.hypot(cursor.x - mid.x, cursor.y - mid.y);
    if (d <= bestDist) {
      bestDist = d;
      best = { point: mid, kind: 'midpoint', sourceId: e.id };
    }
  }
  if (best) return best;

  // 3. Giao điểm giữa hai đoạn thẳng (intersection).
  const lines = sketch.entities.filter((e): e is Extract<SketchEntity, { type: 'line' }> => e.type === 'line');
  for (let i = 0; i < lines.length; i++) {
    const a1 = pointMap.get(lines[i].startId);
    const a2 = pointMap.get(lines[i].endId);
    if (!a1 || !a2) continue;
    for (let j = i + 1; j < lines.length; j++) {
      const b1 = pointMap.get(lines[j].startId);
      const b2 = pointMap.get(lines[j].endId);
      if (!b1 || !b2) continue;
      const hit = segmentIntersection2D(a1, a2, b1, b2);
      if (!hit) continue;
      const d = Math.hypot(cursor.x - hit.point.x, cursor.y - hit.point.y);
      if (d <= bestDist) {
        bestDist = d;
        best = { point: hit.point, kind: 'intersection', sourceId: `${lines[i].id}:${lines[j].id}` };
      }
    }
  }
  if (best) return best;

  // 4. Bắt điểm lưới thích ứng (grid).
  if (snapToGrid && gridStepMm > 0) {
    const gx = Math.round(cursor.x / gridStepMm) * gridStepMm;
    const gy = Math.round(cursor.y / gridStepMm) * gridStepMm;
    if (Math.hypot(cursor.x - gx, cursor.y - gy) <= snapRadiusMm) {
      return { point: { x: gx, y: gy }, kind: 'grid' };
    }
  }

  return { point: cursor, kind: 'free' };
}

// --- Công cụ biên tập phác thảo 2D: Trim, Offset, Mirror ---

// Cắt bỏ phần đoạn thẳng tại vị trí chạm (clickPoint), tự động tìm 2 điểm giao gần nhất làm ranh giới cắt.
export function trimSketchLine(sketch: SketchDocument, lineId: string, clickPoint: Vec2): SketchDocument {
  const next = cloneSketch(sketch);
  const idx = next.entities.findIndex(e => e.id === lineId && e.type === 'line');
  if (idx === -1) return next;
  const target = next.entities[idx] as Extract<SketchEntity, { type: 'line' }>;
  const pointMap = new Map<string, SketchPoint>();
  next.points.forEach(p => pointMap.set(p.id, p));
  const a = pointMap.get(target.startId);
  const b = pointMap.get(target.endId);
  if (!a || !b) return next;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) return next;
  const clickT = Math.max(0, Math.min(1, ((clickPoint.x - a.x) * dx + (clickPoint.y - a.y) * dy) / lenSq));

  const cuts = [0, 1];
  for (const other of next.entities) {
    if (other.id === lineId || other.type !== 'line') continue;
    const oA = pointMap.get(other.startId);
    const oB = pointMap.get(other.endId);
    if (!oA || !oB) continue;
    const hit = segmentIntersection2D(a, b, oA, oB);
    if (hit && hit.t > 1e-5 && hit.t < 1 - 1e-5) cuts.push(hit.t);
  }
  cuts.sort((x, y) => x - y);

  // Tìm khoảng [tLeft, tRight] chứa clickT để cắt bỏ.
  let tLeft = 0;
  let tRight = 1;
  for (let i = 0; i < cuts.length - 1; i++) {
    if (clickT >= cuts[i] - 1e-6 && clickT <= cuts[i + 1] + 1e-6) {
      tLeft = cuts[i];
      tRight = cuts[i + 1];
      break;
    }
  }

  // Xóa đoạn cũ và thêm tối đa 2 đoạn còn lại hai bên khoảng bị cắt.
  next.entities.splice(idx, 1);
  if (tLeft > 1e-5) {
    const pLeftId = `${lineId}-trimL`;
    next.points.push({ id: pLeftId, x: a.x + dx * tLeft, y: a.y + dy * tLeft });
    next.entities.push({ id: `${lineId}-part1`, type: 'line', startId: target.startId, endId: pLeftId, construction: target.construction });
  }
  if (tRight < 1 - 1e-5) {
    const pRightId = `${lineId}-trimR`;
    next.points.push({ id: pRightId, x: a.x + dx * tRight, y: a.y + dy * tRight });
    next.entities.push({ id: `${lineId}-part2`, type: 'line', startId: pRightId, endId: target.endId, construction: target.construction });
  }
  return next;
}

// Tạo đường biên song song (Offset 2D) cho đa giác kín (khoảng cách dương = mở rộng ra ngoài khi đa giác CCW).
export function offsetClosedPolygon2D(polygon: Vec2[], distanceMm: number): Vec2[] {
  const n = polygon.length;
  if (n < 3) return [];
  const isCcw = polygonSignedArea(polygon) > 0;
  const sign = isCcw ? 1 : -1;
  const d = distanceMm * sign;

  // Mỗi cạnh dịch chuyển theo pháp tuyến hướng ra ngoài (dy, -dx) / len.
  const shiftedLines: Array<{ p: Vec2; dir: Vec2 }> = [];
  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.max(1e-9, Math.hypot(dx, dy));
    const nx = dy / len;
    const ny = -dx / len;
    shiftedLines.push({
      p: { x: a.x + nx * d, y: a.y + ny * d },
      dir: { x: dx / len, y: dy / len },
    });
  }

  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = shiftedLines[(i - 1 + n) % n];
    const curr = shiftedLines[i];
    const denom = prev.dir.x * curr.dir.y - prev.dir.y * curr.dir.x;
    if (Math.abs(denom) < 1e-8) {
      out.push(curr.p);
    } else {
      const rx = curr.p.x - prev.p.x;
      const ry = curr.p.y - prev.p.y;
      const t = (rx * curr.dir.y - ry * curr.dir.x) / denom;
      out.push({ x: prev.p.x + prev.dir.x * t, y: prev.p.y + prev.dir.y * t });
    }
  }
  return out;
}

// Lấy đối xứng 1 điểm 2D qua trục đi qua 2 điểm axisA và axisB.
export function mirrorPoint2D(point: Vec2, axisA: Vec2, axisB: Vec2): Vec2 {
  const dx = axisB.x - axisA.x;
  const dy = axisB.y - axisA.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return { ...point };
  const t = ((point.x - axisA.x) * dx + (point.y - axisA.y) * dy) / lenSq;
  const projX = axisA.x + t * dx;
  const projY = axisA.y + t * dy;
  return { x: 2 * projX - point.x, y: 2 * projY - point.y };
}
