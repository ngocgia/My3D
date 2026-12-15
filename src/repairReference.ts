import type { Step, PickInfo } from './kernel/replay.ts';
import { sigOf } from './topoRef.ts';

export function repairReference(step: Step, slot: number, pick: PickInfo): Step {
  const edge = step.type === 'fillet' || step.type === 'chamfer' || step.type === 'sweep';
  const index = edge ? pick.edge : pick.face;
  if (!Number.isInteger(index) || index < 0) throw Error(edge ? 'Hãy chọn một cạnh.' : 'Hãy chọn một mặt.');
  const ref = sigOf(edge ? 'edge' : 'face', pick);
  if (step.type === 'extrude' && step.until) {
    if (pick.bodyId !== step.until.bodyId || !pick.plane || slot !== 0)
      throw Error('Chọn mặt phẳng trên đúng vật thể đích.');
    return {...step, until: {bodyId: pick.bodyId, index, ref}};
  }
  // Mặt đích của bước thay mặt đứng sau mặt cần thay; bước chia khối chỉ có mặt chia.
  const other = step.type === 'splitBy' && slot === 0 ? step.tool : step.type === 'replaceFace' && slot === 1 ? step.toFace : undefined;
  if (other) {
    if (pick.bodyId !== other.bodyId) throw Error('Hãy chọn một mặt trên đúng vật thể chứa mặt đích.');
    const face = {bodyId: other.bodyId, index, ref};
    return step.type === 'splitBy' ? {...step, tool: face} : {...step, toFace: face} as Step;
  }
  if (step.type === 'sweep' && step.edges) {
    const {bodyId, items} = step.edges;
    if (pick.bodyId !== bodyId || !items[slot] || items.some((p,i) => i !== slot && p.index === index)) throw Error('Hãy chọn một cạnh khác trên đúng vật thể chứa đường dẫn.');
    return {...step, edges: {bodyId, items: items.map((p,i) => i === slot ? {index, ref} : p)}};
  }
  if (step.type !== 'fillet' && step.type !== 'chamfer' && step.type !== 'shell' && step.type !== 'offsetFace' && step.type !== 'draft' && step.type !== 'removeFace' && step.type !== 'hole' && step.type !== 'thread' && step.type !== 'splitFace' && step.type !== 'replaceFace') throw Error('Bước không có tham chiếu để sửa.');
  if (step.bodyId !== pick.bodyId) throw Error('Hãy chọn trên đúng vật thể cần sửa.');
  const more = step.type === 'hole' || step.type === 'thread' || step.type === 'replaceFace' ? undefined : step.more;
  // Mặt trung hòa của bước tạo độ dốc đứng sau các mặt cần nghiêng.
  const picks = [{index: step.index, ref: step.ref}, ...(more ?? []), ...(step.type === 'draft' ? [step.neutral] : [])];
  if (!picks[slot] || picks.some((p,i) => i !== slot && p.index === index)) throw Error('Lựa chọn không hợp lệ hoặc đã được dùng.');
  picks[slot] = {index, ref};
  const next = {...step, ...picks[0], ...(more ? {more: picks.slice(1, 1 + more.length)} : {})};
  return next.type === 'draft' ? {...next, neutral: picks[picks.length - 1]} : next;
}
