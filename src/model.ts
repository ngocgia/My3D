export type Solid = { id: string; name: string; kind: 'box' | 'cylinder'; width: number; height: number; depth: number; x: number; y: number; z: number };
export type Project = { version: 1; name: string; solids: Solid[] };
export const initialProject: Project = { version: 1, name: 'Thiết kế đầu tiên', solids: [] };
export function validProject(value: unknown): value is Project {
  const p = value as Project;
  return !!p && p.version === 1 && typeof p.name === 'string' && p.name.length <= 80 && Array.isArray(p.solids) && p.solids.length <= 500 && p.solids.every(s =>
    !!s && typeof s.id === 'string' && s.id.length > 0 && typeof s.name === 'string' && s.name.length <= 200 && ['box', 'cylinder'].includes(s.kind) &&
    [s.width, s.height, s.depth].every(n => Number.isFinite(n) && n > 0 && n <= 10000) &&
    [s.x, s.y, s.z].every(n => Number.isFinite(n) && Math.abs(n) <= 100000)) && new Set(p.solids.map(s => s.id)).size === p.solids.length;
}
