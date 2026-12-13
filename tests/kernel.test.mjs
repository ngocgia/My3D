import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { OcctAdapter, KernelError } from '../src/kernel/OcctAdapter.ts';

let adapter;
let wasm;
const near = (actual, expected, tolerance = 1e-5) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} khác ${expected}`);
const vecNear = (actual, expected) => expected.forEach((v, i) => near(actual[i], v));
const base = (id, type) => ({ id, type, name: id, suppressed: false });
const primitive = (id = 'hop', overrides = {}) => ({ ...base(`tao-${id}`, 'primitive'), kind: 'box', width: 20, depth: 20, height: 20, position: [0, 0, 0], rotationDeg: [0, 0, 0], outputBodyId: id, ...overrides });
const ref = (mesh, kind, index = 0) => ({ bodyId: mesh.bodyId, kind, entityId: kind === 'face' ? mesh.faces[index].faceId : mesh.edges[index].edgeId });
const xy = { origin: [0, 0, 0], normal: [0, 0, 1], xAxis: [1, 0, 0] };
const rectangle = (id, x0, y0, x1, y1, holes = []) => ({ id, outer: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], holes, areaMm2: (x1-x0)*(y1-y0), centroid: { x: (x1+x0)/2, y: (y1+y0)/2 }, sourceEntityIds: [] });
const extrusion = (id = 'dun', overrides = {}) => ({ ...base(id, 'extrude'), sketchFeatureId: 'phac', profileIds: ['bien'], distanceMm: 10, symmetric: false, draftAngleDeg: 0, mode: 'new', targetBodyIds: [], ...overrides });

before(async () => {
  const bytes = await readFile(new URL(import.meta.resolve('occt-wasm/dist/occt-wasm.wasm')));
  wasm = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  adapter = new OcctAdapter({ wasm });
  await Promise.all([adapter.initialize(), adapter.initialize()]);
});
beforeEach(() => adapter.disposeAll());
after(() => adapter.dispose());

test('Khối B-rep có vị trí tâm XY/đáy Z, thể tích và tô-pô đúng', async () => {
  const box = await adapter.createPrimitive(primitive('hop', { width: 20, depth: 10, height: 5, position: [10, 20, 30] }));
  vecNear(box.boundingBox.min, [0, 15, 30]); vecNear(box.boundingBox.max, [20, 25, 35]);
  near(box.volumeMm3, 1000); near(box.surfaceAreaMm2, 700);
  assert.equal(box.faces.length, 6); assert.equal(box.edges.length, 12); assert.equal(box.vertices.length, 8);
  assert.equal(box.faces.reduce((sum, f) => sum + f.triangleCount, 0), box.indices.length / 3);
  assert.ok(box.edges.every(edge => edge.points.length === 6 && edge.lengthMm > 0));
  assert.equal(adapter.getStats().handleCount, 27);
  const cylinder = await adapter.createPrimitive(primitive('tru', { kind: 'cylinder', width: 10, height: 20, position: [30, 0, 4] }));
  near(cylinder.volumeMm3, Math.PI * 25 * 20);
  vecNear(cylinder.boundingBox.min, [25, -5, 4]); vecNear(cylinder.boundingBox.max, [35, 5, 24]);
  assert.ok(cylinder.faces.some(face => face.surfaceType === 'cylinder' && face.radiusMm === 5));
  assert.equal(adapter.capabilities.exactBrep, true);
});

test('Boolean cắt trụ khỏi hộp giữ thể tích giải tích và giải phóng công cụ', async () => {
  await adapter.createPrimitive(primitive());
  await adapter.createPrimitive(primitive('tru', { kind: 'cylinder', width: 10, height: 30, position: [0, 0, -5] }));
  const [cut] = await adapter.booleanOp({ ...base('cat', 'boolean'), operation: 'subtract', targetBodyId: 'hop', toolBodyIds: ['tru'], keepOriginals: false });
  near(cut.volumeMm3, 8000 - Math.PI * 25 * 20);
  assert.equal(adapter.getStats().bodyCount, 1);
  assert.throws(() => adapter.getBodyMesh('tru'), /Không tìm thấy/);
});

test('Boolean hợp và giao giữ vật thể gốc khi được yêu cầu', async () => {
  await adapter.createPrimitive(primitive('a'));
  await adapter.createPrimitive(primitive('b', { position: [10, 0, 0] }));
  const [union] = await adapter.booleanOp({ ...base('hop', 'boolean'), operation: 'union', targetBodyId: 'a', toolBodyIds: ['b'], keepOriginals: true });
  near(union.volumeMm3, 12000); assert.equal(adapter.getStats().bodyCount, 3);
  const [intersection] = await adapter.booleanOp({ ...base('giao', 'boolean'), operation: 'intersect', targetBodyId: 'a', toolBodyIds: ['b'], keepOriginals: true });
  near(intersection.volumeMm3, 4000);
});

test('Bo và vát cạnh dùng tô-pô thật, tham chiếu phiên bản cũ bị từ chối', async () => {
  const box = await adapter.createPrimitive(primitive()); const oldRef = ref(box, 'edge');
  const fillet = await adapter.fillet({ ...base('bo', 'fillet'), edges: [oldRef], radiusMm: 1 });
  assert.ok(fillet.volumeMm3 < 8000 && fillet.volumeMm3 > 7900);
  assert.ok(fillet.revision > box.revision);
  const before = adapter.getStats().handleCount;
  await assert.rejects(adapter.fillet({ ...base('bo-cu', 'fillet'), edges: [oldRef], radiusMm: 1 }), error => error instanceof KernelError && error.code === 'STALE_REFERENCE');
  assert.equal(adapter.getStats().handleCount, before);
  const other = await adapter.createPrimitive(primitive('vat'));
  const chamfer = await adapter.chamfer({ ...base('vat', 'chamfer'), edges: [ref(other, 'edge')], distanceMm: 1 });
  near(chamfer.volumeMm3, 7990);
});

test('Đùn đa giác có lỗ trên mặt phẳng định hướng giữ đúng thể tích và tọa độ', async () => {
  const hole = rectangle('lo', -2, -2, 2, 2).outer;
  const profile = rectangle('bien', -10, -10, 10, 10, [hole]);
  const plane = { origin: [10, 20, 30], normal: [0, 1, 0], xAxis: [1, 0, 0] };
  const [shape] = await adapter.extrude(plane, [profile], extrusion('dun-lo', { distanceMm: 5 }));
  near(shape.volumeMm3, (400 - 16) * 5);
  vecNear(shape.boundingBox.min, [0, 20, 20]); vecNear(shape.boundingBox.max, [20, 25, 40]);
  assert.equal(adapter.getStats().profileBoundaryMode, 'polygonal-and-analytic'); assert.ok(adapter.getStats().warnings.length);
});

test('Đùn đối xứng và hai phía tuân thủ khoảng cách', async () => {
  const profile = rectangle('bien', -5, -5, 5, 5);
  const [symmetric] = await adapter.extrude(xy, [profile], extrusion('doi-xung', { symmetric: true }));
  near(symmetric.boundingBox.min[2], -5); near(symmetric.boundingBox.max[2], 5); near(symmetric.volumeMm3, 1000);
  const [twoSides] = await adapter.extrude(xy, [profile], extrusion('hai-phia', { distanceMm: 5, secondDistanceMm: 3 }));
  near(twoSides.boundingBox.min[2], -3); near(twoSides.boundingBox.max[2], 5); near(twoSides.volumeMm3, 800);
});

test('Quay biên dạng chữ nhật quanh trục tạo vành trụ có thể tích đúng', async () => {
  const profile = rectangle('bien', 5, 0, 10, 20);
  const plane = { origin: [0, 0, 0], normal: [0, -1, 0], xAxis: [1, 0, 0] };
  const [shape] = await adapter.revolve(plane, [profile], { ...base('quay', 'revolve'), sketchFeatureId: 'phac', profileIds: ['bien'], axisOrigin: [0, 0, 0], axisDirection: [0, 0, 1], angleDeg: 360, mode: 'new', targetBodyIds: [] });
  near(shape.volumeMm3, Math.PI * (100 - 25) * 20, 1e-4);
});

test('Tạo vỏ rỗng theo mặt mở giữ độ dày thật', async () => {
  const box = await adapter.createPrimitive(primitive());
  const top = box.faces.find(face => face.planeFrame?.normal[2] > .9);
  assert.ok(top);
  const shell = await adapter.shell({ ...base('vo', 'shell'), bodyId: box.bodyId, openFaces: [{ bodyId: box.bodyId, kind: 'face', entityId: top.faceId }], thicknessMm: 2, outward: false });
  near(shell.volumeMm3, 8000 - 16 * 16 * 18, 1e-4);
});

test('Biến đổi và đối xứng giữ khối B-rep thay vì biến dạng lưới', async () => {
  await adapter.createPrimitive(primitive('nguon', { width: 20, depth: 10, height: 5 }));
  const [transformed] = await adapter.transform({ ...base('bien-doi', 'transform'), bodyIds: ['nguon'], translationMm: [30, 0, 0], rotationDeg: [0, 0, 90], pivotMm: [0, 0, 0], scaleFactor: 2, copy: true });
  near(transformed.volumeMm3, 8000); vecNear(transformed.boundingBox.min, [20, -20, 0]); vecNear(transformed.boundingBox.max, [40, 20, 10]);
  const [mirrored] = await adapter.mirror({ ...base('doi-xung', 'mirror'), bodyIds: [transformed.bodyId], plane: { origin: [0,0,0], normal: [1,0,0], xAxis: [0,1,0] }, mergeResult: false });
  near(mirrored.volumeMm3, 8000); vecNear(mirrored.boundingBox.min, [-40,-20,0]); vecNear(mirrored.boundingBox.max, [-20,20,10]);
});

test('Dãy tuyến tính và vòng tròn không tạo bản trùng tại 360 độ', async () => {
  await adapter.createPrimitive(primitive('nguon', { width: 10, height: 10, depth: 10, position: [20,0,0] }));
  const linear = await adapter.patternLinear({ ...base('day', 'patternLinear'), bodyIds: ['nguon'], direction: [1,0,0], count: 3, spacingMm: 30 });
  assert.equal(linear.length, 2); near(linear[1].boundingBox.min[0], 75);
  const circular = await adapter.patternCircular({ ...base('vong', 'patternCircular'), bodyIds: ['nguon'], axisOrigin: [0,0,0], axisDirection: [0,0,1], count: 4, totalAngleDeg: 360 });
  assert.equal(circular.length, 3);
  const centers = circular.map(mesh => mesh.boundingBox.min.map((v,i) => Math.round((v + mesh.boundingBox.max[i]) / 2)));
  assert.deepEqual(centers.map(v => v.map(n => Object.is(n,-0)?0:n)), [[0,20,5],[-20,0,5],[0,-20,5]]);
});

test('Dịch mặt, tạo dốc và tách khối tạo kết quả hợp lệ', async () => {
  let box = await adapter.createPrimitive(primitive());
  let top = box.faces.find(face => face.planeFrame?.normal[2] > .9);
  box = await adapter.offsetFace({ ...base('dich', 'offsetFace'), faces: [{bodyId:box.bodyId,kind:'face',entityId:top.faceId}], distanceMm: 2 });
  near(box.volumeMm3, 8800);
  const side = box.faces.find(face => face.planeFrame?.normal[0] > .9);
  const drafted = await adapter.draft({ ...base('doc','draft'), faces:[{bodyId:box.bodyId,kind:'face',entityId:side.faceId}], pullDirection:[0,0,1], neutralOrigin:[0,0,0], angleDeg:3 });
  assert.ok(drafted.volumeMm3 > 0 && Math.abs(drafted.volumeMm3 - 8800) > 1);
  const split = await adapter.splitBody({ ...base('tach','splitBody'), bodyId:box.bodyId, plane:{...xy,origin:[0,0,11]},keepBoth:true });
  assert.equal(split.length,2); near(split.reduce((s,m)=>s+m.volumeMm3,0),drafted.volumeMm3,1e-3);
});

test('STEP, BREP và STL xuất/nhập thật; BREP khôi phục đúng bodyId', async () => {
  const box = await adapter.createPrimitive(primitive());
  const before = adapter.getStats().handleCount;
  const step = await adapter.exportFormat([box.bodyId], 'step');
  assert.match(new TextDecoder().decode(step), /ISO-10303-21/);
  assert.equal(adapter.getStats().handleCount, before);
  const [roundtrip] = await adapter.importFormat(step,'step'); near(roundtrip.volumeMm3,8000);
  const brep = adapter.exportBrepBody(box.bodyId); const restored = await adapter.restoreBrepBody('ma-on-dinh',brep); assert.equal(restored.bodyId,'ma-on-dinh'); near(restored.volumeMm3,8000);
  const [brepImported] = await adapter.importFormat(await adapter.exportFormat([box.bodyId],'brep'),'brep'); near(brepImported.volumeMm3,8000);
  const stl = await adapter.exportFormat([box.bodyId],'stl'); assert.equal(new DataView(stl.buffer,stl.byteOffset,stl.byteLength).getUint32(80,true),12);
  const [stlImported] = await adapter.importFormat(stl,'stl'); near(stlImported.boundingBox.max[2],20);
});

test('Giải phóng tô-pô cũ và handle tạm cả khi thao tác thất bại', async () => {
  let box = await adapter.createPrimitive(primitive());
  for (let i=0;i<5;i++) [box] = await adapter.transform({...base(`di-${i}`,'transform'),bodyIds:[box.bodyId],translationMm:[1,0,0],rotationDeg:[0,0,0],pivotMm:[0,0,0],scaleFactor:1,copy:false});
  assert.equal(adapter.getStats().handleCount,27);
  const before=adapter.getStats().handleCount;
  await assert.rejects(adapter.fillet({...base('bo-lon','fillet'),edges:[ref(box,'edge')],radiusMm:1000}), error=>error instanceof KernelError && error.code==='GEOMETRY_FAILED');
  assert.equal(adapter.getStats().handleCount,before); near(adapter.getBodyMesh(box.bodyId).volumeMm3,8000);
  adapter.disposeAll(); assert.equal(adapter.getStats().handleCount,0); assert.equal(adapter.getStats().bodyCount,0);
});

test('Giới hạn hiển thị không làm commit dở dang và không quảng cáo tính năng giả', async () => {
  const limited = new OcctAdapter({wasm,maxTrianglesPerBody:1});
  try { await limited.initialize(); await assert.rejects(limited.createPrimitive(primitive()), error=>error instanceof KernelError && error.code==='MEMORY_LIMIT'); assert.equal(limited.getStats().handleCount,0); assert.equal(limited.getStats().bodyCount,0); }
  finally { limited.dispose(); }
  await assert.rejects(adapter.sweep({}),error=>error.code==='INVALID_INPUT');
  assert.equal(adapter.capabilities.supportedFeatures.includes('sweep'),true);
  assert.equal(adapter.capabilities.supportedImports.includes('iges'),false);
});
