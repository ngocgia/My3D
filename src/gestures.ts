// Phân loại cử chỉ chạm trong vùng vẽ: chạm, chạm hai lần, nhấn giữ, bút và chống chạm lòng bàn tay.
// Không phụ thuộc trình duyệt để kiểm thử được trong Node.
export type InputKind = 'pen' | 'touch' | 'mouse';
export type PointerSample = { id: number; kind: InputKind; x: number; y: number; t: number; w?: number; h?: number };
// passThrough: ngón bị loại sau khi đã bắt đầu (bút hạ xuống giữa chừng) — vẫn cho bộ điều khiển thấy lúc nhấc để dọn trạng thái.
export type UpResult = { reject: true; passThrough: boolean } | { reject: false; gesture: 'tap' | 'doubleTap' | 'none'; kind: InputKind };

export const TAP_SLOP = 8;          // px: dịch quá mức này thì không còn là chạm
export const DOUBLE_MS = 350;       // ms giữa hai lần chạm
export const DOUBLE_SLOP = 24;      // px giữa hai lần chạm
export const LONG_MS = 550;         // ms giữ yên để mở trình đơn
export const PEN_GRACE_MS = 400;    // ms sau khi nhấc bút vẫn bỏ qua ngón tay
export const PALM_SIZE = 36;        // px: vùng tiếp xúc lớn hơn coi là lòng bàn tay

type Active = { start: PointerSample; moved: boolean; long: boolean };

export function createGestureTracker() {
  const active = new Map<number, Active>();
  const rejected = new Set<number>();
  const dropped = new Set<number>();
  const pens = new Set<number>();
  let lastPenUp = -Infinity;
  let multi = false;
  let lastTap: { x: number; y: number; t: number; kind: InputKind } | null = null;

  const palm = (p: PointerSample) => p.kind === 'touch' && Math.max(p.w ?? 0, p.h ?? 0) > PALM_SIZE;
  return {
    get count() { return active.size; },
    get penDown() { return pens.size > 0; },
    isRejected: (id: number) => rejected.has(id) || dropped.has(id),
    // Ngón tay chạm khi bút đang tì hoặc vừa nhấc, hoặc vùng tiếp xúc quá lớn: bỏ qua hoàn toàn.
    down(p: PointerSample): { reject: boolean } {
      if (p.kind === 'touch' && (pens.size > 0 || p.t - lastPenUp < PEN_GRACE_MS || palm(p))) { rejected.add(p.id); return { reject: true }; }
      if (p.kind === 'pen') {
        pens.add(p.id);
        // Bút hạ xuống thì các ngón đang chạm (thường là lòng bàn tay) bị loại khỏi cử chỉ.
        for (const [id, a] of active) if (a.start.kind === 'touch') { active.delete(id); dropped.add(id); }
      }
      if (!active.size) multi = false;
      active.set(p.id, { start: p, moved: false, long: false });
      if (active.size > 1) multi = true;
      return { reject: false };
    },
    move(p: PointerSample): { reject: boolean; moved: boolean } {
      if (rejected.has(p.id) || dropped.has(p.id)) return { reject: true, moved: false };
      const a = active.get(p.id);
      if (a && !a.moved && Math.hypot(p.x - a.start.x, p.y - a.start.y) > TAP_SLOP) a.moved = true;
      return { reject: false, moved: !!a?.moved };
    },
    // Gọi khi hết thời gian giữ: trả về điểm nhấn giữ nếu chỉ một ngón, chưa dịch và chưa phát.
    longPress(now: number): PointerSample | null {
      if (active.size !== 1 || multi) return null;
      const [a] = active.values();
      if (a.moved || a.long || now - a.start.t < LONG_MS - 1) return null;
      a.long = true; lastTap = null;
      return a.start;
    },
    up(p: PointerSample): UpResult {
      if (rejected.delete(p.id)) return { reject: true, passThrough: false };
      if (dropped.delete(p.id)) return { reject: true, passThrough: true };
      if (pens.delete(p.id)) lastPenUp = p.t;
      const a = active.get(p.id);
      active.delete(p.id);
      const single = !multi;
      if (!active.size) multi = false;
      if (!a || !single || a.long || a.moved || Math.hypot(p.x - a.start.x, p.y - a.start.y) > TAP_SLOP) return { reject: false, gesture: 'none', kind: p.kind };
      const prev = lastTap;
      if (prev && p.t - prev.t <= DOUBLE_MS && Math.hypot(p.x - prev.x, p.y - prev.y) <= DOUBLE_SLOP) {
        lastTap = null;
        return { reject: false, gesture: 'doubleTap', kind: p.kind };
      }
      lastTap = { x: p.x, y: p.y, t: p.t, kind: p.kind };
      return { reject: false, gesture: 'tap', kind: p.kind };
    },
    cancel(id: number) {
      rejected.delete(id); dropped.delete(id); active.delete(id);
      if (pens.delete(id)) lastPenUp = -Infinity;
      if (!active.size) multi = false;
    },
  };
}
