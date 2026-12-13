// Tay nắm biến đổi trong vùng vẽ: ba mũi tên dịch theo trục và ba vòng xoay quanh trục.
// Dựng theo tọa độ nhân dựng hình (Z hướng lên); phép tính kéo nằm ở transformMath để kiểm thử được.
import * as THREE from 'three';
import { angleOnPlane, closestOnAxis, snapAngle, wrap, type V3 } from './transformMath.ts';

export type GizmoHandle = { kind: 'move' | 'rotate'; axis: 0 | 1 | 2 };
const COLORS = ['#e5484d', '#30a46c', '#0b6fe0'];
const AXES: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
// Thế giới Three.js (Y lên) sang tọa độ nhân (Z lên) và ngược lại, khớp với lưới xoay -90° quanh X.
export const toKernel = (v: THREE.Vector3): V3 => [v.x, -v.z, v.y];
export const toWorld = ([x, y, z]: V3) => new THREE.Vector3(x, z, -y);

export function createGizmo(parent: THREE.Object3D) {
  const root = new THREE.Group();
  root.rotation.x = -Math.PI / 2; root.visible = false; root.renderOrder = 5;
  parent.add(root);
  const handles: THREE.Mesh[] = [];
  const shown = (color: string) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: .92 });
  const hidden = () => new THREE.MeshBasicMaterial({ visible: false });
  function orient(o: THREE.Object3D, axis: number, ring: boolean) {
    if (ring) { if (axis === 0) o.rotation.y = Math.PI / 2; if (axis === 1) o.rotation.x = Math.PI / 2; }
    else { if (axis === 0) o.rotation.z = -Math.PI / 2; if (axis === 2) o.rotation.x = Math.PI / 2; }
  }
  for (let axis = 0 as 0 | 1 | 2; axis < 3; axis = (axis + 1) as 0 | 1 | 2) {
    const arrow = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .8, 8), shown(COLORS[axis])); shaft.position.y = .4;
    const head = new THREE.Mesh(new THREE.ConeGeometry(.08, .22, 16), shown(COLORS[axis])); head.position.y = .91;
    const grab = new THREE.Mesh(new THREE.CylinderGeometry(.14, .14, 1.05, 8), hidden()); grab.position.y = .55;
    grab.userData.handle = { kind: 'move', axis } satisfies GizmoHandle;
    arrow.add(shaft, head, grab); orient(arrow, axis, false); root.add(arrow); handles.push(grab);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.62, .015, 6, 64), shown(COLORS[axis]));
    const ringGrab = new THREE.Mesh(new THREE.TorusGeometry(.62, .09, 6, 48), hidden());
    ringGrab.userData.handle = { kind: 'rotate', axis } satisfies GizmoHandle;
    orient(ring, axis, true); orient(ringGrab, axis, true); root.add(ring, ringGrab); handles.push(ringGrab);
  }
  root.traverse(o => { o.renderOrder = 5; });
  let center: V3 = [0, 0, 0];
  let drag: { handle: GizmoHandle; start: number; center: V3 } | null = null;
  return {
    root,
    show(at: V3, size: number) { center = at; root.position.copy(toWorld(at)); root.scale.setScalar(size); root.visible = true; },
    hide() { root.visible = false; drag = null; },
    get dragging() { return !!drag; },
    // Bắt đầu kéo nếu tia chạm một tay nắm; trả về tay nắm đó.
    begin(ray: THREE.Ray): GizmoHandle | null {
      if (!root.visible) return null;
      // Bỏ qua tay nắm nhìn thẳng cạnh (vòng nằm nghiêng hẳn, mũi tên chĩa vào mắt): lấy tay nắm gần nhất còn dùng được.
      const rd = toKernel(ray.direction);
      for (const hit of new THREE.Raycaster(ray.origin, ray.direction).intersectObjects(handles, false)) {
        const handle = hit.object.userData.handle as GizmoHandle, along = Math.abs(rd[handle.axis]);
        if (handle.kind === 'rotate' ? along < .2 : along > .97) continue;
        const start = measure(handle, ray, center);
        if (start === null) continue;
        drag = { handle, start, center };
        return handle;
      }
      return null;
    },
    // Lượng dịch (mm) hoặc góc xoay (độ, đã chốt) tính từ lúc bắt đầu kéo.
    move(ray: THREE.Ray): { handle: GizmoHandle; delta: number } | null {
      if (!drag) return null;
      const now = measure(drag.handle, ray, drag.center);
      if (now === null) return null;
      const raw = drag.handle.kind === 'move' ? now - drag.start : wrap(now - drag.start);
      return { handle: drag.handle, delta: drag.handle.kind === 'move' ? Math.round(raw * 100) / 100 : snapAngle(raw) };
    },
    end() { drag = null; },
  };
}
function measure(handle: GizmoHandle, ray: THREE.Ray, center: V3): number | null {
  const ro = toKernel(ray.origin), rd = toKernel(ray.direction), axis = AXES[handle.axis];
  return handle.kind === 'move' ? closestOnAxis(ro, rd, center, axis) : angleOnPlane(ro, rd, center, axis, AXES[(handle.axis + 1) % 3]);
}
