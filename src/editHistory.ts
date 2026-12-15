// Mỗi mục giữ tham chiếu đến mảng bước bất biến, không sao chép dữ liệu BREP hoặc lưới.
import type { Step } from './kernel/replay.ts';
import { activeSteps, creates, readsOf } from './historyOps.ts';
import { modifiedBodies, type ItemState } from './itemState.ts';

export type EditState = { steps: Step[]; variables: ItemState['variables'] };
export type EditHistory = { past: EditState[]; future: EditState[] };
export const emptyHistory = (): EditHistory => ({ past: [], future: [] });
export const MAX_EDITS = 64;

// Chỉ đưa kết quả vào bộ nhớ sau khi dựng hình và lưu thành công.
export function advance(history: EditHistory, current: EditState, action: 'edit'|'undo'|'redo'): EditHistory {
  const { past, future } = history;
  if (action === 'undo') return past.length ? { past: past.slice(0, -1), future: [...future, current] } : history;
  if (action === 'redo' && !future.length) return history;
  return { past: [...past.slice(1 - MAX_EDITS), current], future: action === 'redo' ? future.slice(0, -1) : [] };
}

// Đi ngược chuỗi tạo khối để bảo vệ cả công cụ cắt, mặt đích và nguồn của bản sao.
// Không chặn các bước chỉ đọc khối khóa để tạo một khối độc lập.
function chain(run: Step[], bodyId: string): Step[] {
  const needed = new Set([bodyId]), result: Step[] = [];
  for (let i = run.length - 1; i >= 0; i--) {
    const step = run[i];
    if (!modifiedBodies(step).some(id => needed.has(id)) && ![...needed].some(id => creates(step, id))) continue;
    result.push(step);
    if (step.type === 'primitive' || step.type === 'import') continue;
    if (['extrude','revolve','loft','sweep','helix','text'].includes(step.type) && !modifiedBodies(step).length) {
      if ('until' in step && step.until) needed.add(step.until.bodyId);
      if ('edges' in step && step.edges) needed.add(step.edges.bodyId);
      continue;
    }
    for (const id of readsOf(step)) needed.add(id);
  }
  return result;
}

export function affectedLocks(before: Step[], after: Step[], items: ItemState, liveIds: string[]): string[] {
  const locks = liveIds.filter(id => items.bodies[id]?.locked);
  if (!locks.length) return [];
  const oldRun = activeSteps(before).run, newRun = activeSteps(after).run;
  // Vị trí điểm dừng chỉ quan trọng nếu làm thay đổi danh sách bước được thực thi.
  const key = (step: Step) => JSON.stringify(step, (k, v) => k === 'stop' ? undefined : v);
  return locks.filter(id => {
    const a = chain(oldRun, id), b = chain(newRun, id);
    return a.length !== b.length || a.some((step, i) => step !== b[i] && key(step) !== key(b[i]));
  });
}
