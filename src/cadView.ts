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
import { avoidCircle, boxLabels, fmtMm, labelsFor, placeApart, type DimLabel } from './dimLabels';
import { labelPoint, lengthText, locate, measure, measureRef, pinText, totals, UNITS, type MeasureItem, type MeasureRef, type Pin } from './measure';
import type { LengthUnit } from './cad/units';
import type { ProjectedDrawing2D } from './cad/kernelInterface';
import { lostRefs, snapRefs, snapsOf, type ViewData, type ViewSource } from './drawingViews';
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
    dragLabel={bodyId:resize.bodyId,labels:[{at,text:handle.title+' '+sizeText(value)}]};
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
    const sel=dragLabel??dimSel,m=sel&&meshes.get(sel.bodyId);
    const list:(DimLabel&{color?:string})[]=(dimOn||dragLabel)&&sel&&(m?.visible||sel.bodyId==='')?[...sel.labels]:[];
    for(const p of [...pinned,...(probed?[probed]:[])])if(p.bodies.every(id=>meshes.get(id)?.visible))list.push({at:p.at,text:pinText(p.item,unit),color:p.pinned?'#0b6fe0':'#c2600c'});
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
    const placed:{p:[number,number];width:number}[]=[];
    dimEls.forEach((el,i)=>{
      const label=list[i];
      if(!label){el.style.display='none';return}
      const v=toWorld(label.at).project(camera);
      if(v.z>1||v.z<-1){el.style.display='none';return}
      let p:[number,number]=[(v.x+1)/2*w,(1-v.y)/2*h];
      for(const c of circles)p=avoidCircle(p,c.c,c.r);
      const width=label.text.length*7.5+16;p=placeApart(p,width,placed);placed.push({p,width});
      el.textContent=label.text;el.style.background=label.color??'rgba(18,33,52,.82)';el.style.left=p[0]+'px';el.style.top=p[1]+'px';el.style.display='block';
    });
  }
  // Đo lường: hai đối tượng đang chọn, các số đo ghim và đoạn đo vẽ trong không gian.
  let unit:LengthUnit='mm';
  const sizeText=(mm:number)=>unit==='mm'?fmtMm(mm):lengthText(mm,unit);
  type Shown={at:[number,number,number];line?:[[number,number,number],[number,number,number]];item:MeasureItem;bodies:string[];pinned:boolean};
  const marks=new THREE.Group();marks.rotation.x=-Math.PI/2;(group.parent??group).add(marks);
  let pins:Pin[]=[],pinned:Shown[]=[],probe:{a?:MeasureRef;b?:MeasureRef}={},probed:Shown|null=null,measureRun=0;
  const clearMarks=()=>{for(const child of [...marks.children]){marks.remove(child);dispose(child)}};
  function drawMarks(){
    clearMarks();
    const line=(points:ArrayLike<number>,color:string,width:number)=>{const l=new Line2(new LineGeometry().setPositions(points as Float32Array),new LineMaterial({color,linewidth:width,depthTest:false}));l.renderOrder=7;marks.add(l)};
    for(const ref of [probe.a,probe.b]){
      const found=ref&&locate(bodies,ref);if(!ref||!found)continue;
      const b=found.body as Bodies[number],color=ref===probe.a?'#f08a24':'#1f9d55';
      if(ref.kind==='edge')line(b.edges[ref.index].points,color,6);
      if(ref.kind==='body')for(const e of b.edges)line(e.points,color,3);
      if(ref.kind==='vertex'){
        const dot=new THREE.Mesh(new THREE.SphereGeometry(Math.max(.4,Math.hypot(...b.boundingBox.max.map((v,i)=>v-b.boundingBox.min[i]))/70),16,12),new THREE.MeshBasicMaterial({color,depthTest:false}));
        dot.position.fromArray(b.vertices[ref.index].position);dot.renderOrder=7;marks.add(dot);
      }
      if(ref.kind==='face'){
        const f=b.faces[ref.index],g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.BufferAttribute(b.positions.slice(),3));g.setIndex(new THREE.BufferAttribute(b.indices.slice(3*f.startTriangle,3*(f.startTriangle+f.triangleCount)),1));
        const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color,transparent:true,opacity:.55,side:THREE.DoubleSide,depthTest:false}));m.renderOrder=4;marks.add(m);
      }
    }
    for(const s of [...pinned,...(probed?[probed]:[])])if(s.line&&s.bodies.every(id=>meshes.get(id)?.visible))line([...s.line[0],...s.line[1]],s.pinned?'#0b6fe0':'#f08a24',3);
    draw();
  }
  const entityOf=(ref:MeasureRef)=>{
    const b=bodies.find(v=>v.bodyId===ref.bodyId)!;
    return {bodyId:ref.bodyId,kind:ref.kind,entityId:ref.kind==='face'?b.faces[ref.index].faceId:ref.kind==='edge'?b.edges[ref.index].edgeId:ref.kind==='vertex'?b.vertices[ref.index].vertexId:ref.bodyId};
  };
  async function takeMeasure(a:MeasureRef,b?:MeasureRef):Promise<MeasureItem[]>{
    if(!locate(bodies,a)||(b&&!locate(bodies,b)))throw Error('Đối tượng đo không còn trong mô hình. Hãy chọn lại.');
    const gap=b&&!(a.kind==='vertex'&&b.kind==='vertex')?(await bridge.call<{distanceMm?:number}>('measureExact',[entityOf(a),entityOf(b)])).distanceMm:undefined;
    return measure(bodies,a,b,gap);
  }
  const shownOf=(item:MeasureItem,a:MeasureRef,b:MeasureRef|undefined,isPin:boolean):Shown=>({item,at:labelPoint(bodies,item,a,b),line:item.line,bodies:[a.bodyId,...(b?[b.bodyId]:[])],pinned:isPin});
  // Tính lại mọi số đo sau khi mô hình hoặc lựa chọn đổi; kết quả của lượt cũ bị bỏ.
  async function refreshMeasures(){
    const run=++measureRun,next:Shown[]=[],report:{id:string;text?:string;label?:string;lost?:boolean}[]=[];
    for(const p of pins){
      try{
        const item=(await takeMeasure(p.a,p.b)).find(i=>i.key===p.key);
        if(run!==measureRun)return;
        if(!item)throw Error();
        next.push(shownOf(item,p.a,p.b,true));report.push({id:p.id,label:item.label,text:pinText(item,unit)});
      }catch{if(run!==measureRun)return;report.push({id:p.id,lost:true})}
    }
    let items:MeasureItem[]=[],message='';probed=null;
    if(probe.a)try{
      items=await takeMeasure(probe.a,probe.b);
      if(run!==measureRun)return;
      const main=probe.b&&(items.find(i=>i.line)??items[0]);
      if(main)probed=shownOf(main,probe.a,probe.b,false);
    }catch(e){if(run!==measureRun)return;message=e instanceof Error?e.message:'Không đo được.'}
    pinned=next;drawMarks();
    send({type:'cadMeasured',items,message,pins:report});
  }
  // Phần vật liệu tại mặt cắt. Nhân tính giao tuyến nên lòng rỗng và lỗ không bị tô.
  const caps=new THREE.Group();caps.rotation.x=-Math.PI/2;(group.parent??group).add(caps);
  let cutPlane:{axis:number;offset:number;reverse:boolean}|null=null,capRun=0;
  async function refreshCaps(){
    const run=++capRun,plane=cutPlane;
    const clear=()=>{for(const child of [...caps.children]){caps.remove(child);dispose(child)}};
    if(!plane||!bodies.length){clear();draw();send({type:'cadSectioned',areas:[]});return}
    const normal:[number,number,number]=[0,0,0];normal[plane.axis]=1;
    const origin:[number,number,number]=[0,0,0];origin[plane.axis]=plane.offset;
    try{
      const list=await bridge.call<{bodyId:string;areaMm2:number;positions:Float32Array;indices:Uint32Array}[]>('sectionCaps',[bodies.map(b=>b.bodyId),origin,normal]);
      if(run!==capRun)return;
      clear();
      // Dời rất nhẹ vào phía được giữ để mặt tô không bị chính mặt cắt xén mất.
      const size=Math.max(1,...bodies.map(b=>Math.hypot(...b.boundingBox.max.map((v,i)=>v-b.boundingBox.min[i]))));
      for(const c of list){
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(c.positions,3));g.setIndex(new THREE.BufferAttribute(c.indices,1));
        const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:'#e58a3c',side:THREE.DoubleSide}));
        m.position.setComponent(plane.axis,(plane.reverse?1:-1)*size*2e-5);m.userData.id=c.bodyId;m.visible=meshes.get(c.bodyId)?.visible??true;caps.add(m);
      }
      draw();send({type:'cadSectioned',areas:list.map(c=>({id:c.bodyId,areaMm2:c.areaMm2}))});
    }catch(e){if(run!==capRun)return;clear();draw();send({type:'cadSectioned',areas:[],message:e instanceof Error?e.message:'Không tô được mặt cắt.'})}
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
  let selection:{id:string;pick?:PickInfo}|null=null;
  function highlight(id:string,pick?:PickInfo){
    selection={id,pick};
    const sel=bodies.find(v=>v.bodyId===id);
    // Chọn nhiều khối: ba kích thước của hộp bao chung.
    const chosen=bodies.filter(b=>many.includes(b.bodyId));
    dimSel=chosen.length?{bodyId:'',labels:boxLabels(totals(chosen).boundingBox,sizeText)}:sel?{bodyId:id,labels:labelsFor(sel,pick,sizeText)}:null;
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
    const kind=filter==='body'?'body':result.vertex>=0?'vertex':result.face>=0&&filter!=='edge'?'face':'edge';
    const ref=measureRef(b,kind,kind==='vertex'?result.vertex:kind==='face'?result.face:kind==='edge'?result.edge:-1);
    send({type:'cadPick',id:bodyId,pick:filter==='body'?undefined:result,ref});
  }
  // Chạm hai lần: chọn cả khối dù bộ lọc đang là mặt, cạnh hay đỉnh.
  function pickBody(hit?:THREE.Intersection){
    const bodyId=hit?.object.userData.id;
    const b=bodies.find(v=>v.bodyId===bodyId);
    send({type:'cadPick',id:b?bodyId:null,whole:true,...(b?{ref:measureRef(b,'body',-1)}:{})});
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
      if(msg.type==='cadLabels'){
        dimOn=!!msg.enabled;
        if(UNITS.includes(msg.unit)&&msg.unit!==unit){unit=msg.unit;if(selection)highlight(selection.id,selection.pick);if(pins.length||probe.a)void refreshMeasures()}
        draw();
      }
      if(msg.type==='cadMeasure'){probe={a:msg.a??undefined,b:msg.b??undefined};pins=Array.isArray(msg.pins)?msg.pins:[];await refreshMeasures()}
      if(msg.type==='cadSection'){cutPlane=msg.enabled&&Number.isFinite(msg.offset)&&[0,1,2].includes(msg.axis)?{axis:msg.axis,offset:msg.offset,reverse:!!msg.reverse}:null;await refreshCaps()}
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
        for(const c of caps.children)c.visible=meshes.get(c.userData.id)?.visible??false;
        if(pinned.length||probed)drawMarks();
      }
      // Chiếu cạnh đã chọn lên mặt phẳng phác thảo, trả về dãy điểm 2D cục bộ.
      if(msg.type==='cadProjectEdge'){
        const b=bodies.find(v=>v.bodyId===msg.bodyId),edge=b?.edges[msg.edge];
        const plane=sanitizePlane(msg.plane)??XY;
        send(edge?{type:'cadProjected',points:projectPoints(plane,edge.points)}:{type:'cadProjected',error:'Hãy chọn một cạnh để chiếu.'});
      }
      if(msg.type==='cadDrawing'){
        // Mỗi hình lỗi riêng thì báo riêng, các hình còn lại vẫn lập được.
        const views:Record<string,ViewData|{error:string}>={};
        for(const [key,source] of Object.entries(msg.sources as Record<string,ViewSource>)){
          const ids=bodies.filter(b=>!source.body||b.bodyId===source.body).map(b=>b.bodyId);
          try{
            if(!ids.length)throw Error('Khối của hình chiếu không còn trong mô hình.');
            const args:unknown[]=[ids,source.direction,source.up];if(source.cut!==undefined)args.push(source.cut);
            views[key]={drawing:await bridge.call<ProjectedDrawing2D>('projectView2D',args),snaps:snapsOf(bodies,source)};
          }catch(e){views[key]={error:e instanceof Error?e.message:'Không chiếu được hình.'}}
        }
        const lists=Object.values(views).flatMap(v=>'snaps' in v?[v.snaps]:[]);
        send({type:'drawingReady',views,refs:snapRefs(bodies,lists),lost:lostRefs(bodies,Array.isArray(msg.refs)?msg.refs:[])});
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
