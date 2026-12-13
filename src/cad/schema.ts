// Lược đồ dữ liệu CAD tham số phiên bản 2 mô phỏng đầy đủ cấu trúc dự án Shapr3D:
// Cây vật thể (Items), Cây lịch sử tham số (History Tree), Biến (Variables),
// Vật liệu trực quan hóa (Visualization), Mặt cắt (Section View) và Bản vẽ kỹ thuật 2D.

import type { Project as ProjectV1, Solid as SolidV1 } from '../model';
import { isLengthUnit, type AngleUnit, type LengthUnit } from './units.ts';
import type { SketchDocument } from './sketch.ts';

export type Vec3 = [number, number, number];

// Tham chiếu tô-pô ổn định dùng cho thao tác B-rep trên mặt/cạnh/đỉnh.
export type TopoEntityKind = 'body' | 'face' | 'edge' | 'vertex' | 'profile';

export interface TopoRef {
  bodyId: string;
  kind: TopoEntityKind;
  entityId: string;
}

// Mặt phẳng làm việc/phác thảo chuẩn hoặc mặt phẳng dựng tùy biến.
export interface PlaneFrame {
  origin: Vec3;
  normal: Vec3;
  xAxis: Vec3;
}

export const STANDARD_PLANES: Record<'XY' | 'XZ' | 'YZ', PlaneFrame> = {
  XY: { origin: [0, 0, 0], normal: [0, 0, 1], xAxis: [1, 0, 0] },
  XZ: { origin: [0, 0, 0], normal: [0, 1, 0], xAxis: [1, 0, 0] },
  YZ: { origin: [0, 0, 0], normal: [1, 0, 0], xAxis: [0, 1, 0] },
};

// Danh mục vật liệu PBR mặc định tiếng Việt cho chế độ Trực quan hóa.
export interface MaterialPreset {
  id: string;
  name: string;
  category: 'kim-loai' | 'nhua' | 'go' | 'kinh' | 'son';
  color: string;
  metalness: number;
  roughness: number;
  opacity: number;
}

export const DEFAULT_MATERIALS: readonly MaterialPreset[] = [
  { id: 'mat-default', name: 'Xám kỹ thuật mặc định', category: 'son', color: '#8aa9d1', metalness: 0.15, roughness: 0.45, opacity: 1 },
  { id: 'mat-aluminum', name: 'Nhôm phay CNC', category: 'kim-loai', color: '#cfd6de', metalness: 0.88, roughness: 0.28, opacity: 1 },
  { id: 'mat-steel', name: 'Thép không gỉ 304', category: 'kim-loai', color: '#aeb7c2', metalness: 0.92, roughness: 0.22, opacity: 1 },
  { id: 'mat-brass', name: 'Đồng thau đánh bóng', category: 'kim-loai', color: '#d4af57', metalness: 0.9, roughness: 0.2, opacity: 1 },
  { id: 'mat-abs-white', name: 'Nhựa ABS trắng mờ', category: 'nhua', color: '#eef2f6', metalness: 0.02, roughness: 0.48, opacity: 1 },
  { id: 'mat-abs-dark', name: 'Nhựa ABS đen nhám', category: 'nhua', color: '#262d36', metalness: 0.04, roughness: 0.55, opacity: 1 },
  { id: 'mat-oak', name: 'Gỗ sồi tự nhiên', category: 'go', color: '#b88c5a', metalness: 0.0, roughness: 0.72, opacity: 1 },
  { id: 'mat-glass', name: 'Kính trong suốt', category: 'kinh', color: '#d8f1ff', metalness: 0.05, roughness: 0.06, opacity: 0.35 },
];

// Biến tham số dùng chung trong toàn dự án (Variables).
export interface CadVariable {
  id: string;
  name: string;
  expression: string;
  valueMm: number;
}

// Nút trong cây Quản lý vật thể (Items Manager).
export type ItemKind = 'folder' | 'body' | 'sketch' | 'plane' | 'axis' | 'image';

export interface CadItemNode {
  id: string;
  parentId: string | null;
  kind: ItemKind;
  name: string;
  visible: boolean;
  locked: boolean;
  isolated: boolean;
  materialId?: string;
  // Liên kết ngược tới bước lịch sử sinh ra đối tượng này.
  sourceFeatureId?: string;
}

export type BooleanMode = 'new' | 'union' | 'subtract' | 'intersect';

// Toàn bộ nhóm tính năng trong Cây lịch sử tham số (History Tree) chuẩn Shapr3D.
export type CadFeature =
  | {
      id: string;
      type: 'primitive';
      name: string;
      suppressed: boolean;
      kind: 'box' | 'cylinder' | 'sphere' | 'cone' | 'torus';
      width: number;
      height: number;
      depth: number;
      position: Vec3;
      rotationDeg: Vec3;
      outputBodyId: string;
    }
  | {
      id: string;
      type: 'sketch';
      name: string;
      suppressed: boolean;
      plane: PlaneFrame;
      hostFace?: TopoRef;
      sketch: SketchDocument;
    }
  | {
      id: string;
      type: 'extrude';
      name: string;
      suppressed: boolean;
      sketchFeatureId: string;
      profileIds: string[];
      distanceMm: number;
      secondDistanceMm?: number;
      symmetric: boolean;
      draftAngleDeg: number;
      mode: BooleanMode;
      targetBodyIds: string[];
    }
  | {
      id: string;
      type: 'revolve';
      name: string;
      suppressed: boolean;
      sketchFeatureId: string;
      profileIds: string[];
      axisOrigin: Vec3;
      axisDirection: Vec3;
      angleDeg: number;
      mode: BooleanMode;
      targetBodyIds: string[];
    }
  | {
      id: string;
      type: 'sweep';
      name: string;
      suppressed: boolean;
      profileSketchId: string;
      profileId: string;
      pathSketchId: string;
      pathEntityIds: string[];
      mode: BooleanMode;
      targetBodyIds: string[];
    }
  | {
      id: string;
      type: 'loft';
      name: string;
      suppressed: boolean;
      sections: Array<{ sketchFeatureId: string; profileId: string }>;
      guideEntityIds: string[];
      mode: BooleanMode;
      targetBodyIds: string[];
    }
  | {
      id: string;
      type: 'fillet';
      name: string;
      suppressed: boolean;
      edges: TopoRef[];
      radiusMm: number;
    }
  | {
      id: string;
      type: 'chamfer';
      name: string;
      suppressed: boolean;
      edges: TopoRef[];
      distanceMm: number;
      secondDistanceMm?: number;
    }
  | {
      id: string;
      type: 'shell';
      name: string;
      suppressed: boolean;
      bodyId: string;
      openFaces: TopoRef[];
      thicknessMm: number;
      outward: boolean;
    }
  | {
      id: string;
      type: 'boolean';
      name: string;
      suppressed: boolean;
      operation: 'union' | 'subtract' | 'intersect';
      targetBodyId: string;
      toolBodyIds: string[];
      keepOriginals: boolean;
    }
  | {
      id: string;
      type: 'offsetFace';
      name: string;
      suppressed: boolean;
      faces: TopoRef[];
      distanceMm: number;
    }
  | {
      id: string;
      type: 'draft';
      name: string;
      suppressed: boolean;
      faces: TopoRef[];
      pullDirection: Vec3;
      neutralOrigin: Vec3;
      angleDeg: number;
    }
  | {
      id: string;
      type: 'transform';
      name: string;
      suppressed: boolean;
      bodyIds: string[];
      translationMm: Vec3;
      rotationDeg: Vec3;
      pivotMm: Vec3;
      scaleFactor: number;
      copy: boolean;
    }
  | {
      id: string;
      type: 'mirror';
      name: string;
      suppressed: boolean;
      bodyIds: string[];
      plane: PlaneFrame;
      mergeResult: boolean;
    }
  | {
      id: string;
      type: 'patternLinear';
      name: string;
      suppressed: boolean;
      bodyIds: string[];
      direction: Vec3;
      count: number;
      spacingMm: number;
      secondDirection?: Vec3;
      secondCount?: number;
      secondSpacingMm?: number;
    }
  | {
      id: string;
      type: 'patternCircular';
      name: string;
      suppressed: boolean;
      bodyIds: string[];
      axisOrigin: Vec3;
      axisDirection: Vec3;
      count: number;
      totalAngleDeg: number;
    }
  | {
      id: string;
      type: 'splitBody';
      name: string;
      suppressed: boolean;
      bodyId: string;
      plane: PlaneFrame;
      keepBoth: boolean;
    }
  | {
      id: string;
      type: 'constructionPlane';
      name: string;
      suppressed: boolean;
      method: 'offset' | 'midplane' | 'threePoints' | 'angleAtEdge' | 'perpendicularToCurve';
      frame: PlaneFrame;
      outputItemId: string;
    }
  | {
      id: string;
      type: 'constructionAxis';
      name: string;
      suppressed: boolean;
      origin: Vec3;
      direction: Vec3;
      outputItemId: string;
    };

export interface SectionViewSettings {
  enabled: boolean;
  plane: PlaneFrame;
  inverted: boolean;
}

export type PaperSize = 'A4' | 'A3' | 'A2' | 'A1';

export interface DrawingViewPlacement {
  id: string;
  orientation: 'front' | 'top' | 'right' | 'left' | 'back' | 'bottom' | 'iso';
  xMm: number;
  yMm: number;
  showHiddenLines: boolean;
}

export interface DrawingSheet {
  id: string;
  name: string;
  paperSize: PaperSize;
  orientation: 'landscape' | 'portrait';
  scale: string;
  projectionStandard: 'first-angle' | 'third-angle';
  bodyIds: string[];
  views: DrawingViewPlacement[];
  titleBlock: {
    projectName: string;
    author: string;
    material: string;
    revision: string;
  };
}

export interface CadProjectV2 {
  version: 2;
  name: string;
  lengthUnit: LengthUnit;
  angleUnit: AngleUnit;
  projection: 'perspective' | 'orthographic';
  items: CadItemNode[];
  features: CadFeature[];
  variables: CadVariable[];
  sectionView: SectionViewSettings;
  drawings: DrawingSheet[];
}

export function createEmptyCadProject(name = 'Thiết kế mới'): CadProjectV2 {
  return {
    version: 2,
    name,
    lengthUnit: 'mm',
    angleUnit: 'deg',
    projection: 'perspective',
    items: [],
    features: [],
    variables: [],
    sectionView: {
      enabled: false,
      plane: STANDARD_PLANES.XY,
      inverted: false,
    },
    drawings: [],
  };
}

// Chuyển đổi không mất dữ liệu từ định dạng dự án v1 (khối hộp/trụ) sang v2 tham số.
export function migrateV1ToV2(v1: ProjectV1): CadProjectV2 {
  const project = createEmptyCadProject(v1.name);
  for (const solid of v1.solids) {
    const featureId = `feat-${solid.id}`;
    project.features.push({
      id: featureId,
      type: 'primitive',
      name: solid.name,
      suppressed: false,
      kind: solid.kind,
      width: solid.width,
      height: solid.height,
      depth: solid.kind === 'cylinder' ? solid.width : solid.depth,
      // Chuẩn hóa từ Y hướng lên (v1) sang Z hướng lên chuẩn CAD (v2).
      position: [solid.x, -solid.z, solid.y],
      rotationDeg: [0, 0, 0],
      outputBodyId: solid.id,
    });
    project.items.push({
      id: solid.id,
      parentId: null,
      kind: 'body',
      name: solid.name,
      visible: true,
      locked: false,
      isolated: false,
      materialId: 'mat-default',
      sourceFeatureId: featureId,
    });
  }
  return project;
}

// Chuyển đổi ngược các khối cơ bản của v2 về dạng Solid v1 để tương thích ngược bộ hiển thị hiện tại.
export function extractPrimitivesAsV1Solids(v2: CadProjectV2): SolidV1[] {
  const hiddenIds = new Set(v2.items.filter(item => !item.visible).map(item => item.id));
  const result: SolidV1[] = [];
  for (const feat of v2.features) {
    if (feat.suppressed || feat.type !== 'primitive') continue;
    if (feat.kind !== 'box' && feat.kind !== 'cylinder') continue;
    if (hiddenIds.has(feat.outputBodyId)) continue;
    result.push({
      id: feat.outputBodyId,
      name: feat.name,
      kind: feat.kind,
      width: feat.width,
      height: feat.height,
      depth: feat.kind === 'cylinder' ? feat.width : feat.depth,
      x: feat.position[0],
      y: feat.position[2],
      z: -feat.position[1],
    });
  }
  return result;
}

function isVec3(value: unknown, limit = 100000): value is Vec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit)
  );
}

function isValidPlaneFrame(value: unknown): value is PlaneFrame {
  if (!value || typeof value !== 'object') return false;
  const p = value as PlaneFrame;
  if (!isVec3(p.origin) || !isVec3(p.normal, 10) || !isVec3(p.xAxis, 10)) return false;
  const nLen = Math.hypot(p.normal[0], p.normal[1], p.normal[2]);
  const xLen = Math.hypot(p.xAxis[0], p.xAxis[1], p.xAxis[2]);
  return nLen > 1e-6 && xLen > 1e-6;
}

// Chuẩn hóa và kiểm tra an toàn dữ liệu dự án CAD v2 (chống trường thừa, ID trùng, số NaN/vô cực).
export function sanitizeCadProject(raw: unknown): CadProjectV2 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Partial<CadProjectV2>;
  if (candidate.version !== 2) return null;
  if (typeof candidate.name !== 'string' || !candidate.name.trim() || candidate.name.length > 80) return null;
  if (!isLengthUnit(candidate.lengthUnit)) return null;
  if (candidate.angleUnit !== 'deg' && candidate.angleUnit !== 'rad') return null;
  if (candidate.projection !== 'perspective' && candidate.projection !== 'orthographic') return null;
  if (!Array.isArray(candidate.items) || candidate.items.length > 2000) return null;
  if (!Array.isArray(candidate.features) || candidate.features.length > 2000) return null;
  if (!Array.isArray(candidate.variables) || candidate.variables.length > 500) return null;
  if (!Array.isArray(candidate.drawings) || candidate.drawings.length > 100) return null;

  const itemIds = new Set<string>();
  const cleanItems: CadItemNode[] = [];
  const validKinds = new Set<ItemKind>(['folder', 'body', 'sketch', 'plane', 'axis', 'image']);
  for (const item of candidate.items) {
    if (!item || typeof item !== 'object') return null;
    if (typeof item.id !== 'string' || !item.id.trim() || item.id.length > 128 || itemIds.has(item.id)) return null;
    if (typeof item.name !== 'string' || !item.name.trim() || item.name.length > 200) return null;
    if (!validKinds.has(item.kind)) return null;
    if (item.parentId !== null && (typeof item.parentId !== 'string' || item.parentId.length > 128)) return null;
    itemIds.add(item.id);
    cleanItems.push({
      id: item.id,
      parentId: item.parentId,
      kind: item.kind,
      name: item.name.trim(),
      visible: Boolean(item.visible),
      locked: Boolean(item.locked),
      isolated: Boolean(item.isolated),
      materialId: typeof item.materialId === 'string' && item.materialId.length <= 64 ? item.materialId : undefined,
      sourceFeatureId: typeof item.sourceFeatureId === 'string' && item.sourceFeatureId.length <= 128 ? item.sourceFeatureId : undefined,
    });
  }

  const varIds = new Set<string>();
  const cleanVars: CadVariable[] = [];
  for (const v of candidate.variables) {
    if (!v || typeof v !== 'object') return null;
    if (typeof v.id !== 'string' || !v.id.trim() || v.id.length > 128 || varIds.has(v.id)) return null;
    if (typeof v.name !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_]{0,40}$/.test(v.name)) return null;
    if (typeof v.expression !== 'string' || v.expression.length > 200) return null;
    if (typeof v.valueMm !== 'number' || !Number.isFinite(v.valueMm) || Math.abs(v.valueMm) > 100000) return null;
    varIds.add(v.id);
    cleanVars.push({ id: v.id, name: v.name, expression: v.expression, valueMm: v.valueMm });
  }

  const featureIds = new Set<string>();
  for (const feat of candidate.features) {
    if (!feat || typeof feat !== 'object') return null;
    if (typeof feat.id !== 'string' || !feat.id.trim() || feat.id.length > 128 || featureIds.has(feat.id)) return null;
    if (typeof feat.name !== 'string' || !feat.name.trim() || feat.name.length > 200) return null;
    if (typeof feat.type !== 'string') return null;
    featureIds.add(feat.id);
  }

  const sv = candidate.sectionView;
  const cleanSectionView: SectionViewSettings =
    sv && typeof sv === 'object' && isValidPlaneFrame(sv.plane)
      ? { enabled: Boolean(sv.enabled), plane: sv.plane, inverted: Boolean(sv.inverted) }
      : { enabled: false, plane: STANDARD_PLANES.XY, inverted: false };

  return {
    version: 2,
    name: candidate.name.trim(),
    lengthUnit: candidate.lengthUnit,
    angleUnit: candidate.angleUnit,
    projection: candidate.projection,
    items: cleanItems,
    features: candidate.features,
    variables: cleanVars,
    sectionView: cleanSectionView,
    drawings: candidate.drawings,
  };
}
