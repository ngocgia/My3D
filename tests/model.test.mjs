import test from 'node:test';
import assert from 'node:assert/strict';
import { validProject, sanitizeProject } from '../src/model.ts';
import { createSolidMesh, viewDirection } from '../src/geometry.ts';
import { exportStl } from '../src/exportStl.ts';
import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
const solid = { id: 'a', name: 'Khối hộp', kind: 'box', width: 20, height: 30, depth: 40, x: 10, y: 5, z: -10 };
const project = { version: 1, name: 'Kiểm thử', solids: [solid] };
test('Dữ liệu dự án được khôi phục đúng sau khi lưu JSON', () => {
  assert.ok(validProject(JSON.parse(JSON.stringify(project))));
  for (const value of [null, {}, { ...project, version: 2 }, { ...project, solids: [null] }, { ...project, solids: [solid, solid] }]) assert.equal(validProject(value), false);
  for (const change of [{ width: 0 }, { height: -1 }, { x: Infinity }, { depth: NaN }, { kind: 'sphere' }, { z: 100001 }]) assert.equal(validProject({ ...project, solids: [{ ...solid, ...change }] }), false);
});
test('Chuẩn hóa dự án loại bỏ trường thừa và từ chối tên rỗng, ID quá dài', () => {
  const clean = sanitizeProject({ ...project, extra: 'Dữ liệu thừa', solids: [{ ...solid, extra: 'Dữ liệu thừa' }] });
  assert.deepEqual(clean, project);
  for (const change of [{ id: ' ' }, { id: 'x'.repeat(129) }, { name: '' }]) assert.equal(sanitizeProject({ ...project, solids: [{ ...solid, ...change }] }), null);
  assert.equal(sanitizeProject({ ...project, name: '  ' }), null);
});
test('STL nhị phân xuất nhiều khối theo Z hướng lên và giữ đúng số tam giác', () => {
  const cylinder = { ...solid, id: 'b', kind: 'cylinder', width: 24, height: 50, x: 60, y: 0, z: 0 };
  const bytes = exportStl([solid, cylinder]);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  assert.equal(new DataView(buffer).getUint32(80, true), 268);
  assert.equal(bytes.byteLength, 84 + 268 * 50);
  const geometry = new STLLoader().parse(buffer); geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.z - 50) < .0001);
  assert.ok(Math.abs(size.x - 72) < .0001);
  geometry.dispose();
});
test('Xuất 500 khối trụ bằng STL nhị phân nằm trong 7 MB', () => {
  const solids = Array.from({ length: 500 }, (_, i) => ({ ...solid, id: String(i), kind: 'cylinder', x: i * 30 }));
  const bytes = exportStl(solids);
  assert.equal(bytes.byteLength, 84 + 500 * 256 * 50);
  assert.ok(bytes.byteLength < 7_000_000);
});
test('Góc nhìn mặt trên và mặt trước giữ trục X hướng sang phải', () => {
  for (const view of ['top', 'front']) {
    const camera = new THREE.PerspectiveCamera(); camera.position.copy(viewDirection(view)); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    assert.ok(right.dot(new THREE.Vector3(1, 0, 0)) > .999);
  }
});
test('STL giữ kích thước và tọa độ của khối hộp theo milimét', () => {
  const mesh = createSolidMesh(solid);
  mesh.updateMatrixWorld(true);
  const stl = new STLExporter().parse(mesh);
  const geometry = new STLLoader().parse(stl);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  assert.deepEqual(box.min.toArray(), [0, 5, -30]);
  assert.deepEqual(box.max.toArray(), [20, 35, 10]);
  assert.equal(geometry.attributes.position.count, 36);
  geometry.dispose(); mesh.geometry.dispose(); mesh.material.dispose();
});
test('STL của khối trụ giữ đường kính và chiều cao', () => {
  const mesh = createSolidMesh({ ...solid, kind: 'cylinder', width: 24, height: 50, x: 0, y: 0, z: 0 });
  mesh.updateMatrixWorld(true);
  const result = new STLLoader().parse(new STLExporter().parse(mesh));
  result.computeBoundingBox();
  assert.deepEqual(result.boundingBox.min.toArray(), [-12, 0, -12]);
  assert.deepEqual(result.boundingBox.max.toArray(), [12, 50, 12]);
  result.dispose(); mesh.geometry.dispose(); mesh.material.dispose();
});
