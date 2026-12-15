// Hợp đồng chuẩn (Interface) cho nhân CAD B-rep chính xác (OpenCASCADE WASM hoặc Android NDK/JSI).
// Tầng hiển thị Three.js chỉ đọc kết quả tessellation có ánh xạ Mặt/Cạnh/Đỉnh từ hợp đồng này,
// không tự giả định lưới tam giác là hình học B-rep chính xác.

import type { CadFeature, PlaneFrame, TopoRef, Vec3 } from './schema.ts';
import type { ClosedProfile2D } from './sketch.ts';

// Ánh xạ dải tam giác về đúng FaceID trong mô hình B-rep để chọn mặt/đo diện tích/gắn phác thảo.
export interface FaceTriangleRange {
  faceId: string;
  // Vị trí mặt trong getSubShapes(shape, 'face') (bắt đầu từ 0 theo occt-wasm).
  faceIndex?: number;
  startTriangle: number;
  triangleCount: number;
  surfaceType: 'plane' | 'cylinder' | 'cone' | 'sphere' | 'torus' | 'bspline' | 'other';
  areaMm2: number;
  // Nếu mặt phẳng, cung cấp hệ trục để mở Sketch 2D trực tiếp trên mặt như Shapr3D.
  planeFrame?: PlaneFrame;
  // Nếu mặt trụ/nón/cầu, cung cấp bán kính giải tích chính xác.
  radiusMm?: number;
  // Nếu mặt trụ hoặc nón: đường tâm (một điểm trên trục và hướng đơn vị) để dựng trục và mặt tiếp tuyến.
  axis?: { origin: [number, number, number]; direction: [number, number, number] };
}

// Ánh xạ đường cạnh B-rep đã rời rạc hóa để chọn cạnh cho Fillet/Chamfer/đo chiều dài.
export interface EdgePolyline {
  edgeId: string;
  // Vị trí cạnh trong getSubShapes(shape, 'edge') (bắt đầu từ 0 theo occt-wasm).
  edgeIndex?: number;
  curveType: 'line' | 'circle' | 'ellipse' | 'bspline' | 'other';
  lengthMm: number;
  radiusMm?: number;
  circle?: { center: [number, number, number]; axis: [number, number, number] };
  // Chuỗi điểm phẳng [x0, y0, z0, x1, y1, z1, ...].
  points: Float32Array;
}

export interface VertexPoint {
  vertexId: string;
  position: Vec3;
}

// Lưới hiển thị có ánh xạ tô-pô sinh ra từ một khối B-rep.
export interface TopologyMesh {
  bodyId: string;
  // Số phiên bản tô-pô tăng dần sau mỗi phép Boolean/Fillet để tránh nhầm handle cũ.
  revision?: number;
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  faces: FaceTriangleRange[];
  edges: EdgePolyline[];
  vertices: VertexPoint[];
  volumeMm3: number;
  surfaceAreaMm2: number;
  boundingBox: { min: Vec3; max: Vec3 };
}

export interface BrepKernelCapabilities {
  // Bắt buộc là false nếu chưa gắn nhân B-rep thực thụ (như occt-wasm).
  exactBrep: boolean;
  engineName: string;
  supportedFeatures: ReadonlyArray<CadFeature['type']>;
  // Chỉ liệt kê định dạng thực sự được adapter triển khai và kiểm thử (ví dụ occt-wasm@5.27.0 không có IGES).
  supportedExports: ReadonlyArray<'step' | 'iges' | 'stl' | '3mf' | 'obj' | 'dxf' | 'svg' | 'pdf' | 'brep'>;
  supportedImports: ReadonlyArray<'step' | 'iges' | 'stl' | '3mf' | 'obj' | 'dxf' | 'svg' | 'brep'>;
}

// Nét chiếu dạng giải tích để xuất DXF: góc tính bằng radian, ngược chiều kim đồng hồ.
export type DrawingCurve = { hidden: boolean } & (
  | { kind: 'line'; from: [number, number]; to: [number, number] }
  | { kind: 'circle'; center: [number, number]; radius: number; start: number; end: number }
  | { kind: 'ellipse'; center: [number, number]; major: [number, number]; ratio: number; start: number; end: number }
  | { kind: 'spline'; degree: number; knots: number[]; poles: [number, number][]; weights?: number[] }
  | { kind: 'path'; points: [number, number][] });
// Đường chiếu kỹ thuật 2D sinh bởi thuật toán ẩn đường khuất (HLRBRep_Algo của OpenCASCADE).
export interface ProjectedDrawing2D {
  visibleSegments: Array<{ from: [number, number]; to: [number, number] }>;
  hiddenSegments: Array<{ from: [number, number]; to: [number, number] }>;
  boundingBox: { minX: number; minY: number; maxX: number; maxY: number };
  curves?: DrawingCurve[];
  // Biên phần vật liệu bị cắt, chỉ có ở hình cắt.
  cutOutline?: Array<{ from: [number, number]; to: [number, number] }>;
}

export interface BrepKernel {
  readonly capabilities: BrepKernelCapabilities;

  // Khởi tạo nhân CAD (ví dụ nạp mô-đun WASM ngoại tuyến của OpenCASCADE).
  initialize(): Promise<void>;

  // Giải phóng bộ nhớ gốc (WASM heap / C++ native handles).
  disposeBody(bodyId: string): void;
  disposeAll(): void;

  // Các toán tử dựng hình B-rep cốt lõi tương ứng 100% tính năng Shapr3D.
  createPrimitive(params: Extract<CadFeature, { type: 'primitive' }>): Promise<TopologyMesh>;
  extrude(plane: PlaneFrame, profiles: ClosedProfile2D[], params: Extract<CadFeature, { type: 'extrude' }>): Promise<TopologyMesh[]>;
  revolve(plane: PlaneFrame, profiles: ClosedProfile2D[], params: Extract<CadFeature, { type: 'revolve' }>): Promise<TopologyMesh[]>;
  sweep(params: Extract<CadFeature, { type: 'sweep' }>): Promise<TopologyMesh[]>;
  loft(params: Extract<CadFeature, { type: 'loft' }>): Promise<TopologyMesh[]>;
  fillet(params: Extract<CadFeature, { type: 'fillet' }>): Promise<TopologyMesh>;
  chamfer(params: Extract<CadFeature, { type: 'chamfer' }>): Promise<TopologyMesh>;
  shell(params: Extract<CadFeature, { type: 'shell' }>): Promise<TopologyMesh>;
  booleanOp(params: Extract<CadFeature, { type: 'boolean' }>): Promise<TopologyMesh[]>;
  offsetFace(params: Extract<CadFeature, { type: 'offsetFace' }>): Promise<TopologyMesh>;
  draft(params: Extract<CadFeature, { type: 'draft' }>): Promise<TopologyMesh>;
  transform(params: Extract<CadFeature, { type: 'transform' }>): Promise<TopologyMesh[]>;
  mirror(params: Extract<CadFeature, { type: 'mirror' }>): Promise<TopologyMesh[]>;
  patternLinear(params: Extract<CadFeature, { type: 'patternLinear' }>): Promise<TopologyMesh[]>;
  patternCircular(params: Extract<CadFeature, { type: 'patternCircular' }>): Promise<TopologyMesh[]>;
  splitBody(params: Extract<CadFeature, { type: 'splitBody' }>): Promise<TopologyMesh[]>;

  // Đo đạc chính xác trên hình học giải tích B-rep giữa 2 tham chiếu tô-pô.
  measureExact(a: TopoRef, b?: TopoRef): Promise<{
    distanceMm?: number;
    angleDeg?: number;
    radiusMm?: number;
    lengthMm?: number;
    areaMm2?: number;
    volumeMm3?: number;
  }>;

  // Chiếu hình kỹ thuật 2D có đường thấy & đường khuất (HLR) cho bản vẽ kỹ thuật.
  projectView2D(bodyIds: string[], direction: Vec3, up: Vec3, cut?: number): Promise<ProjectedDrawing2D>;

  // Xuất/nhập định dạng CAD công nghiệp (bao gồm BREP nhị phân để lưu dự án không mất độ chính xác).
  exportFormat(bodyIds: string[], format: 'step' | 'iges' | 'stl' | '3mf' | 'obj' | 'dxf' | 'brep'): Promise<Uint8Array>;
  importFormat(bytes: Uint8Array, format: 'step' | 'iges' | 'stl' | '3mf' | 'obj' | 'dxf' | 'brep'): Promise<TopologyMesh[]>;
}
