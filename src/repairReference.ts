import type { Step, PickInfo } from './kernel/replay.ts';
import { sigOf } from './topoRef.ts';

export function repairReference(step: Step, slot: number, pick: PickInfo): Step {
  const edge = step.type === 'fillet' || step.type === 'chamfer';
  const index = edge ? pick.edge : pick.face;
  if (!Number.isInteger(index) || index < 0) throw Error(edge ? 'Hãy chọn một cạnh.' : 'Hãy chọn một mặt.');
  const ref = sigOf(edge ? 'edge' : 'face', pick);
  if (step.type === 'extrude' && step.until) {
    if (pick.bodyId !== step.until.bodyId || !pick.plane || slot !== 0)
      throw Error('Chọn mặt phẳng trên đúng vật thể đích.');
    return {...step, until: {bodyId: pick.bodyId, index, ref}};
  }
  if (!edge && step.type !== 'shell' && step.type !== 'offsetFace') throw Error('Bước không có tham chiếu để sửa.');
  if (step.bodyId !== pick.bodyId) throw Error('Hãy chọn trên đúng vật thể cần sửa.');
  const picks = [{index: step.index, ref: step.ref}, ...(step.more ?? [])];
  if (!picks[slot] || picks.some((p,i) => i !== slot && p.index === index)) throw Error('Lựa chọn không hợp lệ hoặc đã được dùng.');
  picks[slot] = {index, ref};
  return {...step, ...picks[0], ...(step.more ? {more: picks.slice(1)} : {})};
}
