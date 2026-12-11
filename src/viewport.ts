import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import type { Solid } from './model';
import { createSolidMesh } from './geometry';
declare global { interface Window { ReactNativeWebView: { postMessage: (message: string) => void }; } }
const send = (data: object) => window.ReactNativeWebView.postMessage(JSON.stringify(data));
try {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#111d2c');
  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 1000000);
  camera.position.set(180, 150, 180);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
  document.body.appendChild(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
  controls.target.set(0, 15, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x526080, 3));
  const light = new THREE.DirectionalLight(0xffffff, 3); light.position.set(70, 140, 90); scene.add(light);
  const grid = new THREE.GridHelper(1000, 100, 0x52657a, 0x26374a); scene.add(grid);
  scene.add(new THREE.AxesHelper(65));
  const group = new THREE.Group(); scene.add(group);
  function dispose() {
    group.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach(v => v.dispose()); });
    group.clear();
  }
  function update(solids: Solid[], selected: string | null) {
    dispose();
    solids.forEach(s => {
      const mesh = createSolidMesh(s, s.id === selected);
      const geometry = mesh.geometry;
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: s.id === selected ? '#d8fff5' : '#33465d' })); mesh.add(edge); group.add(mesh);
    });
  }
  const ray = new THREE.Raycaster(); let down = { x: 0, y: 0 }; let touches = 0; let multiTouch = false;
  renderer.domElement.addEventListener('pointerdown', e => { if (!touches) multiTouch = false; touches++; if (touches > 1) multiTouch = true; down = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', e => {
    const single = touches === 1 && !multiTouch; touches = Math.max(0, touches - 1);
    if (!single || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
    ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
    send({ type: 'select', id: ray.intersectObjects(group.children, false)[0]?.object.userData.id ?? null });
  });
  renderer.domElement.addEventListener('pointercancel', () => { touches = 0; });
  const receive = (event: MessageEvent) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.type === 'update') update(msg.solids, msg.selected);
      if (msg.type === 'view') {
        const bounds = new THREE.Box3().setFromObject(group);
        const sphere = bounds.getBoundingSphere(new THREE.Sphere());
        if (!bounds.isEmpty()) controls.target.copy(sphere.center);
        const angle = Math.min(camera.fov * Math.PI / 360, Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect));
        const distance = Math.max(120, sphere.radius / Math.sin(angle) * 1.2);
        const vector = msg.view === 'top' ? new THREE.Vector3(.001, 1, 0) : msg.view === 'front' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, .8, 1).normalize();
        camera.position.copy(controls.target).addScaledVector(vector, distance); controls.update();
      }
      if (msg.type === 'export') { group.updateMatrixWorld(true); send({ type: 'stl', text: new STLExporter().parse(group) }); }
    } catch { send({ type: 'error', message: 'Không thể xử lý dữ liệu mô hình.' }); }
  };
  window.addEventListener('message', receive); document.addEventListener('message', receive as EventListener);
  window.addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
  send({ type: 'ready' });
} catch { send({ type: 'error', message: 'Thiết bị không khởi tạo được đồ họa 3D. Hãy cập nhật Android System WebView.' }); }
