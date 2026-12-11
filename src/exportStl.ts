import { Group } from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { createSolidMesh } from './geometry.ts';
import type { Solid } from './model';

export function exportStl(solids: Solid[]): Uint8Array {
  const group = new Group();
  const meshes = solids.map(solid => createSolidMesh(solid));
  try {
    group.add(...meshes);
    // Chuyển từ Y hướng lên của không gian dựng hình sang Z hướng lên của bàn in.
    group.rotation.x = Math.PI / 2;
    group.updateMatrixWorld(true);
    const data = new STLExporter().parse(group, { binary: true });
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  } finally {
    meshes.forEach(mesh => { mesh.geometry.dispose(); mesh.material.dispose(); });
  }
}
