import { mergeHistory, checkMerge } from './mergeHistory';
import { edgePlane, type ConstructItem } from './construct';
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { KernelBridge } from './kernel/bridge';
import { workerSource } from './kernel/workerSource';
import { BinaryReceiver, encodeBase64, TRANSFER_CHUNK_BYTES, MAX_KERNEL_BYTES } from './kernel/transfer';
import type { replay, Step, PickInfo } from './kernel/replay';
import { projectPoints, sanitizePlane, XY } from './sketchPlane';
import { createGizmo, createPushArrow, toWorld } from './gizmo';
import { avoidCircle, fmtMm, labelsFor, type DimLabel } from './dimLabels';
import { matrixOf, type Xform } from './transformMath';
import { draggedValue, handlesOf, placement, resized, type HandleKey, type Primitive, type ResizeHandle } from './primitiveHandles';
import { targetSignature } from './topoRef';
import { resolvePick, boxSelect as selectInBox, type PickFilter, type ScreenRect } from './pickFilter';

type Bodies=Awaited<ReturnType<typeof replay>>;
export function cadView(group:THREE.Group,send:(msg:object)=>void,draw:()=>void,dispose:(mesh:THREE.Object3D)=>void){
  let token='', receiver:BinaryReceiver|undefined, bodies:Bodies=[], committed:Step[]=[];
  let active=false;
  // Bộ lọc chọn hiện tại và các khối đang được chọn nhiều.
  let filter:PickFilter='all', many:string[]=[];
  const bridge=new KernelBridge(workerSource,message=>send({type:'cadLost',message}));
  const meshes=new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>>();
  // Xem trước biến đổi: các khối đang biến đổi được đặt theo ma trận, tay nắm nằm tại tâm xoay sau khi dịch.
  const gizmo=createGizmo(group.parent??group);
  let preview:{ids:string[];xform:Xform;gizmo:boolean}|null=null;
  const upright=new THREE.Matrix4().makeRotationX(-Math.PI/2);
  // Tách hình phụ khỏi các khối để không bắt nhầm khi chọn và không làm thay đổi khung nhìn.
  const guides=new THREE.Group();
  guides.rotation.x=-Math.PI/2;
  (group.parent??group).add(guides);
  function showGuides(items:ConstructItem[],focus?:string){
    for(const child of [...guides.children]){guides.remove(child);dispose(child)}
    const size=Math.max(20,...bodies.map(b=>Math.hypot(...b.boundingBox.max.map((v,i)=>v-b.boundingBox.min[i]))));
    for(const item of items){
      if(item.hidden)continue;
      const active=item.id===focus;
      if(item.kind==='axis'){
        const o=new THREE.Vector3(...item.axis.origin),d=new THREE.Vector3(...item.axis.direction).multiplyScalar(size);
        const g=new THREE.BufferGeometry().setFromPoints([o.clone().sub(d),o.clone().add(d)]);
        const line=new THREE.Line(g,new THREE.LineDashedMaterial({color:active?0xe9276e:0xf28b25,dashSize:size/18,gapSize:size/50,depthTest:false,depthWrite:false,transparent:true}));
        line.userData.guide=item.id;line.computeLineDistances();line.renderOrder=4;guides.add(line);
      }else{
        const p=item.plane,x=new THREE.Vector3(...p.xAxis),z=new THREE.Vector3(...p.normal);
        const g=new THREE.PlaneGeometry(size,size);
        const face=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:active?0xe9276e:0x219dff,transparent:true,opacity:active?.32:.15,side:THREE.DoubleSide,depthWrite:false}));
        face.position.set(...p.origin);
        face.setRotationFromMatrix(new THREE.Matrix4().makeBasis(x,z.clone().cross(x),z));
        face.add(new THREE.LineSegments(new THREE.EdgesGeometry(g),new THREE.LineBasicMaterial({color:0x258ad6})));
        face.userData.guide=item.id;guides.add(face);
      }
    }
    draw();
  }
  function applyPreview(){
    for(const [id,m] of meshes){
      if(preview&&preview.ids.includes(id)){
        const r=matrixOf(preview.xform);
        m.matrixAutoUpdate=false;
        m.matrix.copy(upright).multiply(new THREE.Matrix4().set(...(r as [number,number,number,number,number,number,number,number,number,number,number,number,number,number,number,number])));
        m.matrixWorldNeedsUpdate=true;
      }else if(!m.matrixAutoUpdate){m.matrixAutoUpdate=true;m.updateMatrix()}
    }
    const targets=preview?bodies.filter(b=>preview!.ids.includes(b.bodyId)):[];
    if(preview?.gizmo&&targets.length){
      const p=preview.xform.pivot,t=preview.xform.translation;
      const size=Math.max(8,...targets.map(b=>Math.hypot(...b.boundingBox.max.map((v,i)=>v-b.boundingBox.min[i]))))*.45;
      gizmo.show([p[0]+t[0],p[1]+t[1],p[2]+t[2]],size);
    }else gizmo.hide();
    draw();
  }
  let dragBase:Xform|null=null;
  // Kéo mặt: mũi tên theo pháp tuyến tại tâm mặt và bản xem trước mặt dời theo khoảng kéo.
  const push=createPushArrow(group.parent??group);
  let pushState:{bodyId:string;face:number;distance:number;center:[number,number,number];normal:[number,number,number]}|null=null;
  let ghost:THREE.Mesh|null=null;
  function showPush(){
    if(ghost){ghost.removeFromParent();ghost.geometry.dispose();(ghost.material as THREE.Material).dispose();ghost=null}
    const b=pushState&&bodies.find(v=>v.bodyId===pushState!.bodyId),f=b?.faces[pushState?.face??-1],m=pushState&&meshes.get(pushState.bodyId);
    if(!pushState||!b||!f||!m){push.hide();pushState=null;draw();return}
    const size=Math.max(6,Math.hypot(...b.boundingBox.max.map((v,i)=>v-b.boundingBox.min[i]))*.3);
    push.show(pushState.center,pushState.normal,size,pushState.distance);
    const g=new THREE.BufferGeometry();g.setAttribute('position',m.geometry.attributes.position);g.setIndex(m.geometry.index);g.setDrawRange(3*f.startTriangle,3*f.triangleCount);
    ghost=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:'#f08a24',transparent:true,opacity:.35,side:THREE.DoubleSide,depthTest:false}));
    const n=pushState.normal,d=pushState.distance;ghost.position.set(n[0]*d,n[1]*d,n[2]*d);ghost.renderOrder=4;m.add(ghost);
    draw();
  }
  // Mũi tên đổi kích thước khối cơ bản: kéo để xem trước khối mới, nhả tay mới dựng lại; chạm để nhập số.
  let resize:{bodyId:string;shape:Primitive;arrows:{handle:ResizeHandle;arrow:ReturnType<typeof createPushArrow>}[]}|null=null;
  let resizing:{handle:ResizeHandle;arrow:ReturnType<typeof createPushArrow>;distance:number}|null=null;
  let shapeGhost:THREE.Mesh|null=null,dragLabel:{bodyId:string;labels:DimLabel[]}|null=null;
  function clearGhost(){
    if(shapeGhost){shapeGhost.removeFromParent();shapeGhost.geometry.dispose();(shapeGhost.material as THREE.Material).dispose();shapeGhost=null}
    dragLabel=null;
  }
  function showResize(bodyId?:string,shape?:Primitive,keys:HandleKey[]=[]){
    for(const a of resize?.arrows??[])a.arrow.remove();
    resize=null;resizing=null;clearGhost();
    const b=bodies.find(v=>v.bodyId===bodyId);
    if(b&&shape&&bodyId){
      const size=Math.max(4,Math.hypot(...b.boundingBox.max.map((v,i)=>v-b.boundingBox.min[i]))*.2);
      resize={bodyId,shape,arrows:handlesOf(shape).filter(h=>keys.includes(h.key)).map(handle=>{
        const arrow=createPushArrow(group.parent??group,'#0b6fe0');arrow.show(handle.at,handle.dir,size,0);return {handle,arrow};
      })};
    }
    draw();
  }
  // Ẩn mũi tên ở mặt khuất để không bắt nhầm khi chạm mặt phía trước; mũi tên đang kéo luôn hiện.
  function faceArrows(camera:THREE.Camera){
    const look=camera.getWorldDirection(new THREE.Vector3()),flat=(camera as THREE.OrthographicCamera).isOrthographicCamera;
    for(const {handle,arrow} of resize?.arrows??[]){
      const sight=flat?look:toWorld(handle.at).sub(camera.position);
      const visible=resizing?.arrow===arrow||!resizing&&toWorld(handle.dir).dot(sight)<sight.length()*.05;
      // Hàm chạy sau khi vẽ khung hình, nên vẽ thêm một khung khi có mũi tên đổi trạng thái.
      if(arrow.root.visible!==visible){arrow.root.visible=visible;draw()}
    }
  }
  function ghostShape(p:Primitive){
    const w=p.width,h=p.height,up=new THREE.Matrix4().makeRotationX(Math.PI/2);
    const g=p.kind==='box'?new THREE.BoxGeometry(w,p.depth,h).translate(0,0,h/2)
      :p.kind==='cylinder'?new THREE.CylinderGeometry(w/2,w/2,h,48).applyMatrix4(up).translate(0,0,h/2)
      :p.kind==='cone'?new THREE.ConeGeometry(w/2,h,48).applyMatrix4(up).translate(0,0,h/2)
      :p.kind==='sphere'?new THREE.SphereGeometry(w/2,32,20).translate(0,0,w/2)
      :new THREE.TorusGeometry((w-h)/2,h/2,16,48).translate(0,0,h/2);
    return g.applyMatrix4(new THREE.Matrix4().set(...(placement(p) as [number,number,number,number,number,number,number,number,number,number,number,number,number,number,number,number])));
  }
  function dragResize(distance:number){
    if(!resize||!resizing)return;
    const {handle,arrow}=resizing,value=draggedValue(resize.shape,handle,distance),next=resized(resize.shape,handle.key,value);
    resizing.distance=distance;clearGhost();
    const m=meshes.get(resize.bodyId);if(!m)return;
    shapeGhost=new THREE.Mesh(ghostShape(next),new THREE.MeshBasicMaterial({color:'#0b6fe0',transparent:true,opacity:.3,side:THREE.DoubleSide,depthTest:false}));
    shapeGhost.renderOrder=4;m.add(shapeGhost);
    const at=handlesOf(next).find(h=>h.key===handle.key)!.at;
    arrow.show(at,handle.dir,arrow.root.scale.x,0);
    dragLabel={bodyId:resize.bodyId,labels:[{at,text:handle.title+' '+fmtMm(value)}]};
    draw();
  }
  function faceCenter(b:Bodies[number],face:number):[number,number,number]{
    const f=b.faces[face],p=b.positions,idx=b.indices;let ax=0,ay=0,az=0,area=0;
    for(let t=f.startTriangle;t<f.startTriangle+f.triangleCount;t++){
      const [i,j,k]=[idx[3*t],idx[3*t+1],idx[3*t+2]].map(v=>3*v);
      const ux=p[j]-p[i],uy=p[j+1]-p[i+1],uz=p[j+2]-p[i+2],vx=p[k]-p[i],vy=p[k+1]-p[i+1],vz=p[k+2]-p[i+2];
      const a=Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)/2;area+=a;
      ax+=a*(p[i]+p[j]+p[k])/3;ay+=a*(p[i+1]+p[j+1]+p[k+1])/3;az+=a*(p[i+2]+p[j+2]+p[k+2])/3;
    }
    return area>0?[ax/area,ay/area,az/area]:[0,0,0];
  }
  function gizmoDown(ray:THREE.Ray){
    if(pushState&&push.begin(ray,pushState.distance))return true;
    for(const a of resize?.arrows??[])if(a.arrow.begin(ray,0)){resizing={...a,distance:0};return true}
    if(!preview||!gizmo.begin(ray))return false;
    dragBase=JSON.parse(JSON.stringify(preview.xform));return true;
  }
  function gizmoMove(ray:THREE.Ray){
    if(push.dragging&&pushState){const d=push.move(ray);if(d!==null){pushState.distance=d;showPush();send({type:'cadPushValue',distance:d})}return}
    if(resizing){const d=resizing.arrow.move(ray);if(d!==null)dragResize(d);return}
    const r=gizmo.move(ray);if(!r||!preview||!dragBase)return;
    const next:Xform=JSON.parse(JSON.stringify(dragBase));
    if(r.handle.kind==='move')next.translation[r.handle.axis]=Math.round((dragBase.translation[r.handle.axis]+r.delta)*100)/100;
    else{const angle=dragBase.rotationDeg[r.handle.axis]+r.delta;next.rotationDeg=[0,0,0];next.rotationDeg[r.handle.axis]=((angle+540)%360)-180}
    preview.xform=next;applyPreview();
    send({type:'cadGizmo',translation:next.translation,rotationDeg:next.rotationDeg});
  }
  function gizmoUp(){
    gizmo.end();push.end();dragBase=null;
    if(!resize||!resizing)return;
    const {handle,arrow,distance}=resizing,value=draggedValue(resize.shape,handle,distance),bodyId=resize.bodyId;
    arrow.end();resizing=null;
    // Chạm mà không kéo: mở bàn phím số cho kích thước đó.
    if(value===handle.value){arrow.show(handle.at,handle.dir,arrow.root.scale.x,0);clearGhost();draw();send({type:'cadResizeTap',bodyId,key:handle.key,value,title:handle.title})}
    else send({type:'cadResize',bodyId,key:handle.key,value});
  }
  function show(next:Bodies){
    showResize();
    for(const mesh of meshes.values()) dispose(mesh);
    meshes.clear(); bodies=next;
    for(const b of bodies){
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.BufferAttribute(b.positions,3));
      g.setAttribute('normal',new THREE.BufferAttribute(b.normals,3));
      g.setIndex(new THREE.BufferAttribute(b.indices,1));
      const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:'#a8b1bc',roughness:.5,metalness:.12,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));
      m.userData.id=b.bodyId;
      m.rotation.x=-Math.PI/2;
      const edges=new THREE.BufferGeometry();
      const points:number[]=[];
      for(const {points:p} of b.edges) for(let i=3;i<p.length;i+=3) points.push(p[i-3],p[i-2],p[i-1],p[i],p[i+1],p[i+2]);
      edges.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      m.add(new THREE.LineSegments(edges,new THREE.LineBasicMaterial({color:'#38485a'})));
      group.add(m);meshes.set(b.bodyId,m);
    }
    draw();
  }
  // Nhãn kích thước của vật đang chọn (bật tắt bằng cadLabels), vẽ bằng thẻ HTML nổi trên vùng vẽ.
  let dimOn=true,dimSel:{bodyId:string;labels:DimLabel[]}|null=null;
  const dimEls:HTMLDivElement[]=[];
  function drawLabels(camera:THREE.Camera,w:number,h:number){
    faceArrows(camera);
    const sel=dragLabel??dimSel,m=sel&&meshes.get(sel.bodyId),list=(dimOn||dragLabel)&&m?.visible&&sel?sel.labels:[];
    while(dimEls.length<list.length){
      const el=document.createElement('div');
      el.style.cssText='position:absolute;pointer-events:none;transform:translate(-50%,-50%);padding:3px 7px;border-radius:7px;font:600 12px sans-serif;white-space:nowrap;background:rgba(18,33,52,.82);color:#fff;display:none';
      document.body.appendChild(el);dimEls.push(el);
    }
    // Vùng tròn của tay nắm trên màn hình: nhãn không được nằm trong đó.
    const circles:{c:[number,number];r:number}[]=[];
    for(const root of [gizmo.root,push.root,...(dragLabel?[]:resize?.arrows.map(a=>a.arrow.root)??[])])if(root.visible){
      const at=root.getWorldPosition(new THREE.Vector3()),edge=at.clone().add(new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion).multiplyScalar(root.scale.x*1.25));
      const a=at.project(camera),b=edge.project(camera);
      circles.push({c:[(a.x+1)/2*w,(1-a.y)/2*h],r:Math.hypot((b.x-a.x)/2*w,(b.y-a.y)/2*h)+14});
    }
    dimEls.forEach((el,i)=>{
      const label=list[i];
      if(!label||!m){el.style.display='none';return}
      const v=m.localToWorld(new THREE.Vector3(...label.at)).project(camera);
      if(v.z>1||v.z<-1){el.style.display='none';return}
      let p:[number,number]=[(v.x+1)/2*w,(1-v.y)/2*h];
      for(const c of circles)p=avoidCircle(p,c.c,c.r);
      el.textContent=label.text;el.style.left=p[0]+'px';el.style.top=p[1]+'px';el.style.display='block';
    });
  }
  let picked:{bodyId:string;kind:'edge'|'face';indices:number[]}|null=null;
  // Tô sáng mọi cạnh hoặc mặt trong bộ chọn nhiều.
  function showPicked(){
    const b=picked&&bodies.find(v=>v.bodyId===picked!.bodyId),m=b&&meshes.get(b.bodyId);
    if(!picked||!b||!m)return;
    for(const i of picked.indices){
      const edge=picked.kind==='edge'?b.edges[i]:undefined,f=picked.kind==='face'?b.faces[i]:undefined;
      if(edge){const line=new Line2(new LineGeometry().setPositions(edge.points),new LineMaterial({color:'#ff5a1f',linewidth:5,depthTest:false}));line.renderOrder=2;m.add(line)}
      if(f){
        const g=new THREE.BufferGeometry();g.setAttribute('position',m.geometry.attributes.position);g.setIndex(m.geometry.index);g.setDrawRange(3*f.startTriangle,3*f.triangleCount);
        m.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:'#ff9a5c',side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})));
      }
    }
  }
  function highlight(id:string,pick?:PickInfo){
    const sel=bodies.find(v=>v.bodyId===id);
    dimSel=sel&&!many.length?{bodyId:id,labels:labelsFor(sel,pick)}:null;
    for(const [key,m] of meshes){
      m.material.color.set(key===id?'#69b4f5':many.includes(key)?'#8fc6f7':'#a8b1bc');
      while(m.children.length>1){const child=m.children[1];m.remove(child);dispose(child)}
      if(key!==id||!pick||pick.bodyId!==key)continue;
      const b=bodies.find(body=>body.bodyId===key)!;
      const f=b.faces[pick.face],edge=b.edges[pick.edge];
      if(f){
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',m.geometry.attributes.position);
        g.setIndex(m.geometry.index);
        g.setDrawRange(3*f.startTriangle,3*f.triangleCount);
        m.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:'#2388eb',side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})));
      }
      const vertex=pick.vertex!==undefined&&pick.vertex>=0?b.vertices[pick.vertex]:undefined;
      if(vertex){
        const size=Math.max(.4,Math.hypot(...b.boundingBox.max.map((v,i)=>v-b.boundingBox.min[i]))/80);
        const dot=new THREE.Mesh(new THREE.SphereGeometry(size,16,12),new THREE.MeshBasicMaterial({color:'#ff9900',depthTest:false}));
        dot.position.fromArray(vertex.position);dot.renderOrder=3;m.add(dot);
      }
      if(edge){
        const g=new LineGeometry().setPositions(edge.points);
        const line=new Line2(g,new LineMaterial({color:'#ff9900',linewidth:4,depthTest:false}));
        line.renderOrder=2;m.add(line);
      }
    }
    showPicked();
    // Bản xem trước kéo mặt bị gỡ cùng các lớp tô sáng, nên dựng lại sau khi tô sáng.
    if(pushState)showPush();else draw();
  }
  function pick(hit?:THREE.Intersection){
    const bodyId=hit?.object.userData.id;
    const b=bodies.find(v=>v.bodyId===bodyId);
    if(!hit||!b){ send({type:'cadPick',id:null});return; }
    const point=hit.object.worldToLocal(hit.point.clone());
    const result=resolvePick(b,hit.faceIndex??-1,[point.x,point.y,point.z],filter);
    if(!result){send({type:'cadPick',id:null});return}
    const face=b.faces[result.face],edge=b.edges[result.edge],at=point.toArray();
    const pick:PickInfo=result;pick.at=at;
    if(face?.surfaceType==='cylinder'&&face.axis&&face.radiusMm)pick.cylinder={axis:face.axis,radius:face.radiusMm,at};
    if(edge){
      try{pick.edgePlane=edgePlane(edge,at);pick.approximate=edge.curveType!=='line'&&!edge.circle}
      catch{/* Cạnh suy biến vẫn có thể được chọn để kiểm tra. */}
    }
    send({type:'cadPick',id:bodyId,pick:filter==='body'?undefined:result});
  }
  // Chạm hai lần: chọn cả khối dù bộ lọc đang là mặt, cạnh hay đỉnh.
  function pickBody(hit?:THREE.Intersection){
    const bodyId=hit?.object.userData.id;
    send({type:'cadPick',id:bodies.some(v=>v.bodyId===bodyId)?bodyId:null,whole:true});
  }
  // Nhấn giữ: báo đối tượng dưới ngón tay và vị trí trên màn hình để mở trình đơn ngữ cảnh.
  function context(hit:THREE.Intersection|undefined,x:number,y:number){
    const bodyId=hit?.object.userData.id,b=bodies.find(v=>v.bodyId===bodyId);
    let result=undefined;
    if(hit&&b){const point=hit.object.worldToLocal(hit.point.clone());result=resolvePick(b,hit.faceIndex??-1,[point.x,point.y,point.z],filter==='body'?'all':filter)??undefined}
    send({type:'cadContext',id:b?bodyId:null,pick:result,x,y});
  }
  // Hộp bao (tọa độ cảnh) của các khối được nêu và đang hiện; rỗng khi không có khối nào.
  function guideBounds(id:string){
    const obj=guides.children.find(c=>c.userData.guide===id);
    guides.updateMatrixWorld(true);
    return obj?new THREE.Box3().setFromObject(obj):new THREE.Box3();
  }
  function boundsOf(ids:string[]){
    const box=new THREE.Box3();
    for(const id of ids){const m=meshes.get(id);if(m)box.expandByObject(m)}
    return box;
  }
  async function receive(msg:any){
    try{
      if(msg.type==='kernelStart'){ active=true;token=msg.token;receiver=new BinaryReceiver(msg.byteLength);send({type:'kernelAck',token,index:-1}); }
      if(msg.type==='kernelChunk'&&msg.token===token&&receiver){
        const done=receiver.append(msg.index,msg.encoded);
        send({type:'kernelAck',token,index:msg.index});
        if(done){const buffer=receiver.take();receiver=undefined;await bridge.initialize(buffer);send({type:'cadReady'})}
      }
      if(msg.type==='cadMerge'){
        const steps=await mergeHistory(bodies,id=>bridge.call<Uint8Array>('exportBrepBody',[id]));
        send({type:'cadMerged',steps});
      }
      if(msg.type==='cadBuild'){
        let next:Bodies;
        try{
          next=await bridge.call<Bodies>('replay',[msg.steps]);
          if(msg.merge)checkMerge(bodies,next);
        }
        catch(error){
          try{show(await bridge.call<Bodies>('replay',[committed]))}catch{send({type:'cadLost',message:'Không khôi phục được mô hình.'});return}
          throw error;
        }
        show(next);
        if(msg.previewReference){send({type:'cadReferenceReady'});return}
        committed=msg.steps;pushState=null;showPush();applyPreview();
        send({type:'cadBuilt',bodies:bodies.map(({bodyId,name,volumeMm3,surfaceAreaMm2,boundingBox})=>({bodyId,name,volumeMm3,surfaceAreaMm2,boundingBox}))});
      }
      if(msg.type==='cadPush'&&!push.dragging){
        const b=bodies.find(v=>v.bodyId===msg.bodyId),f=b?.faces[msg.face];
        const n=f?.planeFrame?.normal,l=n?Math.hypot(...n):0;
        pushState=b&&f&&n&&l>0&&msg.show&&Number.isFinite(msg.distance)?{bodyId:b.bodyId,face:msg.face,distance:msg.distance,center:faceCenter(b,msg.face),normal:n.map(v=>v/l) as [number,number,number]}:null;
        showPush();
      }
      if(msg.type==='cadResizeHandles'&&!resizing)showResize(msg.bodyId,msg.shape,msg.keys);
      if(msg.type==='cadPreview'){
        const x=msg.xform as Xform|null;
        const ok=(v:unknown)=>Array.isArray(v)&&v.length===3&&v.every(n=>typeof n==='number'&&Number.isFinite(n));
        if(!gizmo.dragging)preview=x&&Array.isArray(msg.ids)&&msg.ids.length&&ok(x.translation)&&ok(x.rotationDeg)&&ok(x.pivot)&&Number.isFinite(x.scale)&&x.scale>0&&(!x.scaleAxes||ok(x.scaleAxes)&&x.scaleAxes.every(v=>v>0))
          ?{ids:msg.ids.filter((id:unknown)=>typeof id==='string'),xform:x,gizmo:!!msg.gizmo}:null;
        applyPreview();
      }
      if(msg.type==='cadGuides')showGuides(msg.items,msg.focus);
      if(msg.type==='cadLabels'){dimOn=!!msg.enabled;draw()}
      if(msg.type==='cadFilter'&&['all','body','face','edge','vertex'].includes(msg.mode))filter=msg.mode;
      // Chuỗi cạnh tiếp tuyến với cạnh đang chọn, kèm dấu nhận dạng từng cạnh.
      if(msg.type==='cadChain'){
        const b=bodies.find(v=>v.bodyId===msg.bodyId);
        if(b){const list=await bridge.call<number[]>('tangentChain',[b.bodyId,msg.edge]);send({type:'cadChain',bodyId:b.bodyId,items:list.map(index=>({index,ref:targetSignature(b,'edge',index)}))})}
      }
      if(msg.type==='cadSelect'){
        picked=msg.set??null;
        many=Array.isArray(msg.ids)?msg.ids:[];
        for(const [id,mesh] of meshes)mesh.visible=!msg.hidden?.includes(id);
        highlight(msg.id,msg.pick);
      }
      // Chiếu cạnh đã chọn lên mặt phẳng phác thảo, trả về dãy điểm 2D cục bộ.
      if(msg.type==='cadProjectEdge'){
        const b=bodies.find(v=>v.bodyId===msg.bodyId),edge=b?.edges[msg.edge];
        const plane=sanitizePlane(msg.plane)??XY;
        send(edge?{type:'cadProjected',points:projectPoints(plane,edge.points)}:{type:'cadProjected',error:'Hãy chọn một cạnh để chiếu.'});
      }
      if(msg.type==='cadDrawing'){
        const ids=msg.id?[msg.id]:bodies.map(b=>b.bodyId);
        const views=[];
        for(const [direction,up] of [[[0,-1,0],[0,0,1]],[[0,0,1],[0,1,0]],[[1,0,0],[0,0,1]]]){
          views.push(await bridge.call('projectView2D',[ids,direction,up]));
        }
        send({type:'drawingReady',views});
      }
      if(msg.type==='cadExport'){
        const bytes=await bridge.call<Uint8Array>('exportFormat',[bodies.map(b=>b.bodyId),msg.format]);
        if(bytes.length>MAX_KERNEL_BYTES)throw Error('Tệp xuất vượt 32 MB.');
        send({type:'fileStart',length:bytes.length,format:msg.format});
        for(let i=0;i<bytes.length;i+=TRANSFER_CHUNK_BYTES){
          send({type:'fileChunk',index:i/TRANSFER_CHUNK_BYTES,data:encodeBase64(bytes.subarray(i,i+TRANSFER_CHUNK_BYTES))});
          await new Promise(resolve=>setTimeout(resolve,10));
        }
      }
    }catch(e){const st=e as {stepId?:string;lost?:boolean;slot?:number};send({type:msg.type.startsWith('kernel')?'cadLost':'cadError',message:e instanceof Error?e.message:'Không thể dựng hình.',stepId:st?.stepId,lost:!!st?.lost,slot:st?.slot})}
  }
  // Chọn các khối hiển thị theo vùng quét; dùng 8 góc hộp bao chiếu lên màn hình.
  function boxSelect(rect:ScreenRect,project:(v:THREE.Vector3)=>[number,number]){
    const projected=[...meshes].filter(([,m])=>m.visible).map(([id,m])=>{
      m.geometry.computeBoundingBox();const b=m.geometry.boundingBox!;m.updateMatrixWorld();
      const points:[number,number][]=[];
      for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])points.push(project(m.localToWorld(new THREE.Vector3(x,y,z))));
      return {id,points};
    });
    send({type:'cadBoxSelect',ids:selectInBox(rect,projected)});
  }
  return {receive,drawLabels,pick,pickBody,context,boundsOf,guideBounds,boxSelect,gizmoDown,gizmoMove,gizmoUp,get active(){return active}};
}
