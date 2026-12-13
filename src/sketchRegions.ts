// Tìm vùng kín từ toàn bộ nét phác thảo (kể cả các đoạn rời ghép thành vòng) bằng bộ tìm vùng
// có sẵn ở src/cad/sketch.ts; vòng nằm trong vòng khác thành lỗ. Nét dựng phụ không chia vùng.
import { detectClosedProfiles, pointInPolygon, type SketchDocument } from './cad/sketch.ts';
import type { Point, RegionData } from './profiles.ts';
import { isClosed, strokeVertices, type SketchDraft } from './sketchDoc.ts';

export type Region = RegionData & { key: string; areaMm2: number };
const CIRCLE_SEGMENTS = 48;

export function regionsOf(draft: SketchDraft): Region[] {
  const doc: SketchDocument = { id: 'vung', points: [], entities: [], constraints: [] };
  const circles = new Map<string, { cx: number; cy: number; r: number }>();
  for (const s of draft.strokes) {
    if (s.construction) continue;
    if (s.kind === 'circle') {
      const [[cx, cy], [x, y]] = s.points, r = Math.hypot(x - cx, y - cy), id = s.id + '/c';
      doc.points.push({ id: s.id + ':0', x: cx, y: cy });
      doc.entities.push({ id, type: 'circle', centerId: s.id + ':0', radius: r, construction: false });
      circles.set(id, { cx, cy, r });
      continue;
    }
    let v: Point[];
    try { v = strokeVertices(s); } catch { continue; }
    v.forEach(([x, y], i) => doc.points.push({ id: s.id + ':' + i, x, y }));
    const n = v.length, closed = isClosed(s) && n > 2;
    for (let i = 0; i < n - 1 + (closed ? 1 : 0); i++) doc.entities.push({ id: s.id + '/e' + i, type: 'line', startId: s.id + ':' + i, endId: s.id + ':' + ((i + 1) % n), construction: false });
  }
  let found;
  try { found = detectClosedProfiles(doc, CIRCLE_SEGMENTS); } catch { return []; }
  return found.filter(p => p.areaMm2 > 1e-6).slice(0, 64).map(p => {
    const outer = p.outer.map(q => [q.x, q.y] as Point), holes = p.holes.map(h => h.map(q => [q.x, q.y] as Point));
    // Biên ngoài là đúng một đường tròn thì giữ đường tròn chính xác.
    const circle = outer.length === CIRCLE_SEGMENTS && p.sourceEntityIds.map(id => circles.get(id)).find(c => c && outer.every(([x, y]) => Math.abs(Math.hypot(x - c.cx, y - c.cy) - c.r) < 1e-6));
    const region: Region = { outer, key: [p.centroid.x, p.centroid.y, p.areaMm2].map(n => Math.round(n * 1000) / 1000).join(','), areaMm2: p.areaMm2 };
    if (holes.length) region.holes = holes;
    if (circle) region.oval = { cx: circle.cx, cy: circle.cy, rx: circle.r, ry: circle.r };
    return region;
  });
}
const inside = (p: Point, ring: Point[]) => pointInPolygon({ x: p[0], y: p[1] }, ring.map(([x, y]) => ({ x, y })));
// Vùng nhỏ nhất chứa điểm chạm và điểm không nằm trong lỗ của vùng đó.
export function regionAt(regions: Region[], p: Point): Region | null {
  let best: Region | null = null;
  for (const r of regions) if (inside(p, r.outer) && !(r.holes ?? []).some(h => inside(p, h)) && (!best || r.areaMm2 < best.areaMm2)) best = r;
  return best;
}
// Dữ liệu vùng gọn để lưu vào bước đùn hoặc quay.
export const regionData = (r: Region): RegionData => ({ outer: r.oval ? [] : r.outer, ...(r.holes ? { holes: r.holes } : {}), ...(r.oval ? { oval: r.oval } : {}) });
