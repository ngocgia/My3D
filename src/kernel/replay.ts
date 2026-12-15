import type { ReplayCache } from './replayCache.ts';
import { decodeBase64 } from './transfer.ts';
import type { OcctAdapter, Cutter } from './OcctAdapter.ts';
import {textRegions} from '../textOutline.ts';
import type {Rail} from '../loftRail.ts';
import type { TopologyMesh } from '../cad/kernelInterface.ts';
import type { CadFeature, TopoRef, PlaneFrame } from '../cad/schema.ts';
import {axes as planeAxes,toWorld} from '../sketchPlane.ts';
import {affine12,matrixOf} from '../transformMath.ts';
import {activeSteps} from '../historyOps.ts';
import {refProblem,type TopoSig} from '../topoRef.ts';
import {KernelError} from './OcctAdapter.ts';
// Cạnh hoặc mặt đã chọn trên một vật thể, kèm dấu nhận dạng.
type Picked = {index:number;ref?:TopoSig};
// Lỗi gắn với một bước lịch sử; lost: chỉ số cạnh hoặc mặt không còn trỏ đúng đối tượng.
export class StepError extends KernelError { readonly stepId:string; readonly lost:boolean; readonly slot:number; constructor(message:string,stepId:string,lost:boolean,slot=0){super(message,lost?'STALE_REFERENCE':'GEOMETRY_FAILED');this.stepId=stepId;this.lost=lost;this.slot=slot} }
import {makeProfile,profileFromRegion,type Section,type Outline,type Shape2D,type Point,type RegionData} from '../profiles.ts';
type Options={mode?:'new'|'union'|'subtract'|'intersect';target?:string};

// suppressed: tạm tắt bước; stop: điểm dừng lịch sử, các bước sau nó chưa được dựng;
// exprs: công thức theo biến của từng thông số (bộ dựng chỉ đọc giá trị số).
export type StepFlags = {suppressed?:boolean; stop?:boolean; exprs?:Record<string,string>};
export type Step = (Extract<CadFeature,{type:'primitive'|'boolean'|'transform'|'patternLinear'|'patternCircular'|'mirror'|'splitBody'}>
  // ref: dấu nhận dạng cạnh hoặc mặt lúc chọn, để phát hiện mất tham chiếu sau khi sửa bước phía trước.
  // more: các cạnh hoặc mặt thêm trên cùng vật thể (bo, vát, khoét nhiều chỗ một bước); value2: khoảng vát thứ hai, hoặc bán kính ở cuối cạnh khi bo bán kính thay đổi; outward: khoét vỏ ra ngoài.
  | {id:string; name:string; type:'fillet'|'chamfer'|'shell'|'offsetFace'; bodyId:string; index:number; value:number; ref?:TopoSig; more?:{index:number;ref?:TopoSig}[]; value2?:number; outward?:boolean}
  // Tạo độ dốc: value là góc, neutral là mặt trung hòa giữ nguyên tiết diện. Góc dương thu nhỏ dần khi rời mặt trung hòa.
  | {id:string; name:string; type:'draft'; bodyId:string; index:number; ref?:TopoSig; more?:Picked[]; value:number; neutral:Picked}
  // Xóa các mặt của một lỗ, gờ, cạnh bo hoặc cạnh vát rồi vá kín.
  | {id:string; name:string; type:'removeFace'; bodyId:string; index:number; ref?:TopoSig; more?:Picked[]}
  // Lỗ tròn trên mặt phẳng: at là vị trí theo hệ trục của mặt, value là chiều sâu (bỏ qua khi through).
  | {id:string; name:string; type:'hole'; bodyId:string; index:number; ref?:TopoSig; at:Point; diameter:number; value:number; through?:boolean}
  // taper: góc nghiêng mặt bên (°), dương thì nhỏ dần; second: khoảng đùn về phía ngược lại; through: xuyên hết vật thể đích; until: đùn tới một mặt phẳng song song.
  | ({id:string; name:string; type:'extrude'|'revolve'; points:Point[]; kind?:Shape2D; value:number; symmetric?:boolean; z?:number; regions?:RegionData[]; plane?:PlaneFrame; second?:number; through?:boolean; until?:{bodyId:string;index:number;ref?:TopoSig}; taper?:number}&Options)
  | ({id:string; name:string; type:'loft'; sections:Section[];ruled:boolean; centre?:Rail; guides?:Rail[]}&Options)
  // curve: đường dẫn là cung qua ba điểm hoặc đường cong trơn qua mọi điểm; edges: quét theo chuỗi cạnh vật thể, path để trống.
  | ({id:string; name:string; type:'sweep'; outline:Outline; path:Point[]; curve?:'arc'|'spline'; edges?:{bodyId:string;items:Picked[]}}&Options)
  // Quay xoắn ốc quanh trục Y của mặt phác thảo (trục Z khi dùng mặt mặc định).
  | ({id:string; name:string; type:'helix'; outline:Outline; pitch:number; turns:number; left?:boolean; plane?:PlaneFrame}&Options)
  // Chia mặt bằng nét chiếu vuông góc mặt phác thảo; chia khối bằng nét hoặc bằng một mặt của vật thể khác.
  | {id:string; name:string; type:'splitFace'; bodyId:string; index:number; ref?:TopoSig; more?:Picked[]; cutter:Cutter}
  | {id:string; name:string; type:'splitBy'; bodyId:string; cutter?:Cutter; tool?:{bodyId:string}&Picked}
  | {id:string; name:string; type:'replaceFace'; bodyId:string; index:number; ref?:TopoSig; toFace:{bodyId:string}&Picked}
  // Chữ 3D: size là chiều cao chữ in hoa, value là chiều dày, at là góc trái chân dòng đầu.
  | ({id:string; name:string; type:'text'; text:string; size:number; value:number; at:Point; z?:number; plane?:PlaneFrame}&Options)
  // Ren cắt trên mặt trụ: value là chiều dài ren tính từ một đầu, flip: bắt đầu từ đầu kia.
  | {id:string; name:string; type:'thread'; bodyId:string; index:number; ref?:TopoSig; value:number; pitch:number; depth:number; left?:boolean; flip?:boolean}
  | {id:string; name:string; type:'import'; format:'step'|'brep'|'stl'; chunks:string[];outputBodyId?:string}
  | {id:string; name:string; type:'delete'; bodyId:string}
  // Biến đổi có tỷ lệ riêng từng trục: tỷ lệ quanh tâm, xoay X, Y, Z quanh tâm rồi dịch.
  | {id:string; name:string; type:'transformAxes'; bodyIds:string[]; translationMm:[number,number,number]; rotationDeg:[number,number,number]; pivotMm:[number,number,number]; scaleAxes:[number,number,number]; copy:boolean; axisRotation?:{origin:[number,number,number];direction:[number,number,number];deg:number}}) & StepFlags;
export type Summary = Pick<TopologyMesh,'bodyId'|'volumeMm3'|'surfaceAreaMm2'|'boundingBox'> & {name:string};
export type PickInfo = import('../topoRef.ts').PickRefs & {cylinder?:{axis:import('../construct.ts').Axis;radius:number;at:[number,number,number]}; at?:[number,number,number]; edgePlane?:PlaneFrame; approximate?:boolean; bodyId:string; edge:number; face:number; vertex?:number; length:number; area:number; plane?:PlaneFrame; point?:[number,number,number]; axis?:[[number,number,number],[number,number,number]]};

// Luôn bắt đầu từ mô hình rỗng để phép dịch và xoay không bị cộng dồn.
export async function replay(kernel:OcctAdapter, steps:Step[], cache?:ReplayCache) {
  if(steps.length>256) throw Error('Vượt giới hạn lịch sử.');
  kernel.disposeAll();
  const bodies=new Map<string,TopologyMesh>(), names=new Map<string,string>();
  // Mặt trên một vật thể khác mà bước dùng làm mặt đích hoặc mặt chia.
  const otherFace=(f:Step,at:{bodyId:string}&Picked,slot:number):TopoRef=>{
    const b=bodies.get(at.bodyId);
    if(!b)throw new StepError(`Bước "${f.name}": không còn vật thể chứa mặt đích.`,f.id,false);
    const problem=refProblem(b,'face',at.index,at.ref);
    if(problem)throw new StepError(`Bước "${f.name}" mất tham chiếu mặt đích: ${problem}. Hãy chọn lại.`,f.id,true,slot);
    return {bodyId:b.bodyId,kind:'face',entityId:b.faces[at.index].faceId};
  };
  const {run}=activeSteps(steps);
  cache?.begin(run);
  for(const f of run){
    let result:TopologyMesh[];
    try{
    const key=cache?.key(f)??'';
    const saved=await cache?.reuse(kernel,f,key);
    if(saved)result=saved;
    else {
    switch(f.type){
      case 'import': {
        const blocks=f.chunks.map(decodeBase64);
        const data=new Uint8Array(blocks.reduce((n,b)=>n+b.length,0));
        let offset=0;
        for(const block of blocks){data.set(block,offset);offset+=block.length}
        if(f.outputBodyId){
          if(f.format!=='brep'||bodies.has(f.outputBodyId))throw Error('Khối hợp nhất không hợp lệ hoặc trùng mã.');
          result=[await kernel.restoreBrepBody(f.outputBodyId,data)];
        }else result=await kernel.importFormat(data,f.format,f.id);
        break;
      }
      case 'primitive': result=[await kernel.createPrimitive(f)]; break;
      case 'boolean':
        result=await kernel.booleanOp(f);
        break;
      case 'delete': kernel.disposeBody(f.bodyId); result=[]; break;
      case 'transform': result=await kernel.transform(f); break;
      case 'transformAxes': result=await kernel.transformMatrix({id:f.id,bodyIds:f.bodyIds,copy:f.copy,matrix:affine12(matrixOf({translation:f.translationMm,rotationDeg:f.rotationDeg,pivot:f.pivotMm,scale:1,scaleAxes:f.scaleAxes,axisRotation:f.axisRotation}))}); break;
      case 'mirror': result=await kernel.mirror(f); break;
      case 'patternLinear': result=await kernel.patternLinear(f); break;
      case 'patternCircular': result=await kernel.patternCircular(f); break;
      case 'splitBody': result=await kernel.splitBody(f); break;
      case 'splitBy': result=await kernel.splitBy({id:f.id,bodyId:f.bodyId,...(f.tool?{tool:otherFace(f,f.tool,0)}:{cutter:f.cutter})}); break;
      case 'loft':case 'sweep':case 'helix':case 'text':case 'extrude':case 'revolve': {
        const common={id:f.id,name:f.name,suppressed:false,sketchFeatureId:f.id,profileIds:[f.id],mode:f.mode??'new',targetBodyIds:f.target?[f.target]:[]};
        if(f.type==='loft'){
          const sections=f.sections.map(({outline,z,plane},i)=>({plane:plane??{origin:[0,0,z],normal:[0,0,1],xAxis:[1,0,0]} as PlaneFrame,profile:makeProfile(outline,String(i))}));
          // Chỉ các tầng nằm ngang liền nhau mới phải tăng cao độ; mặt cắt trên mặt phẳng riêng theo đúng thứ tự đã lưu.
          if(f.sections.some((sec,i)=>i>0&&!sec.plane&&!f.sections[i-1].plane&&sec.z<=f.sections[i-1].z))throw Error('Cao độ phải tăng dần.');
          if(f.centre||f.guides?.length){
            if(f.sections.some(s=>s.plane))throw Error('Nối theo đường dẫn chỉ dùng mặt cắt vẽ trên mặt phẳng XY.');
            result=await kernel.loftRails({...common,type:'loft',sections:[],guideEntityIds:[]},sections.map(({profile},i)=>({z:f.sections[i].z,profile})),f.centre?{centre:f.centre}:{guides:f.guides});
            break;
          }
          result=await kernel.loft({...common,type:'loft',sections:sections.map(({profile})=>({sketchFeatureId:f.id,profileId:profile.id})),guideEntityIds:[]},sections,f.ruled);
          break;
        }
        if(f.type==='sweep'){
          let spine:TopoRef[]|undefined;
          if(f.edges){
            const b=bodies.get(f.edges.bodyId);
            if(!b)throw new StepError(`Bước "${f.name}": không còn vật thể chứa đường dẫn.`,f.id,false);
            for(const [slot,p] of f.edges.items.entries()){
              const problem=refProblem(b,'edge',p.index,p.ref);
              if(problem)throw new StepError(`Bước "${f.name}" mất tham chiếu cạnh dẫn thứ ${slot+1}: ${problem}. Hãy chọn lại.`,f.id,true,slot);
            }
            spine=f.edges.items.map(p=>({bodyId:b.bodyId,kind:'edge',entityId:b.edges[p.index].edgeId}));
          }
          result=await kernel.sweep({...common,type:'sweep',profileSketchId:f.id,profileId:f.id,pathSketchId:f.id,pathEntityIds:f.path.map((_,i)=>String(i))},makeProfile(f.outline,f.id),f.path.map(([x,z])=>[x,0,z]),f.curve,spine);
          break;
        }
        if(f.type==='text'){
          const plane:PlaneFrame=f.plane??{origin:[0,0,0],normal:[0,0,1],xAxis:[1,0,0]},a=planeAxes(plane);
          const origin=a.o.map((v,i)=>v+a.z[i]*(f.z??0)) as PlaneFrame['origin'];
          result=await kernel.text({...common,type:'extrude',profileIds:[],distanceMm:f.value,symmetric:false,draftAngleDeg:0},{origin,normal:a.z,xAxis:a.x},textRegions(f.text,f.size,f.at));
          break;
        }
        if(f.type==='helix'){
          const a=f.plane?planeAxes(f.plane):undefined,plane:PlaneFrame=a?{origin:a.o,normal:a.z,xAxis:a.x}:{origin:[0,0,0],normal:[0,-1,0],xAxis:[1,0,0]};
          result=await kernel.helix({...common,type:'revolve',axisOrigin:plane.origin,axisDirection:a?a.y:[0,0,1],angleDeg:360},plane,makeProfile(f.outline,f.id),f.pitch,f.turns,!!f.left);
          break;
        }
        // Nhiều vùng kín (có thể có lỗ) được đùn hoặc quay cùng lúc; không có thì dùng một biên dạng.
        const profiles=f.regions?.length?f.regions.map((r,i)=>profileFromRegion(r,f.id+':'+i)):[makeProfile({kind:f.kind??'polygon',points:f.points},f.id)];
        // Mặt phẳng phác thảo tùy chỉnh: đùn dời theo pháp tuyến một đoạn z, quay quanh trục Y cục bộ qua gốc.
        const frame=f.plane?planeAxes(f.plane):undefined;
        const extrudePlane:PlaneFrame=frame?{origin:frame.o.map((v,i)=>v+frame.z[i]*(f.z??0)) as PlaneFrame['origin'],normal:frame.z,xAxis:frame.x}:{origin:[0,0,f.z??0],normal:[0,0,1],xAxis:[1,0,0]};
        let distance=f.value,symmetric=!!f.symmetric,second=f.type==='extrude'?f.second??0:0;
        if(f.type==='extrude'&&f.until){
          // Đùn tới mặt: khoảng cách có dấu từ mặt phác thảo tới mặt đích, tính lại mỗi lần dựng.
          const tb=bodies.get(f.until.bodyId);
          if(!tb)throw new StepError(`Bước "${f.name}": không còn vật thể chứa mặt đích.`,f.id,false);
          const problem=refProblem(tb,'face',f.until.index,f.until.ref);
          if(problem)throw new StepError(`Bước "${f.name}" mất tham chiếu mặt đích: ${problem}. Hãy chọn lại.`,f.id,true);
          const pf=tb.faces[f.until.index].planeFrame;
          if(!pf)throw new StepError(`Bước "${f.name}": mặt đích phải là mặt phẳng.`,f.id,false);
          const n=extrudePlane.normal,ln=Math.hypot(...n),m=Math.hypot(...pf.normal);
          if(Math.abs(n.reduce((a,v,i)=>a+v*pf.normal[i],0))/(ln*m)<0.999)throw new StepError(`Bước "${f.name}": mặt đích phải song song với mặt phác thảo.`,f.id,false);
          distance=pf.origin.reduce((a,v,i)=>a+(v-extrudePlane.origin[i])*n[i]/ln,0);
          if(Math.abs(distance)<1e-6)throw new StepError(`Bước "${f.name}": mặt đích trùng mặt phác thảo.`,f.id,false);
          symmetric=false;second=0;
        }
        if(f.type==='extrude'&&f.through){
          // Xuyên hết: đùn hai phía đủ dài để vượt qua hộp bao của vật thể đích (hoặc mọi vật thể).
          const list=f.target&&bodies.get(f.target)?[bodies.get(f.target)!]:[...bodies.values()];
          if(!list.length)throw new StepError(`Bước "${f.name}": chưa có vật thể để đùn xuyên.`,f.id,false);
          const n=extrudePlane.normal,ln=Math.hypot(...n);let reach=1;
          for(const b of list){
            const c=b.boundingBox.min.map((v,i)=>(v+b.boundingBox.max[i])/2),diag=Math.hypot(...b.boundingBox.max.map((v,i)=>v-b.boundingBox.min[i]));
            reach=Math.max(reach,Math.abs(c.reduce((a,v,i)=>a+(v-extrudePlane.origin[i])*n[i]/ln,0))+diag);
          }
          distance=2*reach+2;symmetric=true;second=0;
        }
        result=f.type==='extrude'
          ?await kernel.extrude(extrudePlane,profiles,{...common,profileIds:profiles.map(p=>p.id),type:'extrude',distanceMm:distance,symmetric,draftAngleDeg:f.taper??0,...(second>0?{secondDistanceMm:second}:{})})
          :await kernel.revolve(frame?{origin:frame.o,normal:frame.z,xAxis:frame.x}:{origin:[0,0,0],normal:[0,-1,0],xAxis:[1,0,0]},profiles,{...common,profileIds:profiles.map(p=>p.id),type:'revolve',axisOrigin:frame?frame.o:[0,0,0],axisDirection:frame?frame.y:[0,0,1],angleDeg:f.value});
        break;
      }
      case 'fillet': case 'chamfer': case 'shell': case 'offsetFace': case 'draft': case 'removeFace': case 'hole': case 'thread': case 'splitFace': case 'replaceFace': {
        const b=bodies.get(f.bodyId);
        if(!b)throw new StepError(`Bước "${f.name}": không còn vật thể cần sửa.`,f.id,false);
        const kind=f.type==='fillet'||f.type==='chamfer'?'edge':'face',picks:Picked[]=[{index:f.index,ref:f.ref},...(f.type!=='hole'&&f.type!=='thread'&&f.type!=='replaceFace'?f.more??[]:[]),...(f.type==='draft'?[f.neutral]:[])];
        for(const [slot,p] of picks.entries()){
          const problem=refProblem(b,kind,p.index,p.ref);
          if(problem)throw new StepError(`Bước "${f.name}" mất tham chiếu ${kind==='edge'?'cạnh':'mặt'} thứ ${slot+1}: ${problem}. Hãy chọn lại.`,f.id,true,slot);
        }
        if(f.type==='offsetFace'&&picks.length>1)throw new StepError(`Bước "${f.name}": dịch mặt chỉ nhận một mặt mỗi bước.`,f.id,false);
        const faceRefs=(list:Picked[]):TopoRef[]=>list.map(p=>({bodyId:f.bodyId,kind:'face',entityId:b.faces[p.index].faceId}));
        if(f.type==='removeFace'){result=[await kernel.removeFaces({faces:faceRefs(picks)})];break}
        if(f.type==='splitFace'){result=[await kernel.splitFace({faces:faceRefs(picks),cutter:f.cutter})];break}
        if(f.type==='replaceFace'){result=[await kernel.replaceFace({face:faceRefs(picks)[0],target:otherFace(f,f.toFace,1)})];break}
        if(f.type==='hole'){
          const pf=b.faces[f.index].planeFrame;
          if(!pf)throw new StepError(`Bước "${f.name}": chỉ đặt lỗ trên mặt phẳng.`,f.id,false);
          const origin=toWorld(pf,f.at);
          // Xuyên hết: sâu hơn góc xa nhất của hộp bao, tính lại mỗi lần dựng.
          const far=Math.hypot(...origin.map((v,i)=>Math.max(Math.abs(v-b.boundingBox.min[i]),Math.abs(v-b.boundingBox.max[i]))));
          result=[await kernel.hole({bodyId:f.bodyId,origin,normal:pf.normal,diameterMm:f.diameter,depthMm:f.through?far+1:f.value})];
          break;
        }
        if(f.type==='thread'){
          const face=b.faces[f.index];
          if(face.surfaceType!=='cylinder'||!face.axis||!face.radiusMm)throw new StepError(`Bước "${f.name}": ren chỉ đặt trên mặt trụ.`,f.id,false);
          const {origin:o,direction:d}=face.axis;let lo=Infinity,hi=-Infinity,facing=0;
          // Khoảng dọc trục và phía hở của mặt lấy từ lưới: pháp tuyến hướng về trục nghĩa là mặt trong của lỗ.
          for(let i=3*face.startTriangle;i<3*(face.startTriangle+face.triangleCount);i++){
            const k=3*b.indices[i],v=[0,1,2].map(j=>b.positions[k+j]-o[j]),t=v[0]*d[0]+v[1]*d[1]+v[2]*d[2];
            lo=Math.min(lo,t);hi=Math.max(hi,t);facing+=[0,1,2].reduce((sum,j)=>sum+(v[j]-t*d[j])*b.normals[k+j],0);
          }
          const full=f.value>=hi-lo-1e-6,[from,to]=full?[lo,hi]:f.flip?[lo,lo+f.value]:[hi-f.value,hi];
          result=[await kernel.thread({bodyId:f.bodyId,axis:face.axis,radius:face.radiusMm,inner:facing<0,from,to,pitch:f.pitch,depth:f.depth,left:!!f.left})];
          break;
        }
        if(f.type==='draft'){
          const neutral=b.faces[f.neutral.index].planeFrame,sides=picks.slice(0,-1);
          if(!neutral)throw new StepError(`Bước "${f.name}": mặt trung hòa phải là mặt phẳng.`,f.id,false);
          if(sides.some(p=>p.index===f.neutral.index))throw new StepError(`Bước "${f.name}": mặt trung hòa không được nằm trong các mặt cần nghiêng.`,f.id,false);
          result=[await kernel.draft({id:f.id,name:f.name,suppressed:false,type:'draft',faces:faceRefs(sides),pullDirection:neutral.normal.map(v=>-v) as PlaneFrame['normal'],neutralOrigin:neutral.origin,angleDeg:f.value})];
          break;
        }
        const common={id:f.id,name:f.name,suppressed:false,bodyId:f.bodyId};
        if(f.type==='fillet'&&f.value2!==undefined){
          if(picks.length>1)throw new StepError(`Bước "${f.name}": bo bán kính thay đổi chỉ nhận một cạnh mỗi bước.`,f.id,false);
          result=[await kernel.filletVariable({edge:{bodyId:f.bodyId,kind:'edge',entityId:b.edges[f.index].edgeId},startMm:f.value,endMm:f.value2})];
          break;
        }
        if(f.type==='fillet'||f.type==='chamfer'){
          const edges:TopoRef[]=picks.map(p=>({bodyId:f.bodyId,kind:'edge',entityId:b.edges[p.index].edgeId}));
          result=[f.type==='fillet'?await kernel.fillet({...common,type:'fillet',edges,radiusMm:f.value}):await kernel.chamfer({...common,type:'chamfer',edges,distanceMm:f.value,...(f.value2!==undefined?{secondDistanceMm:f.value2}:{})})];
        }else{
          const faces=faceRefs(picks);
          result=[f.type==='shell'?await kernel.shell({...common,type:'shell',openFaces:faces,thicknessMm:f.value,outward:!!f.outward}):await kernel.offsetFace({...common,type:'offsetFace',faces,distanceMm:f.value})];
        }
        break;
      }
      default: throw Error('Bước không hợp lệ.');
    }
    cache?.save(kernel,f,key,result);
    }
    if(f.type==='delete'||f.type==='splitBody'||f.type==='splitBy')bodies.delete(f.bodyId);
    if(f.type==='boolean'&&!f.keepOriginals)for(const id of f.toolBodyIds)bodies.delete(id);
    }catch(error){
      if(error instanceof StepError)throw error;
      // Thông báo kiểm tra do chính bộ dựng lại viết (Error thường) và lỗi nhân dựng hình được giữ nguyên; lỗi lạ thì báo chung.
      const why=error instanceof KernelError||(error instanceof Error&&error.constructor===Error)?(error as Error).message:'không dựng được với thông số hiện tại';
      throw new StepError(`Bước "${f.name}": ${why}`,f.id,false);
    }
    for(const [i,m] of result.entries()){
      bodies.set(m.bodyId,m);
      if(!names.has(m.bodyId)) names.set(m.bodyId,f.name+(result.length>1?' '+(i+1):''));
    }
  }
  return [...bodies.values()].map(b=>({...b,name:names.get(b.bodyId)!}));
}
