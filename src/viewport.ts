import {createViewCube,orbitOffset} from './viewCube';
import {cadView} from './cadView';
import {createGestureTracker,LONG_MS,type PointerSample} from './gestures';
import {shortcutOf} from './shortcuts';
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
  const cube=createViewCube(perspective,fitView,(dx,dy)=>{
    const o=camera.position.clone().sub(controls.target).toArray() as [number,number,number];
    camera.position.copy(controls.target).add(new THREE.Vector3(...orbitOffset(o,dx,dy)));
    camera.lookAt(controls.target);controls.update();requestRender();
  });
  const plane=new THREE.GridHelper(4000,400,0xc1cad4,0xd6dde4);
  plane.material.transparent=true;plane.material.opacity=.72;
  plane.visible=false;scene.add(plane);
  // Chủ đề sáng tối: đổi nền và tô lại lưới (mỗi đường lưới gồm 4 đỉnh, đường giữa dùng màu chính).
  let sceneColor='#f3f5f7';
  function applyTheme(bg:string,major:string,minor:string){
    sceneColor=bg;if(plane.visible||!grid.visible)scene.background=new THREE.Color(bg);
    const col=plane.geometry.getAttribute('color') as THREE.BufferAttribute,a=new THREE.Color(major),b=new THREE.Color(minor),lines=col.count/4;
    for(let i=0;i<lines;i++){const c=i===Math.floor(lines/2)?a:b;for(let k=0;k<4;k++)col.setXYZ(4*i+k,c.r,c.g,c.b)}
    col.needsUpdate=true;requestRender();
  }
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
    cad.drawLabels(camera,innerWidth,innerHeight);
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
  // Chế độ chọn vùng: kéo một ngón vẽ khung chọn thay vì xoay mô hình.
  let boxMode=false,box:{id:number;x:number;y:number}|null=null;
  // penOnly: ngón tay chỉ xoay, thu phóng; chọn bằng bút.
  let penOnly=false;
  const frameBox=document.createElement('div');
  frameBox.style.cssText='position:absolute;display:none;border:1.5px solid #086dda;background:rgba(8,109,218,.12);pointer-events:none';
  document.body.appendChild(frameBox);
  function drawBox(x:number,y:number){
    if(!box)return;
    frameBox.style.display='block';frameBox.style.borderStyle=x>=box.x?'solid':'dashed';
    frameBox.style.left=Math.min(x,box.x)+'px';frameBox.style.top=Math.min(y,box.y)+'px';
    frameBox.style.width=Math.abs(x-box.x)+'px';frameBox.style.height=Math.abs(y-box.y)+'px';
  }
  // Cử chỉ: chạm, chạm hai lần, nhấn giữ; bút chọn và quét vùng, ngón tay xoay; bỏ qua lòng bàn tay khi đang dùng bút.
  const gestures=createGestureTracker();
  let gizmoPointer:number|null=null,longTimer:ReturnType<typeof setTimeout>|null=null;
  const syncControls=()=>{controls.enabled=!boxMode&&gizmoPointer===null&&!box&&!gestures.penDown};
  const stopLong=()=>{if(longTimer!==null){clearTimeout(longTimer);longTimer=null}};
  const onCanvas=(e:Event)=>e.target===renderer.domElement;
  const sample=(e:PointerEvent):PointerSample=>({id:e.pointerId,kind:e.pointerType==='pen'?'pen':e.pointerType==='mouse'?'mouse':'touch',x:e.clientX,y:e.clientY,t:e.timeStamp,w:e.width,h:e.height});
  const block=(e:PointerEvent)=>{e.stopImmediatePropagation();e.preventDefault()};
  const rayXY=(x:number,y:number)=>{ray.setFromCamera(new THREE.Vector2(x/innerWidth*2-1,1-y/innerHeight*2),camera);return ray.ray};
  const rayAt=(e:PointerEvent)=>rayXY(e.clientX,e.clientY);
  const hitAt=(x:number,y:number)=>{rayXY(x,y);return ray.intersectObjects(group.children.filter(m=>m.visible),false).find(hit=>renderer.clippingPlanes.every(p=>p.distanceToPoint(hit.point)>=-1e-6))};
  // Bắt sự kiện ở pha bắt giữ của cửa sổ để quyết định trước bộ điều khiển xoay.
  addEventListener('pointerdown',e=>{
    if(!onCanvas(e))return;
    const p=sample(e);
    if(gestures.down(p).reject)return block(e);
    stopLong();syncControls();
    if(cad.active&&gestures.count===1&&gizmoPointer===null&&cad.gizmoDown(rayAt(e))){gizmoPointer=e.pointerId;syncControls();return block(e)}
    if(cad.active&&gestures.count===1&&!box&&(boxMode||p.kind==='pen')){box={id:e.pointerId,x:e.clientX,y:e.clientY};syncControls();return block(e)}
    if(cad.active&&gestures.count===1)longTimer=setTimeout(()=>{
      longTimer=null;const s=gestures.longPress(performance.now());
      if(s){controls.enabled=false;cad.context(hitAt(s.x,s.y),s.x,s.y);syncControls()}
    },LONG_MS);
  },true);
  addEventListener('pointermove',e=>{
    if(!onCanvas(e)&&gizmoPointer!==e.pointerId&&box?.id!==e.pointerId)return;
    const r=gestures.move(sample(e));
    if(r.reject)return block(e);
    if(r.moved)stopLong();
    if(gizmoPointer===e.pointerId){cad.gizmoMove(rayAt(e));return block(e)}
    if(box&&e.pointerId===box.id){drawBox(e.clientX,e.clientY);return block(e)}
  },true);
  function release(e:PointerEvent,cancelled:boolean){
    stopLong();
    if(gizmoPointer===e.pointerId){gestures.cancel(e.pointerId);gizmoPointer=null;cad.gizmoUp();syncControls();return block(e)}
    if(box&&e.pointerId===box.id){
      const start=box;box=null;frameBox.style.display='none';
      const r=cancelled?(gestures.cancel(e.pointerId),null):gestures.up(sample(e));syncControls();
      if(!r||r.reject)return block(e);
      if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>8)cad.boxSelect({x0:start.x,y0:start.y,x1:e.clientX,y1:e.clientY},v=>{const q=v.project(camera);return [(q.x+1)/2*innerWidth,(1-q.y)/2*innerHeight]});
      else if(r.gesture==='doubleTap')cad.pickBody(hitAt(e.clientX,e.clientY));
      else cad.pick(hitAt(e.clientX,e.clientY));
      return block(e);
    }
    if(cancelled){gestures.cancel(e.pointerId);syncControls();return}
    const r=gestures.up(sample(e));syncControls();
    if(r.reject){if(!r.passThrough)block(e);return}
    if(r.gesture==='none'||(penOnly&&r.kind==='touch'))return;
    if(cad.active){if(r.gesture==='doubleTap')cad.pickBody(hitAt(e.clientX,e.clientY));else cad.pick(hitAt(e.clientX,e.clientY));return}
    rayXY(e.clientX,e.clientY);
    send({ type: 'select', id: ray.intersectObjects(group.children, false)[0]?.object.userData.id ?? null });
  }
  addEventListener('pointerup',e=>{if(onCanvas(e)||gizmoPointer===e.pointerId||box?.id===e.pointerId||gestures.isRejected(e.pointerId))release(e,false)},true);
  addEventListener('pointercancel',e=>release(e,true),true);
  // Phím tắt: bỏ qua khi đang gõ trong ô nhập của trang.
  addEventListener('keydown',e=>{
    const t=e.target as HTMLElement|null,typing=!!t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const action=shortcutOf({key:e.key,ctrl:e.ctrlKey||e.metaKey,shift:e.shiftKey,alt:e.altKey,typing});
    if(action){e.preventDefault();send({type:'shortcut',action})}
  });
  // Phóng vừa: theo các khối nêu tên nếu có (bỏ qua khối ở xa), không thì cả cảnh.
  function fitView(view:string,ids?:string[],guide?:string){
        let bounds = guide?cad.guideBounds(guide):ids?.length?cad.boundsOf(ids):new THREE.Box3();
        if(bounds.isEmpty())bounds=new THREE.Box3().setFromObject(group);
        const sphere = bounds.getBoundingSphere(new THREE.Sphere());
        if (!bounds.isEmpty()) controls.target.copy(sphere.center);
        const angle = Math.min(perspective.fov * Math.PI / 360, Math.atan(Math.tan(perspective.fov * Math.PI / 360) * perspective.aspect));
        const distance = Math.max(bounds.isEmpty()?240:1, Math.max(0, sphere.radius) / Math.sin(angle) * 1.45);
        if(camera===ortho){ortho.zoom=1;resizeOrtho(distance)}
        // 'keep': giữ hướng nhìn hiện tại, chỉ dời và đổi khoảng cách.
        const vector = view==='keep'?camera.position.clone().sub(controls.target).normalize():viewDirection(view);
        if(view==='keep'&&bounds.isEmpty()===false)controls.target.copy(bounds.getBoundingSphere(new THREE.Sphere()).center);
        camera.position.copy(controls.target).addScaledVector(vector, distance); controls.update(); requestRender();
  }
  let sequence = -1;
  function receive(event: MessageEvent) {
    try {
      const msg = JSON.parse(event.data);
      if (typeof msg.seq !== 'number' || msg.seq <= sequence) return; sequence = msg.seq;
      if(msg.type==='studio'){
        scene.background=new THREE.Color(sceneColor);grid.visible=axes.visible=false;plane.visible=true;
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
      if(msg.type==='theme'&&[msg.scene,msg.gridMajor,msg.gridMinor].every(v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v))){applyTheme(msg.scene,msg.gridMajor,msg.gridMinor);cube.place(!!msg.flipped,parseInt(msg.scene.slice(1,3),16)<128);}
      if(msg.type==='cadBoxMode'){boxMode=!!msg.enabled;box=null;frameBox.style.display='none';syncControls()}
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
        fitView(msg.view,Array.isArray(msg.ids)?msg.ids.filter((v:unknown)=>typeof v==='string'):undefined,msg.guide);
      }
      if(msg.type==='inputPrefs')penOnly=!!msg.penOnly;
      // Lưu và gọi lại góc nhìn: vị trí, điểm nhìn, độ phóng và phép chiếu.
      if(msg.type==='cameraGet')send({type:'camera',token:msg.token,state:{position:camera.position.toArray(),target:controls.target.toArray(),zoom:camera===ortho?ortho.zoom:1,flat:camera===ortho}});
      if(msg.type==='cameraSet'&&msg.state){
        const st=msg.state,ok=(a:unknown)=>Array.isArray(a)&&a.length===3&&a.every(n=>Number.isFinite(n));
        if(ok(st.position)&&ok(st.target)){
          if((camera===ortho)!==!!st.flat)projection(!!st.flat);
          controls.target.fromArray(st.target);camera.position.fromArray(st.position);
          if(camera===ortho){resizeOrtho(camera.position.distanceTo(controls.target));ortho.zoom=Number.isFinite(st.zoom)&&st.zoom>0?st.zoom:1;ortho.updateProjectionMatrix()}
          controls.update();requestRender();
        }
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
