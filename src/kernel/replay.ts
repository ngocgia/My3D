import { decodeBase64 } from './transfer.ts';
import type { OcctAdapter } from './OcctAdapter.ts';
import type { TopologyMesh } from '../cad/kernelInterface.ts';
import type { CadFeature, TopoRef } from '../cad/schema.ts';
import type { ClosedProfile2D } from '../cad/sketch.ts';

export type Step = Extract<CadFeature,{type:'primitive'|'boolean'|'transform'|'patternLinear'|'patternCircular'|'mirror'|'splitBody'}>
  | {id:string; name:string; type:'fillet'|'chamfer'|'shell'|'offsetFace'; bodyId:string; index:number; value:number}
  | {id:string; name:string; type:'extrude'|'revolve'; points:[number,number][]; value:number}
  | {id:string; name:string; type:'import'; format:'step'|'brep'|'stl'; chunks:string[]}
  | {id:string; name:string; type:'delete'; bodyId:string};
export type Summary = Pick<TopologyMesh,'bodyId'|'volumeMm3'|'surfaceAreaMm2'|'boundingBox'> & {name:string};
export type PickInfo = {bodyId:string; edge:number; face:number; length:number; area:number};

// Mỗi lần dựng bắt đầu từ trạng thái rỗng. Chỉ nối hoặc bỏ bước ở cuối,
// để chỉ số mặt và cạnh luôn gắn với cùng chuỗi thao tác phía trước.
export async function replay(kernel:OcctAdapter, steps:Step[]) {
  if(steps.length>256) throw Error('Vượt giới hạn lịch sử.');
  kernel.disposeAll();
  const bodies=new Map<string,TopologyMesh>(), names=new Map<string,string>();
  for(const f of steps){
    let result:TopologyMesh[];
    switch(f.type){
      case 'import': {
        const blocks=f.chunks.map(decodeBase64);
        const data=new Uint8Array(blocks.reduce((n,b)=>n+b.length,0));
        let offset=0;
        for(const block of blocks){data.set(block,offset);offset+=block.length}
        result=await kernel.importFormat(data,f.format,f.id);
        break;
      }
      case 'primitive': result=[await kernel.createPrimitive(f)]; break;
      case 'boolean':
        result=await kernel.booleanOp(f);
        if(!f.keepOriginals) for(const id of f.toolBodyIds) bodies.delete(id);
        break;
      case 'delete': kernel.disposeBody(f.bodyId); bodies.delete(f.bodyId); continue;
      case 'transform': result=await kernel.transform(f); break;
      case 'mirror': result=await kernel.mirror(f); break;
      case 'patternLinear': result=await kernel.patternLinear(f); break;
      case 'patternCircular': result=await kernel.patternCircular(f); break;
      case 'splitBody': result=await kernel.splitBody(f); bodies.delete(f.bodyId); break;
      case 'extrude': case 'revolve': {
        const outer=f.points.map(([x,y])=>({x,y}));
        const area=outer.reduce((s,p,i)=>{const q=outer[(i+1)%outer.length];return s+p.x*q.y-p.y*q.x},0)/2;
        if(!area || outer.length>256) throw Error('Biên dạng không hợp lệ.');
        if(area<0) outer.reverse();
        const profile:ClosedProfile2D={id:f.id,outer,holes:[],areaMm2:Math.abs(area),centroid:{x:0,y:0},sourceEntityIds:[]};
        const common={id:f.id,name:f.name,suppressed:false,sketchFeatureId:f.id,profileIds:[f.id],mode:'new' as const,targetBodyIds:[]};
        result=f.type==='extrude'
          ?await kernel.extrude({origin:[0,0,0],normal:[0,0,1],xAxis:[1,0,0]},[profile],{...common,type:'extrude',distanceMm:f.value,symmetric:false,draftAngleDeg:0})
          :await kernel.revolve({origin:[0,0,0],normal:[0,-1,0],xAxis:[1,0,0]},[profile],{...common,type:'revolve',axisOrigin:[0,0,0],axisDirection:[0,0,1],angleDeg:f.value});
        break;
      }
      case 'fillet': case 'chamfer': case 'shell': case 'offsetFace': {
        const b=bodies.get(f.bodyId)!;
        const common={id:f.id,name:f.name,suppressed:false,bodyId:f.bodyId};
        if(f.type==='fillet'||f.type==='chamfer'){
          const edges:TopoRef[]=[{bodyId:f.bodyId,kind:'edge',entityId:b.edges[f.index].edgeId}];
          result=[f.type==='fillet'?await kernel.fillet({...common,type:'fillet',edges,radiusMm:f.value}):await kernel.chamfer({...common,type:'chamfer',edges,distanceMm:f.value})];
        }else{
          const faces:TopoRef[]=[{bodyId:f.bodyId,kind:'face',entityId:b.faces[f.index].faceId}];
          result=[f.type==='shell'?await kernel.shell({...common,type:'shell',openFaces:faces,thicknessMm:f.value,outward:false}):await kernel.offsetFace({...common,type:'offsetFace',faces,distanceMm:f.value})];
        }
        break;
      }
      default: throw Error('Bước không hợp lệ.');
    }
    for(const [i,m] of result.entries()){
      bodies.set(m.bodyId,m);
      if(!names.has(m.bodyId)) names.set(m.bodyId,f.name+(result.length>1?' '+(i+1):''));
    }
  }
  return [...bodies.values()].map(b=>({...b,name:names.get(b.bodyId)!}));
}
