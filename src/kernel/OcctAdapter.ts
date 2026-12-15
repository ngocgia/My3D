import {makeProfile,type Outline,type Point,type Profile} from '../profiles.ts';
import {STATIONS,blend,fitGuides,guideAt,matchSections,toProfile,type Rail} from '../loftRail.ts';
import {regionOutline,type Contour,type TextRegion} from '../textOutline.ts';
import { isSimilarity } from '../transformMath.ts';
import { OcctKernel, TransitionMode, SweepMode, type ShapeHandle, type OcctModuleFactory, type Vec3 as OcctVec3 } from 'occt-wasm';
import createOcctWasm from 'occt-wasm/dist/occt-wasm.js';
import type { BrepKernel, BrepKernelCapabilities, TopologyMesh, ProjectedDrawing2D, DrawingCurve } from '../cad/kernelInterface.ts';
import type { CadFeature, PlaneFrame, TopoRef, Vec3 } from '../cad/schema.ts';
import type { ClosedProfile2D, Vec2 } from '../cad/sketch.ts';

type Feature<T extends CadFeature['type']> = Extract<CadFeature, { type: T }>;
// Nét dùng để chia: nét mở (path, curve) hoặc hình kín (outline), tọa độ trên mặt phác thảo.
export type Cutter = { path?: Point[]; curve?: 'arc' | 'spline'; outline?: Outline; plane?: PlaneFrame };
type EntityKind = 'face' | 'edge' | 'vertex';
type Binding = { handle: ShapeHandle; kind: EntityKind; index: number };
type Body = { handle: ShapeHandle; revision: number; handles: Set<ShapeHandle>; entities: Map<string, Binding>; triangleCount: number };
type Result = { id: string; handle: ShapeHandle };
export interface OcctAdapterOptions {
  wasm: ArrayBuffer;
  createModule?: OcctModuleFactory;
  maxBodies?: number;
  maxTrianglesPerBody?: number;
  maxTotalTriangles?: number;
  maxHeapBytes?: number;
  linearDeflectionMm?: number;
  angularDeflectionRad?: number;
}
export type KernelErrorCode = "INVALID_INPUT" | "UNSUPPORTED" | "STALE_REFERENCE" | "MEMORY_LIMIT" | "GEOMETRY_FAILED" | "NOT_READY";
export class KernelError extends Error {
  readonly code: KernelErrorCode;
  readonly detail?: string;
  constructor(message: string, code: KernelErrorCode = "INVALID_INPUT", cause?: unknown) { super(message, { cause }); this.name = "KernelError"; this.code = code; this.detail = cause instanceof Error ? cause.message : undefined; }
}
const fail = (message: string, code: KernelErrorCode = "INVALID_INPUT"): never => { throw new KernelError(message, code); };
const finite = (value: number, label: string) => { if (!Number.isFinite(value)) fail(`${label} phải là số hữu hạn.`); return value; };
const positive = (value: number, label: string) => { finite(value, label); if (value <= 0 || value > 100000) fail(`${label} phải lớn hơn 0 và không quá 100.000 mm.`); return value; };
const vector = (v: Vec3): Vec3 => { if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) fail('Véc-tơ tọa độ không hợp lệ.'); return [...v]; };
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (v: Vec3, scale: number): Vec3 => [v[0] * scale, v[1] * scale, v[2] * scale];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (v: Vec3): Vec3 => { vector(v); const length = Math.hypot(...v); if (length < 1e-10) fail('Hướng phải có độ dài lớn hơn 0.'); return mul(v, 1 / length); };
const occt = (v: Vec3): OcctVec3 => ({ x: v[0], y: v[1], z: v[2] });
const tuple = (v: OcctVec3): Vec3 => [v.x, v.y, v.z];
const radians = (deg: number) => finite(deg, 'Góc') * Math.PI / 180;

// Mọi handle trung gian thuộc một phạm vi; chỉ những handle được commit mới được giữ lại.
class Scope {
  private readonly handles = new Set<ShapeHandle>();
  private readonly kernel: OcctKernel;
  constructor(kernel: OcctKernel) { this.kernel = kernel; }
  own(handle: ShapeHandle) { this.handles.add(handle); return handle; }
  keep(handle: ShapeHandle) { this.handles.delete(handle); }
  close() { for (const handle of this.handles) this.kernel.release(handle); this.handles.clear(); }
}

export class OcctAdapter implements BrepKernel {
  private kernel?: OcctKernel;
  private initializing?: Promise<void>;
  private wasm?: ArrayBuffer;
  private readonly factory: OcctModuleFactory;
  private readonly bodies = new Map<string, Body>();
  private readonly revisions = new Map<string, number>();
  private readonly limits: Required<Omit<OcctAdapterOptions, 'wasm' | 'createModule'>>;
  private importSequence = 0;
  readonly primitiveKinds = ['box', 'cylinder', 'sphere', 'cone', 'torus'] as const;
  readonly profileBoundaryMode = 'polygonal-and-analytic' as const;
  private warnings: string[] = [];

  constructor(options: OcctAdapterOptions) {
    this.wasm = options.wasm;
    this.factory = options.createModule ?? createOcctWasm;
    this.limits = { maxBodies: options.maxBodies ?? 128, maxTrianglesPerBody: options.maxTrianglesPerBody ?? 150000,
      maxTotalTriangles: options.maxTotalTriangles ?? 300000, maxHeapBytes: options.maxHeapBytes ?? 256 * 1024 * 1024,
      linearDeflectionMm: options.linearDeflectionMm ?? .15, angularDeflectionRad: options.angularDeflectionRad ?? .5 };
    for (const value of Object.values(this.limits)) if (!Number.isFinite(value) || value <= 0) fail('Giới hạn tài nguyên CAD không hợp lệ.');
  }

  get capabilities(): BrepKernelCapabilities {
    return { exactBrep: !!this.kernel, engineName: 'OpenCASCADE qua occt-wasm 5.27.0',
      supportedFeatures: ['primitive', 'extrude', 'revolve', 'loft', 'sweep', 'fillet', 'chamfer', 'shell', 'boolean', 'offsetFace', 'draft', 'transform', 'mirror', 'patternLinear', 'patternCircular', 'splitBody'],
      supportedExports: ['step', 'stl', 'brep'], supportedImports: ['step', 'stl', 'brep'] };
  }

  initialize(): Promise<void> {
    if (this.kernel) return Promise.resolve();
    if (this.initializing) return this.initializing;
    this.initializing = (async () => {
      if (!this.wasm?.byteLength) fail('Chưa có dữ liệu WASM để khởi tạo nhân CAD.');
      const kernel = await OcctKernel.init({ wasm: this.wasm, createModule: options => this.factory({ ...options, locateFile: () => 'occt-wasm.wasm' }) });
      this.wasm = undefined;
      // Bỏ tham chiếu công khai tới dữ liệu nạp; không giả định heap WASM có thể thu nhỏ.
      delete (kernel.getRawModule() as unknown as { wasmBinary?: ArrayBuffer }).wasmBinary;
      this.kernel = kernel;
      if (this.heapBytes() > this.limits.maxHeapBytes) { this.dispose(); fail('Bộ nhớ khởi tạo nhân CAD vượt ngân sách thiết bị.', 'MEMORY_LIMIT'); }
    })();
    return this.initializing;
  }

  private get k() { return this.kernel ?? fail('Nhân CAD chưa sẵn sàng. Hãy chờ khởi tạo.', 'NOT_READY'); }
  private heapBytes() { return this.kernel?.getRawModule().HEAPF32.buffer.byteLength ?? 0; }
  getStats() { return { bodyCount: this.bodies.size, handleCount: this.kernel?.shapeCount ?? 0, heapBytes: this.heapBytes(),
    triangleCount: [...this.bodies.values()].reduce((sum, body) => sum + body.triangleCount, 0), profileBoundaryMode: this.profileBoundaryMode, warnings: [...this.warnings] }; }
  private budget() { if (this.heapBytes() > this.limits.maxHeapBytes) fail('Nhân CAD vượt ngân sách bộ nhớ. Hãy giảm độ phức tạp và nạp lại thiết kế.', 'MEMORY_LIMIT'); }
  private body(id: string) { return this.bodies.get(id) ?? fail('Không tìm thấy vật thể B-rep được chọn.'); }
  private run<T>(label: string, action: (scope: Scope) => T): T {
    const scope = new Scope(this.k); this.warnings = [];
    try { this.budget(); return action(scope); }
    catch (error) { if (error instanceof KernelError) throw error; throw new KernelError(`Không thực hiện được ${label}. Hãy kiểm tra biên dạng, kích thước và tham chiếu tô-pô.`, "GEOMETRY_FAILED", error); }
    finally { scope.close(); }
  }
  disposeBody(bodyId: string): void {
    const body = this.bodies.get(bodyId); if (!body) return;
    for (const handle of body.handles) this.k.release(handle);
    this.bodies.delete(bodyId);
  }
  disposeAll(): void { for (const id of this.bodies.keys()) this.disposeBody(id); this.warnings = []; }
  dispose(): void { if (this.kernel) { this.disposeAll(); this.kernel[Symbol.dispose](); this.kernel = undefined; } this.wasm = undefined; }

  private entity(ref: TopoRef, kind?: EntityKind): Binding {
    const binding = this.body(ref.bodyId).entities.get(ref.entityId);
    if (!binding || (kind && binding.kind !== kind) || binding.kind !== ref.kind) fail('Tham chiếu mặt/cạnh/đỉnh đã cũ hoặc không đúng loại. Hãy chọn lại trên vật thể hiện tại.', 'STALE_REFERENCE');
    return binding ?? fail('Tham chiếu tô-pô không còn tồn tại.', 'STALE_REFERENCE');
  }
  private sameBody(refs: TopoRef[], kind: EntityKind): { id: string; body: Body; handles: ShapeHandle[] } {
    if (!refs.length || refs.some(ref => ref.bodyId !== refs[0].bodyId)) fail('Hãy chọn các thành phần trên cùng một vật thể.');
    return { id: refs[0].bodyId, body: this.body(refs[0].bodyId), handles: refs.map(ref => this.entity(ref, kind).handle) };
  }

  private mesh(id: string, body: Body, faces: ShapeHandle[], edges: ShapeHandle[], vertices: ShapeHandle[]): TopologyMesh {
    const mesh = this.k.meshShape(body.handle, { linearDeflection: this.limits.linearDeflectionMm, angularDeflection: this.limits.angularDeflectionRad });
    if (mesh.triangleCount > this.limits.maxTrianglesPerBody) fail('Vật thể vượt giới hạn số tam giác hiển thị cho thiết bị RAM 4 GB.', 'MEMORY_LIMIT');
    this.budget();
    const faceGroups = mesh.faceGroups ?? fail('Nhân CAD chưa trả về ánh xạ mặt cho lưới hiển thị.');
    const faceGroupsIndexed = mesh.faceGroupsIndexed ?? fail('Nhân CAD chưa trả về vị trí mặt cho lưới hiển thị.');
    const faceId = (index: number) => `${id}@${body.revision}/face/${index}`;
    const edgeId = (index: number) => `${id}@${body.revision}/edge/${index}`;
    const vertexId = (index: number) => `${id}@${body.revision}/vertex/${index}`;
    const outputFaces = Array.from(faceGroupsIndexed, (index, group) => {
      const handle = faces[index]; if (handle === undefined) return fail('Ánh xạ mặt B-rep không hợp lệ.');
      const surface = this.k.surfaceData(handle);
      const type = ['plane', 'cylinder', 'cone', 'sphere', 'torus', 'bspline'].includes(surface.kind) ? surface.kind as TopologyMesh['faces'][number]['surfaceType'] : 'other';
      // occt-wasm 5.27 trả số phần tử index, dù mô tả kiểu gọi là số tam giác.
      const startIndex = faceGroups[group * 3]; const indexCount = faceGroups[group * 3 + 1];
      if (startIndex % 3 || indexCount % 3) fail('Dải chỉ số mặt B-rep không chia hết cho ba.');
      const result: TopologyMesh['faces'][number] = { faceId: faceId(index), faceIndex: index, startTriangle: startIndex / 3, triangleCount: indexCount / 3, surfaceType: type, areaMm2: this.k.getSurfaceArea(handle) };
      if (surface.kind === 'plane') result.planeFrame = { origin: tuple(surface.location), normal: mul(tuple(surface.normal), this.k.shapeOrientation(handle) === 'reversed' ? -1 : 1), xAxis: tuple(surface.xDirection) };
      if (surface.kind === 'cylinder' || surface.kind === 'sphere') result.radiusMm = surface.radius;
      if (surface.kind === 'cylinder' || surface.kind === 'cone') { const d = tuple(surface.axis), l = Math.hypot(...d); if (l > 1e-12) result.axis = { origin: tuple(surface.location), direction: mul(d, 1 / l) }; }
      return result;
    });
    const wireframe = this.k.wireframe(body.handle, { source: 'triangulation', deflection: this.limits.linearDeflectionMm });
    const outputEdges = Array.from(wireframe.edgeGroupsIndexed, (index, group) => {
      const handle = edges[index]; if (handle === undefined) return fail('Ánh xạ cạnh B-rep không hợp lệ.');
      const data = this.k.curveData(handle); const start = wireframe.edgeGroups[group * 3]; const count = wireframe.edgeGroups[group * 3 + 1];
      const result: TopologyMesh['edges'][number] = { edgeId: edgeId(index), edgeIndex: index,
        curveType: ['line', 'circle', 'ellipse', 'bspline'].includes(data.kind) ? data.kind as TopologyMesh['edges'][number]['curveType'] : 'other',
        lengthMm: this.k.curveLength(handle), points: wireframe.points.slice(start, start + count) };
      if (data.kind === 'circle') {
        result.radiusMm = data.radius;
        result.circle = { center: tuple(data.center), axis: tuple(data.axis) };
      }
      return result;
    });
    const bounds = this.k.getBoundingBox(body.handle, { precise: true, useTriangulation: false });
    body.triangleCount = mesh.triangleCount;
    return { bodyId: id, revision: body.revision, positions: mesh.positions, normals: mesh.normals, indices: mesh.indices,
      faces: outputFaces, edges: outputEdges, vertices: vertices.map((handle, index) => ({ vertexId: vertexId(index), position: tuple(this.k.vertexPosition(handle)) })),
      volumeMm3: Math.abs(this.k.getVolume(body.handle)), surfaceAreaMm2: this.k.getSurfaceArea(body.handle),
      boundingBox: { min: [bounds.xmin, bounds.ymin, bounds.zmin], max: [bounds.xmax, bounds.ymax, bounds.zmax] } };
  }

  private stage(id: string, handle: ShapeHandle, scope: Scope) {
    if (!id || id.length > 300) fail('Mã vật thể không hợp lệ.');
    if (!this.k.isValid(handle) || this.k.isNull(handle)) fail('Phép dựng không tạo được hình B-rep hợp lệ.');
    const entityCount = (['face', 'edge', 'vertex'] as const).reduce((sum, kind) => sum + this.k.subShapeCount(handle, kind), 0);
    if (entityCount > 20000) fail('Vật thể có quá nhiều mặt/cạnh/đỉnh cho ngân sách thiết bị.', 'MEMORY_LIMIT');
    const revision = (this.revisions.get(id) ?? 0) + 1;
    const body: Body = { handle, revision, handles: new Set([handle]), entities: new Map(), triangleCount: 0 };
    const lists = (['face', 'edge', 'vertex'] as const).map(kind => this.k.getSubShapes(handle, kind).map((part, index) => {
      scope.own(part); body.handles.add(part); body.entities.set(`${id}@${revision}/${kind}/${index}`, { handle: part, kind, index }); return part;
    }));
    const mesh = this.mesh(id, body, lists[0], lists[1], lists[2]);
    return { id, body, mesh };
  }
  private commit(results: Result[], scope: Scope, removeIds: string[] = []): TopologyMesh[] {
    if (new Set(results.map(result => result.id)).size !== results.length) fail('Kết quả dựng hình có mã vật thể bị trùng.');
    const replaced = new Set([...removeIds, ...results.map(result => result.id)]);
    const remaining = [...this.bodies].filter(([id]) => !replaced.has(id));
    if (remaining.length + results.length > this.limits.maxBodies) fail('Đã đạt giới hạn số vật thể của thiết bị.', 'MEMORY_LIMIT');
    const staged = results.map(result => this.stage(result.id, result.handle, scope));
    const triangles = remaining.reduce((sum, [, body]) => sum + body.triangleCount, 0) + staged.reduce((sum, item) => sum + item.body.triangleCount, 0);
    if (triangles > this.limits.maxTotalTriangles) fail('Thiết kế vượt giới hạn tổng số tam giác cho thiết bị RAM 4 GB.', 'MEMORY_LIMIT');
    this.budget();
    for (const id of replaced) this.disposeBody(id);
    for (const item of staged) { for (const handle of item.body.handles) scope.keep(handle); this.bodies.set(item.id, item.body); this.revisions.set(item.id, item.body.revision); }
    return staged.map(item => item.mesh);
  }
  getBodyMesh(bodyId: string): TopologyMesh {
    return this.run('hiển thị vật thể', () => { const body = this.body(bodyId); const list = (kind: EntityKind) => [...body.entities.values()].filter(entity => entity.kind === kind).sort((a, b) => a.index - b.index).map(entity => entity.handle); return this.mesh(bodyId, body, list('face'), list('edge'), list('vertex')); });
  }

  async createPrimitive(params: Feature<'primitive'>): Promise<TopologyMesh> {
    return this.run('tạo khối', scope => {
      positive(params.width, 'Chiều rộng/đường kính'); positive(params.height, 'Chiều cao'); vector(params.position); vector(params.rotationDeg);
      let shape: ShapeHandle;
      if (params.kind === 'box') { positive(params.depth, 'Chiều sâu'); shape = scope.own(this.k.makeBox(params.width, params.depth, params.height)); shape = scope.own(this.k.translate(shape, -params.width / 2, -params.depth / 2, 0)); }
      else if (params.kind === 'cylinder') shape = scope.own(this.k.makeCylinder(params.width / 2, params.height));
      else if(params.kind==='cone') shape=scope.own(this.k.makeCone(params.width/2,0,params.height));
      else if(params.kind==='sphere'||params.kind==='torus'){
        const r=params.kind==='sphere'?params.width/2:params.height/2;
        if(params.kind==='torus'&&params.width<=2*params.height)fail('Đường kính ngoài phải lớn hơn hai lần đường kính ống.');
        shape=scope.own(params.kind==='sphere'?this.k.makeSphere(r):this.k.makeTorus(params.width/2-r,r));
        shape=scope.own(this.k.translate(shape,0,0,r));
      }else return fail('Loại khối chưa được hỗ trợ.', 'UNSUPPORTED');
      shape = this.rotate(shape, params.rotationDeg, [0, 0, 0], scope);
      shape = scope.own(this.k.translate(shape, ...params.position));
      return this.commit([{ id: params.outputBodyId, handle: shape }], scope)[0];
    });
  }
  private rotate(shape: ShapeHandle, rotation: Vec3, pivot: Vec3, scope: Scope) {
    vector(rotation); vector(pivot);
    for (let axis = 0; axis < 3; axis++) if (rotation[axis]) { const direction: Vec3 = [0, 0, 0]; direction[axis] = 1; shape = scope.own(this.k.rotate(shape, { point: occt(pivot), direction: occt(direction) }, radians(rotation[axis]))); }
    return shape;
  }
  private frame(plane: PlaneFrame) {
    const origin = vector(plane.origin); const z = normalize(plane.normal);
    const x = normalize(add(vector(plane.xAxis), mul(z, -dot(plane.xAxis, z)))); const y = cross(z, x);
    return { origin, x, y, z };
  }
  private polygon(points: Vec2[], plane: PlaneFrame, scope: Scope, reverse = false) {
    if (!Array.isArray(points) || points.length < 3 || points.length > 2048 || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) fail('Biên đa giác phải có từ 3 đến 2.048 điểm hữu hạn.');
    let loop = [...points]; if (Math.hypot(loop[0].x - loop.at(-1)!.x, loop[0].y - loop.at(-1)!.y) < 1e-8) loop.pop();
    const area = loop.reduce((sum, p, i) => { const q = loop[(i + 1) % loop.length]; return sum + p.x * q.y - q.x * p.y; }, 0) / 2;
    if (Math.abs(area) < 1e-9) fail('Biên đa giác có diện tích bằng 0.');
    if ((area < 0) !== reverse) loop = loop.reverse();
    const frame = this.frame(plane); const lifted = loop.map(p => occt(add(frame.origin, add(mul(frame.x, p.x), mul(frame.y, p.y)))));
    const edges = lifted.map((point, index) => scope.own(this.k.makeLineEdge(point, lifted[(index + 1) % lifted.length])));
    return scope.own(this.k.makeWire(edges));
  }
  private sectionWire(profile:Profile,plane:PlaneFrame,scope:Scope){
    if(!profile.oval)return this.polygon(profile.outer,plane,scope);
    const {rx,ry}=profile.oval;
    positive(rx,'Bán trục ngang');positive(ry,'Bán trục dọc');
    const frame=this.frame(plane);
    const center=occt(add(frame.origin,add(mul(frame.x,profile.centroid.x),mul(frame.y,profile.centroid.y))));
    const edge=scope.own(Math.abs(rx-ry)<1e-8
      ?this.k.makeCircleEdge(center,occt(frame.z),rx)
      :this.k.makeEllipseArc(center,occt(frame.z),Math.max(rx,ry),Math.min(rx,ry),0,2*Math.PI,occt(rx>ry?frame.x:frame.y)));
    return scope.own(this.k.makeWire([edge]));
  }
  private profileFace(profile: Profile, plane: PlaneFrame, scope: Scope) {
    if (profile.holes.length > 128) fail('Vùng kín có quá nhiều lỗ.');
    const wire = this.sectionWire(profile, plane, scope); let face = scope.own(this.k.makeFace(wire));
    if (profile.holes.length) face = scope.own(this.k.addHolesInFace(face, profile.holes.map(hole => this.polygon(hole, plane, scope, true))));
    if(!profile.oval)this.warnings = ['Biên phác thảo được dựng từ đa giác; đường cong đã lấy mẫu chưa được khôi phục thành đường cong giải tích.'];
    return face;
  }
  private selectedProfiles(profiles: ClosedProfile2D[], ids: string[]) {
    const selected = ids.length ? profiles.filter(profile => ids.includes(profile.id)) : profiles;
    if (!selected.length || selected.length > 32 || (ids.length && selected.length !== new Set(ids).size)) fail('Không tìm thấy đủ vùng kín được chọn hoặc số vùng vượt giới hạn.');
    return selected;
  }
  private modelingResults(feature: Feature<'extrude'|'revolve'|'sweep'|'loft'>, shapes: ShapeHandle[], scope: Scope) {
    if (feature.mode === 'new') return this.commit(shapes.map((handle, index) => ({ id: `${feature.id}:body:${index}`, handle })), scope);
    if (!feature.targetBodyIds.length) fail('Hãy chọn vật thể đích cho phép hợp/cắt/giao.');
    if (feature.mode === 'union' && feature.targetBodyIds.length !== 1) fail('Hợp vùng đùn hiện chỉ hỗ trợ một vật thể đích mỗi lần.');
    const results = feature.targetBodyIds.map(id => {
      let shape = this.body(id).handle;
      for (const tool of shapes) shape = scope.own(feature.mode === 'union' ? this.k.fuse(shape, tool) : feature.mode === 'subtract' ? this.k.cut(shape, tool) : this.k.common(shape, tool));
      if (!this.k.subShapeCount(shape, 'solid')) fail('Phép dựng loại bỏ toàn bộ vật thể đích. Chưa thể biểu diễn kết quả rỗng trong bước lịch sử này.');
      return { id, handle: shape };
    });
    return this.commit(results, scope);
  }
  async extrude(plane: PlaneFrame, profiles: ClosedProfile2D[], params: Feature<'extrude'>): Promise<TopologyMesh[]> {
    return this.run('đùn biên dạng', scope => {
      finite(params.distanceMm, 'Khoảng đùn'); if (Math.abs(params.distanceMm) < 1e-7) fail('Khoảng đùn phải khác 0.');
      const taper = radians(params.draftAngleDeg);
      if (Math.abs(taper) >= Math.PI / 2 - 0.01) fail('Góc nghiêng phải nằm trong khoảng −89° đến 89°.');
      if (taper && (params.symmetric || params.secondDistanceMm)) fail('Góc nghiêng chỉ dùng khi đùn về một phía.');
      const normal = this.frame(plane).z; const second = params.secondDistanceMm ?? 0; if (!Number.isFinite(second) || second < 0) fail('Khoảng đùn thứ hai không hợp lệ.');
      const start = params.symmetric ? -params.distanceMm / 2 : -Math.sign(params.distanceMm) * second;
      const length = params.symmetric ? params.distanceMm : params.distanceMm + Math.sign(params.distanceMm) * second;
      const shapes = this.selectedProfiles(profiles, params.profileIds).map(profile => {
        let face = this.profileFace(profile, plane, scope); if (start) face = scope.own(this.k.translate(face, ...mul(normal, start)));
        const prism = scope.own(this.k.extrude(face, ...mul(normal, length)));
        return taper ? this.taperSides(prism, taper, mul(normal, Math.sign(length)), this.frame(plane).origin, scope) : prism;
      });
      return this.modelingResults(params, shapes, scope);
    });
  }
  // Nghiêng mọi mặt bên của khối đùn quanh mặt phác thảo: góc dương làm tiết diện nhỏ dần theo hướng đùn.
  private taperSides(prism: ShapeHandle, angle: number, direction: Vec3, origin: Vec3, scope: Scope) {
    const faces = this.k.getSubShapes(prism, 'face').map(handle => scope.own(handle));
    const sides = faces.filter(handle => { const data = this.k.surfaceData(handle); return data.kind !== 'plane' || Math.abs(dot(normalize(tuple(data.normal)), direction)) < 0.5; });
    const shape = scope.own(this.k.draft(prism, sides, angle, occt(direction), { origin: occt(origin), normal: occt(direction) }));
    if (!this.k.isValid(shape) || !(this.k.getVolume(shape) > 1e-9)) fail('Góc nghiêng quá lớn so với biên dạng và chiều dài đùn.');
    return shape;
  }
  async revolve(plane: PlaneFrame, profiles: ClosedProfile2D[], params: Feature<'revolve'>): Promise<TopologyMesh[]> {
    return this.run('quay biên dạng', scope => {
      const angle = radians(params.angleDeg); if (Math.abs(angle) < 1e-9 || Math.abs(angle) > Math.PI * 2 + 1e-9) fail('Góc quay phải khác 0 và không quá 360 độ.');
      const axis = { point: occt(vector(params.axisOrigin)), direction: occt(normalize(params.axisDirection)) };
      const shapes = this.selectedProfiles(profiles, params.profileIds).map(profile => scope.own(this.k.revolve(this.profileFace(profile, plane, scope), axis, angle)));
      return this.modelingResults(params, shapes, scope);
    });
  }
  async booleanOp(params: Feature<'boolean'>): Promise<TopologyMesh[]> {
    return this.run('hợp/cắt/giao khối', scope => {
      if (!params.toolBodyIds.length || params.toolBodyIds.includes(params.targetBodyId)) fail('Hãy chọn vật thể công cụ khác vật thể đích.');
      let result = this.body(params.targetBodyId).handle;
      for (const id of new Set(params.toolBodyIds)) { const tool = this.body(id).handle; result = scope.own(params.operation === 'union' ? this.k.fuse(result, tool) : params.operation === 'subtract' ? this.k.cut(result, tool) : this.k.common(result, tool)); }
      if (!this.k.subShapeCount(result, 'solid')) fail('Phép Boolean cho kết quả rỗng; vật thể gốc được giữ nguyên.');
      const id = params.keepOriginals ? `${params.id}:body:0` : params.targetBodyId;
      return this.commit([{ id, handle: result }], scope, params.keepOriginals ? [] : params.toolBodyIds);
    });
  }
  private singleSolid(body: Body, scope: Scope) {
    if (this.k.isSolid(body.handle)) return body.handle;
    const solids = this.k.getSubShapes(body.handle, 'solid').map(handle => scope.own(handle));
    if (solids.length !== 1) fail('Phép này yêu cầu một khối đặc duy nhất. Hãy tách các khối rời trước.'); return solids[0];
  }
  async fillet(params: Feature<'fillet'>): Promise<TopologyMesh> {
    return this.run('bo cạnh', scope => { positive(params.radiusMm, 'Bán kính bo'); const selected = this.sameBody(params.edges, 'edge'); const result = scope.own(this.k.fillet(this.singleSolid(selected.body, scope), selected.handles, params.radiusMm)); return this.commit([{ id: selected.id, handle: result }], scope)[0]; });
  }
  // Bo một cạnh với bán kính đổi đều từ đầu tới cuối cạnh.
  async filletVariable(params: { edge: TopoRef; startMm: number; endMm: number }): Promise<TopologyMesh> {
    return this.run('bo cạnh bán kính thay đổi', scope => {
      positive(params.startMm, 'Bán kính đầu'); positive(params.endMm, 'Bán kính cuối');
      const selected = this.sameBody([params.edge], 'edge');
      const result = scope.own(this.k.filletVariable(this.singleSolid(selected.body, scope), selected.handles[0], params.startMm, params.endMm));
      return this.commit([{ id: selected.id, handle: result }], scope)[0];
    });
  }
  // Chuỗi cạnh nối tiếp tuyến với cạnh đã chọn; dừng tại góc gãy. Trả chỉ số cạnh, cạnh đã chọn đứng đầu.
  tangentChain(bodyId: string, edgeIndex: number): number[] {
    return this.run('tìm chuỗi cạnh tiếp tuyến', () => {
      const edges = [...this.body(bodyId).entities.values()].filter(e => e.kind === 'edge').sort((a, b) => a.index - b.index);
      if (!edges[edgeIndex]) fail('Không còn cạnh đã chọn.');
      const ends = edges.map(({ handle }) => this.edgeEnds(handle));
      const chain = [edgeIndex], limit = Math.cos(radians(0.5));
      for (const current of chain) for (const a of ends[current]) ends.forEach((other, index) => {
        if (chain.includes(index)) return;
        if (other.some(b => Math.hypot(...add(a.at, mul(b.at, -1))) < 1e-5 && dot(a.into, b.into) <= -limit * Math.hypot(...a.into) * Math.hypot(...b.into))) chain.push(index);
      });
      return chain;
    });
  }
  // Xóa các mặt của một chi tiết hoàn chỉnh (lỗ, gờ, bo, vát) rồi kéo dài mặt xung quanh để vá kín.
  async removeFaces(params: { faces: TopoRef[] }): Promise<TopologyMesh> {
    return this.run('xóa mặt', scope => {
      const selected = this.sameBody(params.faces, 'face'), source = this.singleSolid(selected.body, scope);
      const before = this.k.subShapeCount(source, 'face');
      const healed = scope.own(this.k.defeature(source, selected.handles, 0));
      const solids = this.k.getSubShapes(healed, 'solid').map(handle => scope.own(handle));
      if (solids.length !== 1 || this.k.subShapeCount(solids[0], 'face') >= before) fail('Không vá kín được sau khi xóa mặt. Hãy chọn đủ các mặt của một lỗ, gờ, cạnh bo hoặc cạnh vát.');
      return this.commit([{ id: selected.id, handle: solids[0] }], scope)[0];
    });
  }
  // Lỗ tròn khoan từ một điểm trên mặt, đi ngược pháp tuyến vào trong khối.
  async hole(params: { bodyId: string; origin: Vec3; normal: Vec3; diameterMm: number; depthMm: number }): Promise<TopologyMesh> {
    return this.run('tạo lỗ', scope => {
      positive(params.diameterMm, 'Đường kính lỗ'); positive(params.depthMm, 'Chiều sâu lỗ');
      const normal = normalize(params.normal), source = this.body(params.bodyId).handle;
      const wire = scope.own(this.k.makeWire([scope.own(this.k.makeCircleEdge(occt(vector(params.origin)), occt(normal), params.diameterMm / 2))]));
      const tool = scope.own(this.k.extrude(scope.own(this.k.makeFace(wire)), ...mul(normal, -params.depthMm)));
      const shape = scope.own(this.k.cut(source, tool));
      if (!this.k.subShapeCount(shape, 'solid')) fail('Lỗ lớn hơn cả vật thể.');
      if (Math.abs(this.k.getVolume(source)) - Math.abs(this.k.getVolume(shape)) < 1e-9) fail('Vị trí lỗ nằm ngoài vật thể.');
      return this.commit([{ id: params.bodyId, handle: shape }], scope)[0];
    });
  }
  async chamfer(params: Feature<'chamfer'>): Promise<TopologyMesh> {
    return this.run('vát cạnh', scope => { positive(params.distanceMm, 'Khoảng vát'); if (params.secondDistanceMm !== undefined) positive(params.secondDistanceMm, 'Khoảng vát thứ hai'); const selected = this.sameBody(params.edges, 'edge');
      const distance = params.secondDistanceMm === undefined ? params.distanceMm : { distance1: params.distanceMm, distance2: params.secondDistanceMm };
      const result = scope.own(this.k.chamfer(this.singleSolid(selected.body, scope), selected.handles, distance)); return this.commit([{ id: selected.id, handle: result }], scope)[0]; });
  }
  async shell(params: Feature<'shell'>): Promise<TopologyMesh> {
    return this.run('tạo vỏ rỗng', scope => { positive(params.thicknessMm, 'Độ dày'); const body = this.body(params.bodyId); if (params.openFaces.some(ref => ref.bodyId !== params.bodyId)) fail('Mặt mở phải thuộc vật thể tạo vỏ.');
      const faces = params.openFaces.map(ref => this.entity(ref, 'face').handle); const shape = scope.own(this.k.shell(this.singleSolid(body, scope), faces, params.outward ? -params.thicknessMm : params.thicknessMm, 1e-6)); return this.commit([{ id: params.bodyId, handle: shape }], scope)[0]; });
  }
  async offsetFace(params: Feature<'offsetFace'>): Promise<TopologyMesh> {
    return this.run('dịch mặt', scope => { finite(params.distanceMm, 'Khoảng dịch'); const selected = this.sameBody(params.faces, 'face'); const solid = this.singleSolid(selected.body, scope); const shape = this.pushRegion(solid, selected.handles, params.distanceMm, scope) ?? scope.own(this.k.offsetFaces(solid, selected.handles, params.distanceMm, 1e-6)); return this.commit([{ id: selected.id, handle: shape }], scope)[0]; });
  }
  // Vùng phẳng sinh ra từ phép chia mặt: phép dịch mặt của nhân kéo theo cả vùng đồng phẳng kề bên, nên kéo riêng bằng lăng trụ.
  private pushRegion(solid: ShapeHandle, faces: ShapeHandle[], distance: number, scope: Scope): ShapeHandle | undefined {
    const face = faces[0], own = this.k.surfaceData(face);
    if (faces.length !== 1 || own.kind !== 'plane') return undefined;
    const n = normalize(tuple(own.normal)), origin = tuple(own.location);
    const split = this.k.adjacentFaces(solid, face).map(h => scope.own(h)).some(h => {
      const data = this.k.surfaceData(h);
      return data.kind === 'plane' && Math.abs(dot(normalize(tuple(data.normal)), n)) > 1 - 1e-9 && Math.abs(dot(add(tuple(data.location), mul(origin, -1)), n)) < 1e-6;
    });
    if (!split) return undefined;
    const prism = scope.own(this.k.extrude(face, ...mul(n, this.k.shapeOrientation(face) === 'reversed' ? -distance : distance)));
    const shape = scope.own(distance > 0 ? this.k.fuse(solid, prism) : this.k.cut(solid, prism));
    if (this.k.subShapeCount(shape, 'solid') !== 1 || !this.k.isValid(shape)) fail('Không kéo riêng được vùng mặt này.');
    return shape;
  }
  async draft(params: Feature<'draft'>): Promise<TopologyMesh> {
    return this.run('tạo độ dốc', scope => { const selected = this.sameBody(params.faces, 'face'); const direction = normalize(params.pullDirection); const angle = radians(params.angleDeg); if (Math.abs(angle) >= Math.PI / 2) fail('Góc dốc phải nhỏ hơn 90 độ.'); const shape = scope.own(this.k.draft(this.singleSolid(selected.body, scope), selected.handles, angle, occt(direction), { origin: occt(vector(params.neutralOrigin)), normal: occt(direction) })); return this.commit([{ id: selected.id, handle: shape }], scope)[0]; });
  }
  // Biến đổi theo ma trận 3×4 hàng trước. Ma trận đồng dạng giữ hình học giải tích;
  // tỷ lệ riêng từng trục dùng biến đổi tổng quát nên mặt và cạnh trả về dạng B-spline.
  async transformMatrix(params: { id: string; bodyIds: string[]; matrix: number[]; copy: boolean }): Promise<TopologyMesh[]> {
    return this.run('biến đổi theo ma trận', scope => {
      const m = params.matrix; if (!Array.isArray(m) || m.length !== 12 || m.some(v => !Number.isFinite(v))) fail('Ma trận biến đổi không hợp lệ.');
      const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]);
      if (!(det > 1e-12)) fail('Tỷ lệ phải lớn hơn 0.');
      const similar = isSimilarity([...m, 0, 0, 0, 1]);
      const results = params.bodyIds.map((id, index) => ({ id: params.copy ? `${params.id}:body:${index}` : id, handle: scope.own(similar ? this.k.transform(this.body(id).handle, m) : this.k.generalTransform(this.body(id).handle, m)) }));
      return this.commit(results, scope);
    });
  }
  async transform(params: Feature<'transform'>): Promise<TopologyMesh[]> {
    return this.run('di chuyển/xoay/tỷ lệ', scope => { positive(params.scaleFactor, 'Tỷ lệ'); vector(params.translationMm); vector(params.pivotMm); const results = params.bodyIds.map((id, index) => {
      let shape = scope.own(this.k.copy(this.body(id).handle)); if (params.scaleFactor !== 1) shape = scope.own(this.k.scale(shape, occt(params.pivotMm), params.scaleFactor)); shape = this.rotate(shape, params.rotationDeg, params.pivotMm, scope); shape = scope.own(this.k.translate(shape, ...params.translationMm)); return { id: params.copy ? `${params.id}:body:${index}` : id, handle: shape };
    }); return this.commit(results, scope); });
  }
  async mirror(params: Feature<'mirror'>): Promise<TopologyMesh[]> {
    return this.run('đối xứng', scope => { const frame = this.frame(params.plane); const results = params.bodyIds.map((id, index) => { const source = this.body(id).handle; let shape = scope.own(this.k.mirror(source, occt(frame.origin), occt(frame.z))); if (params.mergeResult) shape = scope.own(this.k.fuse(source, shape)); return { id: params.mergeResult ? id : `${params.id}:body:${index}`, handle: shape }; }); return this.commit(results, scope); });
  }
  private count(value: number) { if (!Number.isInteger(value) || value < 1 || value > 128) fail('Số phần tử phải là số nguyên từ 1 đến 128.'); return value; }
  async patternLinear(params: Feature<'patternLinear'>): Promise<TopologyMesh[]> {
    return this.run('sao chép tuyến tính', scope => { const first = normalize(params.direction); const secondCount = this.count(params.secondCount ?? 1); const firstCount = this.count(params.count); const second = secondCount > 1 ? normalize(params.secondDirection ?? fail('Chưa chọn hướng sao chép thứ hai.')) : [0, 0, 0] as Vec3; finite(params.spacingMm, 'Khoảng cách'); finite(params.secondSpacingMm ?? 0, 'Khoảng cách thứ hai');
      if (firstCount * secondCount * params.bodyIds.length > this.limits.maxBodies) fail('Số bản sao vượt giới hạn thiết bị.'); const results: Result[] = [];
      for (const id of params.bodyIds) for (let i = 0; i < firstCount; i++) for (let j = 0; j < secondCount; j++) if (i || j) { const offset = add(mul(first, i * params.spacingMm), mul(second, j * (params.secondSpacingMm ?? 0))); results.push({ id: `${params.id}:body:${id}:${i}:${j}`, handle: scope.own(this.k.translate(this.body(id).handle, ...offset)) }); }
      return this.commit(results, scope);
    });
  }
  async patternCircular(params: Feature<'patternCircular'>): Promise<TopologyMesh[]> {
    return this.run('sao chép theo vòng', scope => { const count = this.count(params.count); const angle = radians(params.totalAngleDeg); if (Math.abs(angle) > Math.PI * 2 + 1e-9) fail('Góc dãy tròn không được quá 360 độ.'); const axis = { point: occt(vector(params.axisOrigin)), direction: occt(normalize(params.axisDirection)) }; const full = Math.abs(Math.abs(angle) - Math.PI * 2) < 1e-8; const step = angle / (full ? count : Math.max(1, count - 1)); const results: Result[] = [];
      if (count * params.bodyIds.length > this.limits.maxBodies) fail('Số bản sao vượt giới hạn thiết bị.');
      for (const id of params.bodyIds) for (let i = 1; i < count; i++) results.push({ id: `${params.id}:body:${id}:${i}`, handle: scope.own(this.k.rotate(this.body(id).handle, axis, step * i)) });
      return this.commit(results, scope);
    });
  }
  async splitBody(params: Feature<'splitBody'>): Promise<TopologyMesh[]> {
    return this.run('tách khối', scope => { const frame = this.frame(params.plane); const source = this.body(params.bodyId).handle; const positiveHalf = scope.own(this.k.halfSpace(occt(frame.origin), occt(frame.z))); const shapes = [scope.own(this.k.common(source, positiveHalf))]; if (params.keepBoth) shapes.push(scope.own(this.k.cut(source, positiveHalf)));
      if (shapes.some(shape => !this.k.subShapeCount(shape, 'solid'))) fail('Mặt phẳng không cắt qua vật thể để tạo các phần đặc.'); return this.commit(shapes.map((handle, index) => ({ id: `${params.id}:body:${index}`, handle })), scope, [params.bodyId]); });
  }
  // Mặt cắt dựng từ nét vẽ: kéo nét theo pháp tuyến mặt phác thảo về cả hai phía, dài hơn vật thể.
  private cutterSheet(cutter:Cutter,reach:number,scope:Scope){
    const plane=cutter.plane??{origin:[0,0,0],normal:[0,0,1],xAxis:[1,0,0]} as PlaneFrame,frame=this.frame(plane);
    let wire:ShapeHandle;
    if(cutter.outline)wire=this.sectionWire(makeProfile(cutter.outline,'cat'),plane,scope);
    else{
      const pts=(cutter.path??[]).map(([u,v])=>add(frame.origin,add(mul(frame.x,u),mul(frame.y,v))));
      if(pts.length<2||pts.length>64||pts.some((p,i)=>i>0&&Math.hypot(...add(p,mul(pts[i-1],-1)))<1e-6))fail('Nét chia cần từ 2 đến 64 điểm, không có hai điểm liền nhau trùng nhau.');
      wire=scope.own(this.k.makeWire(this.pathEdges(pts,cutter.curve,scope)));
    }
    const far=reach+Math.hypot(...frame.origin);
    return scope.own(this.k.extrude(scope.own(this.k.translate(wire,...mul(frame.z,-far))),...mul(frame.z,2*far)));
  }
  private pathEdges(path:Vec3[],curve:'arc'|'spline'|undefined,scope:Scope){
    if(curve==='arc'&&path.length!==3)fail('Cung tròn cần đúng ba điểm.');
    return curve==='arc'?[scope.own(this.k.makeArcEdge(occt(path[0]),occt(path[1]),occt(path[2])))]
      :curve==='spline'?[scope.own(this.k.interpolatePoints(path.map(occt),false))]
      :path.slice(1).map((q,i)=>scope.own(this.k.makeLineEdge(occt(path[i]),occt(q))));
  }
  private reachOf(handle:ShapeHandle){
    const b=this.k.getBoundingBox(handle,{precise:true,useTriangulation:false});
    return Math.hypot(Math.max(Math.abs(b.xmin),Math.abs(b.xmax)),Math.max(Math.abs(b.ymin),Math.abs(b.ymax)),Math.max(Math.abs(b.zmin),Math.abs(b.zmax)))+10;
  }
  private solidsOf(handle:ShapeHandle,scope:Scope){return this.k.getSubShapes(handle,'solid').map(h=>scope.own(h))}
  // Chia các mặt đã chọn bằng nét vẽ chiếu theo pháp tuyến phác thảo; khối vẫn là một, thể tích không đổi.
  async splitFace(params:{faces:TopoRef[];cutter:Cutter}):Promise<TopologyMesh>{
    return this.run('chia mặt',scope=>{
      const selected=this.sameBody(params.faces,'face'),solid=this.singleSolid(selected.body,scope);
      const sheet=this.cutterSheet(params.cutter,this.reachOf(solid),scope);
      const faces=this.k.getSubShapes(solid,'face').map(h=>scope.own(h)),before=Math.abs(this.k.getVolume(solid));
      const pieces=faces.flatMap(face=>{
        if(!selected.handles.some(h=>this.k.isSame(h,face)))return [face];
        const parts=this.k.getSubShapes(scope.own(this.k.split(face,[sheet])),'face').map(h=>scope.own(h));
        if(parts.length<2)fail('Nét vẽ chưa chia được mặt đã chọn. Nét phải cắt ngang hết mặt hoặc là hình kín nằm trong mặt.');
        return parts;
      });
      const shape=scope.own(this.k.sewAndSolidify(pieces,1e-6));
      if(this.k.subShapeCount(shape,'solid')!==1||!this.k.isValid(shape)||Math.abs(Math.abs(this.k.getVolume(shape))-before)>before*1e-6)fail('Không ghép lại được khối kín sau khi chia mặt.');
      return this.commit([{id:selected.id,handle:shape}],scope)[0];
    });
  }
  // Chia khối bằng nét vẽ kéo dài hoặc bằng một mặt (phẳng hay cong) của vật thể khác.
  async splitBy(params:{id:string;bodyId:string;cutter?:Cutter;tool?:TopoRef}):Promise<TopologyMesh[]>{
    return this.run('chia khối',scope=>{
      const source=this.body(params.bodyId).handle,before=Math.abs(this.k.getVolume(source));
      const sheet=params.tool?this.entity(params.tool,'face').handle:params.cutter?this.cutterSheet(params.cutter,this.reachOf(source),scope):fail('Hãy chọn nét hoặc mặt để chia khối.');
      const parts=this.solidsOf(scope.own(this.k.split(source,[sheet])),scope);
      if(parts.length<=this.k.subShapeCount(source,'solid'))fail('Nét hoặc mặt chia chưa cắt ngang hết vật thể.');
      if(parts.length>16)fail('Kết quả có quá nhiều phần rời. Hãy dùng nét chia đơn giản hơn.');
      if(Math.abs(parts.reduce((sum,h)=>sum+Math.abs(this.k.getVolume(h)),0)-before)>before*1e-5)fail('Tổng thể tích các phần không khớp vật thể ban đầu.');
      return this.commit(parts.map((handle,i)=>({id:`${params.id}:body:${i}`,handle})),scope,[params.bodyId]);
    });
  }
  // Kéo dài hoặc cắt gọn một mặt phẳng tới mặt đích. Thành bên được kéo theo pháp tuyến của mặt.
  async replaceFace(params:{face:TopoRef;target:TopoRef}):Promise<TopologyMesh>{
    return this.run('thay mặt',scope=>{
      const selected=this.sameBody([params.face],'face'),solid=this.singleSolid(selected.body,scope),face=selected.handles[0],target=this.entity(params.target,'face').handle;
      const own=this.k.surfaceData(face);if(own.kind!=='plane')return fail('Chỉ thay được mặt phẳng. Mặt đích có thể là mặt cong.');
      const n=mul(normalize(tuple(own.normal)),this.k.shapeOrientation(face)==='reversed'?-1:1),reach=2*(this.reachOf(solid)+this.reachOf(target));
      const up=scope.own(this.k.extrude(face,...mul(n,reach))),down=scope.own(this.k.extrude(face,...mul(n,-reach)));
      const data=this.k.surfaceData(target);
      let shape=solid;const volume=(h:ShapeHandle)=>Math.abs(this.k.getVolume(h));
      if(data.kind==='plane'){
        let m=normalize(tuple(data.normal));if(dot(m,n)<0)m=mul(m,-1);
        if(dot(m,n)<.05)fail('Mặt đích gần như vuông góc với mặt cần thay.');
        const at=tuple(this.k.getSurfaceCenterOfMass(target)),above=scope.own(this.k.halfSpace(occt(at),occt(m)));
        const extra=scope.own(this.k.cut(up,above)),waste=scope.own(this.k.common(down,above));
        if(volume(extra)>1e-9)shape=scope.own(this.k.fuse(shape,extra));
        if(volume(waste)>1e-9)shape=scope.own(this.k.cut(shape,waste));
      }else{
        // Mặt cong: lăng trụ dựng từ mặt gốc phải bị mặt đích cắt ngang hết, phần sát mặt gốc là phần thêm vào hoặc bỏ đi.
        const area=this.k.getSurfaceArea(face),centre=tuple(this.k.getSurfaceCenterOfMass(face));
        const near=(prism:ShapeHandle)=>{
          const parts=this.solidsOf(scope.own(this.k.split(prism,[target])),scope);
          // Mặt đích khép kín có thể cắt lăng trụ nhiều lần; lấy phần còn giữ nguyên vẹn mặt gốc.
          return parts.length<2?undefined:parts.find(part=>this.k.getSubShapes(part,'face').map(h=>scope.own(h)).some(h=>
            Math.abs(this.k.getSurfaceArea(h)-area)<area*1e-6&&Math.hypot(...add(tuple(this.k.getSurfaceCenterOfMass(h)),mul(centre,-1)))<1e-5));
        };
        const extra=near(up),waste=extra?undefined:near(down);
        if(!extra&&!waste)fail('Mặt đích cong phải phủ hết mặt cần thay và nằm hẳn về một phía.');
        shape=scope.own(extra?this.k.fuse(shape,extra):this.k.cut(shape,waste!));
      }
      if(shape===solid)fail('Mặt đã nằm trên mặt đích, không có gì thay đổi.');
      if(!this.k.subShapeCount(shape,'solid'))fail('Mặt đích cắt bỏ toàn bộ vật thể.');
      if(this.k.subShapeCount(shape,'solid')!==1||!this.k.isValid(shape))fail('Không tạo được khối kín sau khi thay mặt.');
      return this.commit([{id:selected.id,handle:shape}],scope)[0];
    });
  }
  // Đùn chữ: mỗi vùng giữ đường cong bậc hai của phông và các lỗ bên trong; cả dòng chữ là một vật thể.
  async text(params:Feature<'extrude'>,plane:PlaneFrame,regions:TextRegion[]):Promise<TopologyMesh[]>{
    return this.run('tạo chữ',scope=>{
      finite(params.distanceMm,'Chiều dày chữ');if(Math.abs(params.distanceMm)<1e-6)fail('Chiều dày chữ phải khác 0.');
      const frame=this.frame(plane),at=([u,v]:readonly [number,number])=>occt(add(frame.origin,add(mul(frame.x,u),mul(frame.y,v))));
      const wire=(c:Contour)=>{
        const edges:ShapeHandle[]=[],gap=(a:readonly [number,number],b:readonly [number,number])=>Math.hypot(a[0]-b[0],a[1]-b[1])>1e-7;let from=c.start;
        for(const {to,via} of c.segments){
          if(gap(from,to))edges.push(scope.own(via?this.k.makeBezierEdge([at(from),at(via),at(to)]):this.k.makeLineEdge(at(from),at(to))));
          from=to;
        }
        if(gap(from,c.start))edges.push(scope.own(this.k.makeLineEdge(at(from),at(c.start))));
        return scope.own(this.k.makeWire(edges));
      };
      const solids=regions.map(r=>{
        let face=scope.own(this.k.makeFace(wire(r.outer)));
        if(r.holes.length)face=scope.own(this.k.addHolesInFace(face,r.holes.map(wire)));
        return scope.own(this.k.extrude(face,...mul(frame.z,params.distanceMm)));
      });
      // Các nét không chạm nhau chỉ cần gom lại; chỉ hợp những vùng có hộp bao chồng lên nhau.
      const boxes=regions.map(r=>{const p=regionOutline(r);return [Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))]});
      const groups:number[][]=[];
      boxes.forEach((b,i)=>{
        const hit=groups.filter(g=>g.some(j=>{const c=boxes[j];return b[0]<=c[2]&&c[0]<=b[2]&&b[1]<=c[3]&&c[1]<=b[3]}));
        for(const g of hit)groups.splice(groups.indexOf(g),1);
        groups.push([...hit.flat(),i]);
      });
      const parts=groups.map(g=>g.length===1?solids[g[0]]:scope.own(this.k.fuseAll(g.map(i=>solids[i]))));
      const shape=parts.length===1?parts[0]:scope.own(this.k.makeCompound(parts));
      if(!this.k.subShapeCount(shape,'solid'))fail('Không dựng được khối chữ hợp lệ.');
      return this.modelingResults(params,[shape],scope);
    });
  }
  // Hai đầu của một cạnh: vị trí và hướng đi vào trong cạnh.
  private edgeEnds(handle:ShapeHandle){
    const {first,last}=this.k.curveData(handle);
    return ([[first,1],[last,-1]] as const).map(([t,sign])=>({at:tuple(this.k.curvePointAtParam(handle,t)),into:mul(tuple(this.k.curveTangent(handle,t)),sign)}));
  }
  // Xếp các cạnh thành một chuỗi nối đuôi nhau; báo khi chuỗi bị đứt hoặc rẽ nhánh.
  private orderChain(handles:ShapeHandle[]){
    const list=handles.map(handle=>({handle,ends:this.edgeEnds(handle)}));
    const same=(a:Vec3,b:Vec3)=>Math.hypot(...add(a,mul(b,-1)))<1e-5;
    const degree=(at:Vec3)=>list.reduce((n,e)=>n+e.ends.filter(x=>same(x.at,at)).length,0);
    if(list.some(e=>e.ends.some(x=>degree(x.at)>2)))fail('Các cạnh đã chọn rẽ nhánh, không tạo thành một đường dẫn.');
    const open=list.flatMap(e=>e.ends.map((x,i)=>({e,i}))).find(({e,i})=>degree(e.ends[i].at)===1);
    const start=open??{e:list[0],i:0},ordered=[start.e.handle],rest=new Set(list);rest.delete(start.e);
    let tail=start.e.ends[1-start.i].at;
    while(rest.size){
      const next=[...rest].find(e=>e.ends.some(x=>same(x.at,tail)));
      if(!next)return fail('Chuỗi cạnh bị đứt. Hãy chọn các cạnh nối tiếp nhau.');
      rest.delete(next);ordered.push(next.handle);
      tail=next.ends[same(next.ends[0].at,tail)?1:0].at;
    }
    return {edges:ordered,start:start.e.ends[start.i]};
  }
  // curve: đường dẫn cong trơn (cung qua ba điểm hoặc đường cong qua mọi điểm); edges: đường dẫn là chuỗi cạnh vật thể.
  async sweep(params: Feature<'sweep'>, profile?:Profile, path?:Vec3[], curve?:'arc'|'spline', spineEdges?:TopoRef[]):Promise<TopologyMesh[]>{
    if(!profile||!path)return fail('Hãy chọn biên dạng và đường dẫn.','INVALID_INPUT');
    return this.run('quét theo đường dẫn',scope=>{
      if(profile.holes.length)fail('Hãy chọn biên dạng không có lỗ.');
      let edges:ShapeHandle[],origin:Vec3,direction:Vec3;
      if(spineEdges){
        if(!spineEdges.length||spineEdges.length>64)fail('Cần từ 1 đến 64 cạnh làm đường dẫn.');
        const chain=this.orderChain(this.sameBody(spineEdges,'edge').handles);
        edges=chain.edges;origin=chain.start.at;direction=chain.start.into;
      }else{
        if(path.length<2||path.length>64)fail('Cần đường dẫn từ 2 đến 64 điểm.');
        path.forEach((q,i)=>{vector(q);if(i&&Math.hypot(...add(path[i-1],mul(q,-1)))<1e-6)fail('Hai điểm liên tiếp trên đường dẫn bị trùng.')});
        edges=this.pathEdges(path,curve,scope);
        origin=path[0];
        direction=curve?this.edgeEnds(edges[0])[0].into:add(path[1],mul(path[0],-1));
      }
      const normal=normalize(direction);
      const xAxis:Vec3=Math.abs(normal[0])>.98?[0,1,0]:[1,0,0];
      const wire=this.sectionWire(profile,{origin,normal,xAxis},scope);
      const spine=scope.own(this.k.makeWire(edges));
      const solid=scope.own(this.k.sweep(wire,spine,TransitionMode.RightCorner));
      if(!this.k.subShapeCount(solid,'solid'))fail('Đường dẫn không tạo được khối kín.');
      return this.modelingResults(params,[solid],scope);
    });
  }
  // Quay tạo hình xoắn ốc: biên dạng nằm trên mặt chứa trục, vừa quay vừa tiến một bước mỗi vòng.
  async helix(params:Feature<'revolve'>,plane:PlaneFrame,profile:Profile,pitch:number,turns:number,left:boolean):Promise<TopologyMesh[]>{
    return this.run('quay xoắn ốc',scope=>{
      positive(pitch,'Bước xoắn');positive(turns,'Số vòng');if(turns>60)fail('Số vòng xoắn tối đa là 60.');
      if(profile.holes.length)fail('Hãy chọn biên dạng không có lỗ.');
      const us=profile.oval?[profile.centroid.x-profile.oval.rx]:profile.outer.map(p=>p.x);
      const vs=profile.oval?[profile.centroid.y-profile.oval.ry,profile.centroid.y+profile.oval.ry]:profile.outer.map(p=>p.y);
      if(Math.min(...us)<=1e-6)fail('Biên dạng phải nằm hẳn về phía X dương, không chạm trục quay.');
      if(pitch<=Math.max(...vs)-Math.min(...vs)+1e-6)fail('Bước xoắn phải lớn hơn chiều cao biên dạng để các vòng không chồng lên nhau.');
      const solid=this.helixSolid(this.sectionWire(profile,plane,scope),this.frame(plane),profile.centroid.x,profile.centroid.y,pitch,turns,left,scope);
      return this.modelingResults(params,[solid],scope);
    });
  }
  // Trục xoắn là trục Y của mặt chứa biên dạng. Chiều trái dựng bằng cách lấy đối xứng qua chính mặt đó.
  private helixSolid(section:ShapeHandle,frame:{origin:Vec3;x:Vec3;y:Vec3;z:Vec3},radius:number,start:number,pitch:number,turns:number,left:boolean,scope:Scope){
    // Đường xoắn của nhân xuất phát tại hướng X do nhân tự chọn, nên dựng quanh trục Z chuẩn rồi đưa về đúng hệ trục.
    const raw=scope.own(this.k.makeHelixWire(occt([0,0,0]),occt([0,0,1]),pitch,pitch*turns,radius));
    const o=add(frame.origin,mul(frame.y,start)),side=cross(frame.y,frame.x);
    const spine=scope.own(this.k.transform(raw,[frame.x[0],side[0],frame.y[0],o[0],frame.x[1],side[1],frame.y[1],o[1],frame.x[2],side[2],frame.y[2],o[2]]));
    let solid=scope.own(this.k.sweepOriented(section,spine,SweepMode.FixedUp,occt(frame.y)));
    if(!this.k.subShapeCount(solid,'solid')||!this.k.isValid(solid))fail('Không tạo được khối xoắn kín. Hãy tăng bước hoặc thu nhỏ biên dạng.');
    if(left)solid=scope.own(this.k.mirror(solid,occt(frame.origin),occt(frame.z)));
    return solid;
  }
  // Cắt ren tam giác 60° trên mặt trụ. from, to: khoảng ren dọc trục, dao không cắt ra ngoài khoảng này; inner: ren trong lỗ.
  // Ren bắt đầu và kết thúc đột ngột tại hai mút, chưa có đoạn thoát dao.
  async thread(params:{bodyId:string;axis:{origin:Vec3;direction:Vec3};radius:number;inner:boolean;from:number;to:number;pitch:number;depth:number;left:boolean}):Promise<TopologyMesh>{
    return this.run('tạo ren',scope=>{
      const {pitch,depth,radius,inner}=params;positive(pitch,'Bước ren');positive(depth,'Chiều sâu ren');
      const length=params.to-params.from,turns=length/pitch+2;
      if(!(turns>=2.5))fail('Chiều dài ren phải từ nửa bước trở lên.');
      if(turns>62)fail('Ren tối đa 60 vòng để phù hợp với thiết bị. Hãy tăng bước hoặc giảm chiều dài.');
      const slope=Math.tan(Math.PI/6),clear=pitch*.02,mouth=pitch*7/16,root=mouth-depth*slope;
      if(root<pitch*.02)fail('Ren quá sâu so với bước. Chiều sâu tối đa khoảng 0,72 lần bước.');
      if(!inner&&depth>=radius*.9)fail('Ren quá sâu so với bán kính trụ.');
      const y=normalize(params.axis.direction),x=normalize(Math.abs(y[0])<.9?add([1,0,0],mul(y,-y[0])):add([0,1,0],mul(y,-y[1]))),z=cross(x,y);
      const origin=vector(params.axis.origin),out=inner?1:-1,source=this.body(params.bodyId).handle;
      const before=Math.abs(this.k.getVolume(source)),solids=this.k.subShapeCount(source,'solid');
      // Thể tích rãnh tính theo tiết diện và trọng tâm, dùng để phát hiện phép trừ của nhân trả về kết quả sai.
      const centroid=depth*(mouth+2*root)/(3*(mouth+root)),expected=(mouth+root)*depth*2*Math.PI*(radius+out*centroid)*length/pitch;
      const slab=scope.own(this.k.extrude(scope.own(this.k.makeFace(scope.own(this.k.makeWire([scope.own(this.k.makeCircleEdge(occt(add(origin,mul(y,params.from))),occt(y),radius+depth+pitch))])))),...mul(y,length)));
      for(const angle of [0,1.1,2.3]){
        const u=add(mul(x,Math.cos(angle)),mul(z,Math.sin(angle))),frame={origin,x:u,y,z:cross(u,y)};
        const at=(r:number,h:number)=>occt(add(origin,add(mul(u,radius+r),mul(y,params.from-pitch+h))));
        const corners=[at(-out*clear,-mouth-clear*slope),at(-out*clear,mouth+clear*slope),at(out*depth,root),at(out*depth,-root)];
        const section=scope.own(this.k.makeWire(corners.map((p,i)=>scope.own(this.k.makeLineEdge(p,corners[(i+1)%4])))));
        const tool=scope.own(this.k.common(this.helixSolid(section,frame,radius,params.from-pitch,pitch,turns,params.left,scope),slab));
        const shape=scope.own(this.k.cut(source,tool)),removed=before-Math.abs(this.k.getVolume(shape));
        if(this.k.subShapeCount(shape,'solid')!==solids||!this.k.isValid(shape)||removed<expected*.01)continue;
        // Mặt trụ có rãnh hoặc lỗ cắt ngang thì thể tích lệch công thức, khi đó đối chiếu với phần giao của dao và vật thể.
        if(Math.abs(removed/expected-1)>.03&&Math.abs(Math.abs(this.k.getVolume(scope.own(this.k.common(source,tool))))-removed)>removed*.01)continue;
        return this.commit([{id:params.bodyId,handle:shape}],scope)[0];
      }
      return fail('Không cắt được ren trên mặt trụ này. Hãy đổi bước, chiều sâu hoặc chiều dài ren.');
    });
  }
  async loft(params:Feature<'loft'>, sections?:{plane:PlaneFrame;profile:Profile}[],ruled=false):Promise<TopologyMesh[]>{
    if(!sections||sections.length<2||sections.length>12)return fail('Hãy chọn từ 2 đến 12 mặt cắt.');
    return this.run('chuyển tiếp mặt cắt',scope=>{
      if(params.guideEntityIds.length)fail('Chưa hỗ trợ đường dẫn phụ.','UNSUPPORTED');
      const wires=sections.map(({plane,profile})=>{
        if(profile.holes.length)fail('Hãy chọn biên dạng không có lỗ.');
        return this.sectionWire(profile,plane,scope);
      });
      const solid=scope.own(this.k.loft(wires,true,ruled));
      if(!this.k.subShapeCount(solid,'solid'))fail('Không thể nối các mặt cắt thành khối kín.');
      return this.modelingResults(params,[solid],scope);
    });
  }

  // Nối mặt cắt có dẫn hướng: dọc một đường tâm, hoặc có mép bám một hay hai đường dẫn phụ. Đường dẫn nằm trên mặt XZ.
  async loftRails(params:Feature<'loft'>,list:{z:number;profile:Profile}[],rails:{centre?:Rail;guides?:Rail[]}):Promise<TopologyMesh[]>{
    if(list.length<2||list.length>12)return fail('Hãy chọn từ 2 đến 12 mặt cắt.');
    return this.run('nối mặt cắt theo đường dẫn',scope=>{
      // Lấy mẫu dày trên chính đường cong của nhân; đường gấp khúc không cho mặt trơn nên không nhận.
      const trace=(rail:Rail,count:number)=>{
        if(!rail.curve&&rail.path.length!==2)fail('Đường dẫn cần là cung tròn, đường cong trơn hoặc một đoạn thẳng.');
        const edge=this.pathEdges(rail.path.map(([x,z]):Vec3=>[x,0,z]),rail.curve,scope)[0],{first,last}=this.k.curveData(edge);
        return Array.from({length:count+1},(_,i)=>{const t=first+(last-first)*i/count;return {at:tuple(this.k.curvePointAtParam(edge,t)),dir:normalize(tuple(this.k.curveTangent(edge,t)))}});
      };
      const shapes=matchSections(list.map(s=>s.profile)),wires:ShapeHandle[]=[];
      if(rails.centre){
        const points=trace(rails.centre,400),sums=[0];
        for(let i=1;i<points.length;i++)sums.push(sums[i-1]+Math.hypot(...add(points[i].at,mul(points[i-1].at,-1))));
        const at=list.map((_,i)=>i/(list.length-1));
        for(let i=0;i<=STATIONS;i++){
          const s=i/STATIONS,want=s*sums[400];let j=0;while(j<400&&sums[j]<want-1e-9)j++;
          const p=points[j];
          // Trục Y giữ cố định nên mặt cắt không bị xoắn dọc đường tâm phẳng.
          wires.push(this.sectionWire(toProfile(blend(shapes,at,s),String(i)),{origin:p.at,normal:p.dir,xAxis:cross([0,1,0],p.dir)},scope));
        }
      }else{
        const at=list.map(s=>s.z),from=at[0],to=at[at.length-1];let fit:(z:number)=>ReturnType<typeof blend>;
        try{fit=fitGuides(shapes,at,(rails.guides??[]).map(g=>guideAt(trace(g,400).map(p=>[p.at[0],p.at[2]]),from,to)))}catch(e){return fail(e instanceof Error?e.message:'Đường dẫn phụ không hợp lệ.')}
        for(let i=0;i<=STATIONS;i++){
          const z=from+(to-from)*i/STATIONS;
          wires.push(this.sectionWire(toProfile(fit(z),String(i)),{origin:[0,0,z],normal:[0,0,1],xAxis:[1,0,0]},scope));
        }
      }
      const solid=scope.own(this.k.loft(wires,true,false));
      if(!this.k.subShapeCount(solid,'solid')||!this.k.isValid(solid))fail('Không nối được các mặt cắt theo đường dẫn. Đường dẫn có thể cong quá gấp so với mặt cắt.');
      return this.modelingResults(params,[solid],scope);
    });
  }

  async measureExact(a: TopoRef, b?: TopoRef) {
    return this.run('đo hình học', () => {
      const handle = a.kind === 'body' ? this.body(a.bodyId).handle : this.entity(a).handle;
      if (b) { const other = b.kind === 'body' ? this.body(b.bodyId).handle : this.entity(b).handle; return { distanceMm: this.k.distanceBetween(handle, other) }; }
      if (a.kind === 'body') return { volumeMm3: Math.abs(this.k.getVolume(handle)), areaMm2: this.k.getSurfaceArea(handle) };
      if (a.kind === 'face') { const data = this.k.surfaceData(handle); return { areaMm2: this.k.getSurfaceArea(handle), ...(data.kind === 'cylinder' || data.kind === 'sphere' ? { radiusMm: data.radius } : {}) }; }
      if (a.kind === 'edge') { const data = this.k.curveData(handle); return { lengthMm: this.k.curveLength(handle), ...(data.kind === 'circle' ? { radiusMm: data.radius } : {}) }; }
      return {};
    });
  }
  private capOf(handle:ShapeHandle,origin:Vec3,z:Vec3,scope:Scope):ShapeHandle|undefined{
    const box=this.k.getBoundingBox(handle);
    const corners=[box.xmin,box.xmax].flatMap(x=>[box.ymin,box.ymax].flatMap(y=>[box.zmin,box.zmax].map(v=>[x,y,v] as Vec3)));
    const side=corners.map(p=>dot(add(p,mul(origin,-1)),z));
    if(Math.min(...side)>=-1e-7||Math.max(...side)<=1e-7)return;
    const center=mul(add(corners[0],corners[7]),.5),at=add(center,mul(z,-dot(add(center,mul(origin,-1)),z)));
    const x=normalize(cross(z,Math.abs(z[0])<.9?[1,0,0]:[0,1,0])),y=cross(z,x),r=Math.hypot(...add(corners[7],mul(corners[0],-1)))+1;
    const q=([[-1,-1],[1,-1],[1,1],[-1,1]] as const).map(([u,v])=>add(at,add(mul(x,u*r),mul(y,v*r))));
    const wire=scope.own(this.k.makeWire(q.map((p,i)=>scope.own(this.k.makeLineEdge(occt(p),occt(q[(i+1)%4]))))));
    const cap=scope.own(this.k.common(scope.own(this.k.makeFace(wire)),handle));
    return this.k.subShapeCount(cap,'face')?cap:undefined;
  }
  // Phần vật liệu tại mặt cắt: giao từng khối đặc với mặt phẳng, nên lòng rỗng không bị tô.
  sectionCaps(bodyIds:string[],origin:Vec3,normal:Vec3):{bodyId:string;areaMm2:number;positions:Float32Array;indices:Uint32Array}[]{
    return this.run('tô mặt cắt',scope=>{
      const z=normalize(normal),out:{bodyId:string;areaMm2:number;positions:Float32Array;indices:Uint32Array}[]=[];
      for(const id of bodyIds){
        const cap=this.capOf(this.body(id).handle,origin,z,scope);
        if(!cap)continue;
        const mesh=this.k.meshShape(cap,{linearDeflection:this.limits.linearDeflectionMm,angularDeflection:this.limits.angularDeflectionRad});
        out.push({bodyId:id,areaMm2:this.k.getSurfaceArea(cap),positions:mesh.positions,indices:mesh.indices});
      }
      return out;
    });
  }
  // cut: hình cắt, bỏ phần nằm phía người nhìn vượt quá toạ độ này dọc theo hướng nhìn.
  async projectView2D(bodyIds:string[],direction:Vec3,up:Vec3,cut?:number):Promise<ProjectedDrawing2D>{
    return this.run('chiếu bản vẽ 2D',scope=>{
      const z=normalize(direction),x=normalize(cross(normalize(up),z)),y=cross(z,x);
      let shape:ShapeHandle;
      const cutOutline:ProjectedDrawing2D['visibleSegments']=[];
      if(cut===undefined)shape=this.compound(bodyIds,scope);
      else{
        if(!Number.isFinite(cut))fail('Vị trí đường cắt không hợp lệ.');
        const at=mul(z,cut),half=scope.own(this.k.halfSpace(occt(at),occt(mul(z,-1)))),parts:ShapeHandle[]=[];
        let crossed=false;
        for(const id of bodyIds){
          const {handle}=this.body(id),part=scope.own(this.k.common(handle,half));
          if(this.k.subShapeCount(part,'face'))parts.push(part);
          const cap=this.capOf(handle,at,z,scope);
          if(!cap)continue;
          crossed=true;
          const {points,edgeGroups}=this.k.wireframe(cap,{source:'curve',deflection:.02});
          const flat=(i:number):[number,number]=>{const p:Vec3=[points[i],points[i+1],points[i+2]];return [dot(p,x),dot(p,y)]};
          for(let j=0;j<edgeGroups.length;j+=3)for(let i=edgeGroups[j]+3;i<edgeGroups[j]+edgeGroups[j+1];i+=3)cutOutline.push({from:flat(i-3),to:flat(i)});
        }
        if(!crossed)fail('Đường cắt không đi qua vật liệu. Hãy dời đường cắt.');
        shape=parts.length===1?parts[0]:scope.own(this.k.makeCompound(parts));
      }
      if(this.k.subShapeCount(shape,'edge')>2500)fail('Quá nhiều cạnh để chiếu. Hãy chọn riêng một khối.','MEMORY_LIMIT');
      const groups=this.k.projectEdges(shape,occt([0,0,0]),occt(z),occt(x));
      // Nhóm cạnh rỗng có mã 0. Các nhóm còn lại cần được giải phóng cả khi xử lý lỗi.
      for(const handle of Object.values(groups))if(handle)scope.own(handle);
      const drawing:ProjectedDrawing2D={visibleSegments:[],hiddenSegments:[],boundingBox:{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity}};
      const seen=new Set<string>();
      const bounds=drawing.boundingBox;
      for(const hidden of [false,true]){
        const segments=hidden?drawing.hiddenSegments:drawing.visibleSegments;
        for(const [name,h] of Object.entries(groups)){
          if(!h||name.startsWith('hidden')!==hidden)continue;
          const {points,edgeGroups}=this.k.wireframe(h,{source:'curve',deflection:.02});
          for(let j=0;j<edgeGroups.length;j+=3){
            const start=edgeGroups[j],end=start+edgeGroups[j+1];
            for(let i=start+3;i<end;i+=3){
              const a=points[i-3],b=points[i-2],c=points[i],d=points[i+1];
              if(![a,b,c,d].every(Number.isFinite))fail('Tọa độ hình chiếu không hợp lệ.');
              if(Math.hypot(a-c,b-d)<1e-6)continue;
              const key=(a<c||(a===c&&b<d)?[a,b,c,d]:[c,d,a,b]).map(v=>Math.round(v*1e5)).join(',');
              if(seen.has(key))continue;
              seen.add(key);
              if(seen.size>8000)fail('Hình chiếu vượt 8.000 đoạn. Hãy chọn riêng một khối.','MEMORY_LIMIT');
              segments.push({from:[a,b],to:[c,d]});
              bounds.minX=Math.min(bounds.minX,a,c);bounds.maxX=Math.max(bounds.maxX,a,c);
              bounds.minY=Math.min(bounds.minY,b,d);bounds.maxY=Math.max(bounds.maxY,b,d);
            }
          }
        }
      }
      if(!drawing.visibleSegments.length)fail('Không có đường thấy để lập bản vẽ.');
      drawing.curves=this.drawingCurves(groups as unknown as Record<string,ShapeHandle>,scope);
      if(cut!==undefined)drawing.cutOutline=cutOutline;
      return drawing;
    });
  }

  // Nét chiếu ở dạng giải tích: đường tròn, cung, elip và đường cong trơn giữ nguyên thay vì chia đoạn.
  private drawingCurves(groups:Record<string,ShapeHandle>,scope:Scope):DrawingCurve[]{
    const out:DrawingCurve[]=[],seen=new Set<string>();
    for(const hidden of [false,true])for(const [name,h] of Object.entries(groups)){
      if(!h||name.startsWith('hidden')!==hidden)continue;
      for(const edge of this.k.getSubShapes(h,'edge').map(e=>scope.own(e))){
        const d=this.k.curveData(edge);let curve:DrawingCurve|undefined;
        if(d.kind==='line'){
          const at=(t:number):[number,number]=>[d.point.x+t*d.direction.x,d.point.y+t*d.direction.y];
          curve={hidden,kind:'line',from:at(d.first),to:at(d.last)};
        }else if(d.kind==='circle'||d.kind==='ellipse'){
          // Trục quay xuống dưới thì tham số chạy theo chiều kim đồng hồ: đổi dấu để luôn ngược chiều.
          const down=d.axis.z<0,[start,end]=down?[-d.last,-d.first]:[d.first,d.last],center:[number,number]=[d.center.x,d.center.y];
          if(d.kind==='circle'){const turn=Math.atan2(d.xDirection.y,d.xDirection.x);curve={hidden,kind:'circle',center,radius:d.radius,start:start+turn,end:end+turn}}
          else curve={hidden,kind:'ellipse',center,major:[d.majorDirection.x*d.majorRadius,d.majorDirection.y*d.majorRadius],ratio:d.minorRadius/d.majorRadius,start,end};
        }else if(d.kind==='bspline'&&!d.bspline.periodic){
          const n=d.bspline,ends=[n.knots[0],n.knots[n.knots.length-1]],span=ends[1]-ends[0];
          if(Math.abs(d.first-ends[0])<1e-9*span&&Math.abs(d.last-ends[1])<1e-9*span){
            const poles:[number,number][]=[];for(let i=0;i<n.poles.length;i+=3)poles.push([n.poles[i],n.poles[i+1]]);
            curve={hidden,kind:'spline',degree:n.degree,knots:n.knots.flatMap((k,i)=>Array<number>(n.multiplicities[i]).fill(k)),poles,...(n.rational?{weights:[...n.weights]}:{})};
          }
        }
        if(!curve){
          const {points}=this.k.wireframe(edge,{source:'curve',deflection:.02}),path:[number,number][]=[];
          for(let i=0;i<points.length;i+=3)path.push([points[i],points[i+1]]);
          if(path.length<2)continue;
          curve={hidden,kind:'path',points:path};
        }
        const {hidden:_,...shape}=curve,key=JSON.stringify(shape,(_k,v)=>typeof v==='number'?Math.round(v*1e5)/1e5+0:v);
        if(!seen.has(key)){seen.add(key);out.push(curve)}
      }
    }
    return out;
  }

  private compound(bodyIds: string[], scope: Scope) {
    if (!bodyIds.length) fail('Hãy chọn ít nhất một vật thể để xuất.'); const shapes = bodyIds.map(id => this.body(id).handle); return shapes.length === 1 ? shapes[0] : scope.own(this.k.makeCompound(shapes));
  }
  exportBrepBody(bodyId: string): Uint8Array { return this.run('lưu BREP', () => this.k.toBREPBinary(this.body(bodyId).handle)); }
  async restoreBrepBody(bodyId: string, bytes: Uint8Array): Promise<TopologyMesh> {
    return this.run('khôi phục BREP', scope => { this.checkInput(bytes); const handle = scope.own(this.k.fromBREPBinary(bytes)); return this.commit([{ id: bodyId, handle }], scope)[0]; });
  }
  private checkInput(bytes: Uint8Array) { if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > 32 * 1024 * 1024) fail('Tệp CAD phải có dữ liệu và không quá 32 MB.'); }
  async exportFormat(bodyIds: string[], format: Parameters<BrepKernel['exportFormat']>[1]): Promise<Uint8Array> {
    return this.run('xuất tệp CAD', scope => { if (!['step', 'stl', 'brep'].includes(format)) fail('Định dạng xuất này chưa được hỗ trợ bởi nhân CAD hiện tại.'); const shape = this.compound(bodyIds, scope);
      if (format === 'step') return new TextEncoder().encode(this.k.exportStep(shape, { unit: 'mm', schema: 'AP214' }));
      if (format === 'stl') return this.k.exportStl(shape, this.limits.linearDeflectionMm);
      return this.k.toBREPBinary(shape);
    });
  }
  async importFormat(bytes: Uint8Array, format: Parameters<BrepKernel['importFormat']>[1], prefix?: string): Promise<TopologyMesh[]> {
    return this.run('nhập tệp CAD', scope => { this.checkInput(bytes); if (!['step', 'stl', 'brep'].includes(format)) fail('Định dạng nhập này chưa được hỗ trợ bởi nhân CAD hiện tại.');
      const shape = scope.own(format === 'step' ? this.k.importStep(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) : format === 'stl' ? this.k.importStl(bytes) : this.k.fromBREPBinary(bytes));
      // STL nhập là tập mặt tam giác, không trở lại được bề mặt giải tích ban đầu.
      if (format === 'stl') this.warnings = ['Tệp STL chỉ chứa mặt tam giác; không khôi phục được bề mặt giải tích và lịch sử CAD ban đầu.'];
      const solids = this.k.getSubShapes(shape, 'solid').map(handle => scope.own(handle)); const shapes = solids.length ? solids : [shape];
      return this.commit(shapes.map((handle, index) => ({ id: prefix ? `${prefix}:nhap:${index}` : `nhap-${++this.importSequence}-${index}`, handle })), scope);
    });
  }
}
