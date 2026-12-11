import test from 'node:test';
import assert from 'node:assert/strict';
import { validProject } from '../src/model.ts';
import { createSolidMesh } from '../src/geometry.ts';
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
