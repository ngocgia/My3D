import type { Step } from './replay.ts';
import type { OcctAdapter } from './OcctAdapter.ts';
import type { TopologyMesh } from '../cad/kernelInterface.ts';
import { readsOf } from '../historyOps.ts';

type Saved = { key: string; version: number; outputs: {id:string; bytes:Uint8Array}[]; cost:number };

// Mỗi kết quả phụ thuộc vào đúng phiên bản đầu vào, kể cả mặt đích và khối công cụ.
// Chỉ giữ BREP của lần dựng gần nhất. Không giữ lưới đã chuyển cho luồng vẽ.
export class ReplayCache {
  private entries = new Map<string,Saved>();
  private versions = new Map<string,number>();
  private counter = 0;
  private used = 0;
  hits = 0;
  readonly limit:number;
  constructor(limit = 4 * 1024 * 1024) { this.limit=limit; }
  begin(run: Step[]) {
    this.versions.clear();
    this.hits = 0;
    const ids = new Set(run.map(s=>s.id));
    for (const id of this.entries.keys()) if (!ids.has(id)) this.drop(id);
  }
  private drop(id:string) {
    const old=this.entries.get(id);
    if(old){this.used-=old.cost;this.entries.delete(id)}
  }
  key(step:Step) {
    const ids = step.type==='extrude' && step.through && !step.target
      ? [...this.versions.keys()] : readsOf(step);
    return JSON.stringify([step,ids.map(id=>[id,this.versions.get(id)])]);
  }
  private record(step:Step, outputs:{id:string}[], version:number) {
    if(step.type==='delete'||step.type==='splitBody'||step.type==='splitBy')this.versions.delete(step.bodyId);
    if(step.type==='boolean'&&!step.keepOriginals)for(const id of step.toolBodyIds)this.versions.delete(id);
    for(const out of outputs)this.versions.set(out.id,version);
  }
  async reuse(kernel:OcctAdapter, step:Step, key:string) {
    const saved=this.entries.get(step.id);
    if(!saved || saved.key!==key)return;
    this.hits++;
    const meshes:TopologyMesh[]=[];
    if(step.type==='splitBody'||step.type==='splitBy')kernel.disposeBody(step.bodyId);
    if(step.type==='boolean'&&!step.keepOriginals)for(const id of step.toolBodyIds)kernel.disposeBody(id);
    for(const {id,bytes} of saved.outputs)meshes.push(await kernel.restoreBrepBody(id,bytes));
    this.record(step,saved.outputs,saved.version);
    return meshes;
  }
  save(kernel:OcctAdapter, step:Step, key:string, result:TopologyMesh[]) {
    this.drop(step.id);
    const version=++this.counter;
    const ids=result.map(m=>({id:m.bodyId}));
    this.record(step,ids,version);
    let cost=key.length*2;
    if(step.type==='delete'||cost>=this.limit)return;
    const outputs:Saved['outputs']=[];
    try{
      for(const {id} of ids){
        const bytes=kernel.exportBrepBody(id);
        cost+=bytes.byteLength;
        if(cost>this.limit)return;
        outputs.push({id,bytes});
      }
    }catch{return}
    for(const id of this.entries.keys()){
      if(this.used+cost<=this.limit)break;
      this.drop(id);
    }
    this.entries.set(step.id,{key,version,outputs,cost});
    this.used+=cost;
  }
}
