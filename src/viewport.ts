import {createViewCube} from './viewCube';
import {cadView} from './cadView';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Solid } from './model';
import { createSolidMesh, viewDirection } from './geometry';
declare global { interface Window { ReactNativeWebView: { postMessage: (message: string) => void }; } }
const send = (data: object) => window.ReactNativeWebView.postMessage(JSON.stringify(data));
try {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#111d2c');
  const perspective = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, .1, 10000);
  const ortho=new THREE.OrthographicCamera(-1,1,1,-1,.01,10000);
  let camera:THREE.PerspectiveCamera|THREE.OrthographicCamera=perspective;
  function resizeOrtho(distance:number){
    const half=distance*Math.tan(perspective.fov*Math.PI/360);
    ortho.top=half;ortho.bottom=-half;
    ortho.right=half*perspective.aspect;ortho.left=-ortho.right;ortho.updateProjectionMatrix();
  }
  function projection(flat:boolean){
    if(flat===(camera===ortho))return;
    const next=flat?ortho:perspective;
    const delta=camera.position.clone().sub(controls.target);
    if(flat){ortho.zoom=1;resizeOrtho(delta.length())}
    else delta.divideScalar(ortho.zoom);
    next.position.copy(controls.target).add(delta);
    next.quaternion.copy(camera.quaternion);
    camera=next;controls.object=next;controls.update();requestRender();
  }
  camera.position.set(180, 150, 180);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
  document.body.appendChild(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.target.set(0, 15, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x526080, 3));
  const light = new THREE.DirectionalLight(0xffffff, 3); light.position.set(70, 140, 90); scene.add(light);
  const grid = new THREE.GridHelper(1000, 100, 0x52657a, 0x26374a); scene.add(grid);
  const axes=new THREE.AxesHelper(65);scene.add(axes);
  const cube=createViewCube(perspective,fitView);
  const plane=new THREE.GridHelper(4000,400,0xc1cad4,0xd6dde4);
  plane.material.transparent=true;plane.material.opacity=.72;
  plane.visible=false;scene.add(plane);
  const xLine=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-2000,.02,0),new THREE.Vector3(2000,.02,0)]),new THREE.LineBasicMaterial({color:'#dd7376'}));
  const yLine=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,.02,-2000),new THREE.Vector3(0,.02,2000)]),new THREE.LineBasicMaterial({color:'#64aa85'}));
  plane.add(xLine,yLine);
  const group = new THREE.Group(); scene.add(group);
  const meshes = new Map<string, { mesh: ReturnType<typeof createSolidMesh>; shape: string }>();
  let frame: number | null = null; let lost = false; let radius = 100;
  function requestRender() { if (frame === null && !document.hidden && !lost) frame = requestAnimationFrame(render); }
  function render() {
    frame = null;
    if (lost || document.hidden) return;
    const moving = controls.update();
    const distance = camera.position.distanceTo(controls.target);
    camera.near = Math.max(.01, distance / 10000); camera.far = Math.max(1000, distance + radius * 4 + controls.target.length() + 1000); camera.updateProjectionMatrix();
    grid.scale.setScalar(Math.max(1, 10 ** Math.floor(Math.log10(Math.max(1, distance / 200)))));
    plane.scale.copy(grid.scale);
    renderer.render(scene, camera);
    if(camera===ortho)perspective.quaternion.copy(camera.quaternion);
    cube.draw();
    if (moving) requestRender();
  }
  controls.addEventListener('change', requestRender);
  function dispose(mesh: THREE.Object3D) {
    mesh.traverse(o => { const item = o as THREE.Mesh; item.geometry?.dispose(); if (item.material) (Array.isArray(item.material) ? item.material : [item.material]).forEach(material => material.dispose()); });
    group.remove(mesh);
  }
  function update(solids: Solid[], selected: string | null) {
    const ids = new Set(solids.map(s => s.id));
    for (const [id, entry] of meshes) if (!ids.has(id)) { dispose(entry.mesh); meshes.delete(id); }
    solids.forEach(s => {
      const shape = JSON.stringify([s.kind, s.width, s.height, s.depth]);
      let entry = meshes.get(s.id);
      if (entry?.shape !== shape) {
        if (entry) dispose(entry.mesh);
        const mesh = createSolidMesh(s);
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial()));
        entry = { mesh, shape }; meshes.set(s.id, entry); group.add(mesh);
      }
      const mesh = entry!.mesh;
      mesh.position.set(s.x, s.y + s.height / 2, s.z);
      mesh.material.color.set(s.id === selected ? '#63e3cd' : '#8aa9d1');
      (mesh.children[0] as THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>).material.color.set(s.id === selected ? '#d8fff5' : '#33465d');
    });
    const bounds = new THREE.Box3().setFromObject(group);
    radius = bounds.isEmpty() ? 100 : bounds.getBoundingSphere(new THREE.Sphere()).radius;
    requestRender();
  }
  const cad=cadView(group,send,()=>{radius=new THREE.Box3().setFromObject(group).getBoundingSphere(new THREE.Sphere()).radius;requestRender()},dispose);
  const ray = new THREE.Raycaster();
  const pointers = new Map<number, { x: number; y: number }>(); let multiTouch = false;
  // Chế độ chọn vùng: kéo một ngón vẽ khung chọn thay vì xoay mô hình.
  let boxMode=false,box:{id:number;x:number;y:number}|null=null;
  const frameBox=document.createElement('div');
  frameBox.style.cssText='position:absolute;display:none;border:1.5px solid #086dda;background:rgba(8,109,218,.12);pointer-events:none';
  document.body.appendChild(frameBox);
  function drawBox(x:number,y:number){
    if(!box)return;
    frameBox.style.display='block';frameBox.style.borderStyle=x>=box.x?'solid':'dashed';
    frameBox.style.left=Math.min(x,box.x)+'px';frameBox.style.top=Math.min(y,box.y)+'px';
    frameBox.style.width=Math.abs(x-box.x)+'px';frameBox.style.height=Math.abs(y-box.y)+'px';
  }
  // Kéo tay nắm biến đổi: tắt xoay camera trong lúc kéo một ngón.
  let gizmoPointer:number|null=null;
  const rayAt=(e:PointerEvent)=>{ray.setFromCamera(new THREE.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),camera);return ray.ray};
  renderer.domElement.addEventListener('pointerdown', e => {
    if(cad.active&&!boxMode&&!pointers.size&&gizmoPointer===null&&cad.gizmoDown(rayAt(e))){gizmoPointer=e.pointerId;controls.enabled=false;return}
    if(boxMode&&cad.active&&!box&&!pointers.size){box={id:e.pointerId,x:e.clientX,y:e.clientY};return}
    if (!pointers.size) multiTouch = false; pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pointers.size > 1) multiTouch = true; });
  renderer.domElement.addEventListener('pointermove', e => { if(gizmoPointer===e.pointerId){cad.gizmoMove(rayAt(e));return} if(box&&e.pointerId===box.id)drawBox(e.clientX,e.clientY); });
  renderer.domElement.addEventListener('pointerup', e => {
    if(gizmoPointer===e.pointerId){gizmoPointer=null;cad.gizmoUp();controls.enabled=!boxMode;return}
    if(box&&e.pointerId===box.id){
      const start=box;box=null;frameBox.style.display='none';
      if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>8)cad.boxSelect({x0:start.x,y0:start.y,x1:e.clientX,y1:e.clientY},v=>{const p=v.project(camera);return [(p.x+1)/2*innerWidth,(1-p.y)/2*innerHeight]});
      else{ray.setFromCamera(new THREE.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),camera);cad.pick(ray.intersectObjects(group.children.filter(m=>m.visible),false)[0])}
      return;
    }
    const down = pointers.get(e.pointerId); const single = pointers.size === 1 && !multiTouch;
    pointers.delete(e.pointerId); if (!pointers.size) multiTouch = false;
    if (!down || !single || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
    ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
    if(cad.active)return cad.pick(ray.intersectObjects(group.children.filter(m=>m.visible),false).find(hit=>renderer.clippingPlanes.every(p=>p.distanceToPoint(hit.point)>=-1e-6)));
    send({ type: 'select', id: ray.intersectObjects(group.children, false)[0]?.object.userData.id ?? null });
  });
  renderer.domElement.addEventListener('pointercancel', e => { if(gizmoPointer===e.pointerId){gizmoPointer=null;cad.gizmoUp();controls.enabled=!boxMode} pointers.delete(e.pointerId); if (!pointers.size) multiTouch = false; });
  function fitView(view:string){
        const bounds = new THREE.Box3().setFromObject(group);
        const sphere = bounds.getBoundingSphere(new THREE.Sphere());
        if (!bounds.isEmpty()) controls.target.copy(sphere.center);
        const angle = Math.min(perspective.fov * Math.PI / 360, Math.atan(Math.tan(perspective.fov * Math.PI / 360) * perspective.aspect));
        const distance = Math.max(bounds.isEmpty()?240:1, Math.max(0, sphere.radius) / Math.sin(angle) * 1.45);
        if(camera===ortho){ortho.zoom=1;resizeOrtho(distance)}
        const vector = viewDirection(view);
        camera.position.copy(controls.target).addScaledVector(vector, distance); controls.update(); requestRender();
  }
  let sequence = -1;
  function receive(event: MessageEvent) {
    try {
      const msg = JSON.parse(event.data);
      if (typeof msg.seq !== 'number' || msg.seq <= sequence) return; sequence = msg.seq;
      if(msg.type==='studio'){
        scene.background=new THREE.Color('#f3f5f7');grid.visible=axes.visible=false;plane.visible=true;
        cube.show();controls.target.set(0,0,0);fitView('iso');
      }
      if(msg.type==='projection')projection(msg.flat);
      if(msg.type==='section'){
        const normal=[new THREE.Vector3(-1,0,0),new THREE.Vector3(0,0,1),new THREE.Vector3(0,-1,0)][msg.axis];
        const cut=new THREE.Plane(normal,msg.offset);
        renderer.clippingPlanes=msg.enabled?[msg.reverse?cut.negate():cut]:[];
        requestRender();
      }
      if(msg.type==='grid'){plane.visible=msg.visible;requestRender()}
      if(msg.type==='cadBoxMode'){boxMode=!!msg.enabled;controls.enabled=!boxMode;box=null;frameBox.style.display='none'}
      // Chụp ảnh thu nhỏ của dự án: vẽ ngay rồi đọc lại trong cùng lượt, không cần giữ bộ đệm vẽ.
      if(msg.type==='thumbnail'&&!lost){
        if(frame!==null){cancelAnimationFrame(frame);frame=null}
        render();
        const source=renderer.domElement,w=320,h=Math.max(1,Math.round(w*source.height/Math.max(1,source.width)));
        const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
        const context=canvas.getContext('2d');
        if(context){context.drawImage(source,0,0,w,h);send({type:'thumbnail',token:msg.token,data:canvas.toDataURL('image/jpeg',.72)})}
      }
      if(msg.type.startsWith('cad')||msg.type.startsWith('kernel')) void cad.receive(msg);
      if (msg.type === 'update') update(msg.solids, msg.selected);
      if (msg.type === 'view') {
        fitView(msg.view);
      }
    } catch { send({ type: 'error', message: 'Không thể xử lý dữ liệu mô hình.' }); }
  }
  window.addEventListener('message', receive); document.addEventListener('message', receive as EventListener);
  window.addEventListener('resize', () => { perspective.aspect = innerWidth / innerHeight; perspective.updateProjectionMatrix();resizeOrtho(ortho.position.distanceTo(controls.target)||1); renderer.setSize(innerWidth, innerHeight); requestRender(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && frame !== null) { cancelAnimationFrame(frame); frame = null; } else requestRender(); });
  renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; send({ type: 'error', message: 'Đồ họa 3D đang tạm ngừng. Đang chờ thiết bị khôi phục…' }); });
  renderer.domElement.addEventListener('webglcontextrestored', () => { lost = false; requestRender(); send({ type: 'ready' }); });
  requestRender(); send({ type: 'ready' });
} catch { send({ type: 'error', message: 'Thiết bị không khởi tạo được đồ họa 3D. Hãy cập nhật Android System WebView.' }); }
