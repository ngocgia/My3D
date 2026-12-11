import * as THREE from 'three';
import type { Solid } from './model';

export function createSolidMesh(solid: Solid, selected = false) {
  const geometry = solid.kind === 'box'
    ? new THREE.BoxGeometry(solid.width, solid.height, solid.depth)
    : new THREE.CylinderGeometry(solid.width / 2, solid.width / 2, solid.height, 64);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: selected ? '#63e3cd' : '#8aa9d1', metalness: .15, roughness: .45,
  }));
  mesh.position.set(solid.x, solid.y + solid.height / 2, solid.z);
  mesh.userData.id = solid.id;
  return mesh;
}
