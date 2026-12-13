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
export function viewDirection(view: string) {
  if(view==='bottom')return new THREE.Vector3(0,-1,.001).normalize();
  if(view==='right'||view==='left')return new THREE.Vector3(view==='right'?1:-1,0,0);
  if(view==='back')return new THREE.Vector3(0,0,-1);
  return view === 'top' ? new THREE.Vector3(0, 1, .001).normalize()
    : view === 'front' ? new THREE.Vector3(0, 0, 1)
    : new THREE.Vector3(1, .8, 1).normalize();
}
