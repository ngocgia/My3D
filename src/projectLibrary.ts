// Thư viện nhiều dự án CAD lưu cục bộ. Mỗi dự án có mã riêng và khóa lưu bước riêng,
// nên sửa, nhân bản hoặc xóa một dự án không chạm tới dữ liệu của dự án khác.
import type { Step } from './kernel/replay';
import { parseMy3dFile, MAX_LOCAL_CAD_CHARS } from './cadFile.ts';

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys?(): Promise<readonly string[]>;
}
export type ProjectEntry = { id: string; name: string; createdAt: number; updatedAt: number; stepCount: number };
type Index = { version: 1; activeId: string | null; projects: ProjectEntry[] };

export const LIBRARY_KEY = 'my3d.library.v1';
export const LEGACY_STEPS_KEY = 'my3d.cad.steps.1';
const STEPS_PREFIX = 'my3d.cad.project.';
export const stepsKey = (id: string) => STEPS_PREFIX + id + '.steps';
export const MAX_PROJECTS = 200;
const DEFAULT_NAME = 'Thiết kế của tôi';

function cleanName(name: string): string {
  const value = name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80);
  return value || DEFAULT_NAME;
}
function validEntry(v: unknown): v is ProjectEntry {
  const e = v as ProjectEntry;
  return !!e && typeof e.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(e.id) && typeof e.name === 'string'
    && [e.createdAt, e.updatedAt, e.stepCount].every(n => Number.isFinite(n) && n >= 0);
}
// Kiểm tra bước đã lưu bằng cùng bộ kiểm tra như khi mở tệp .my3d.
export function checkSteps(steps: unknown): Step[] {
  const result = parseMy3dFile(JSON.stringify({ format: 'my3d-cad', version: 1, unit: 'mm', name: DEFAULT_NAME, steps }));
  if (!result.ok) throw Error(result.error);
  return result.document.steps;
}

export class ProjectLibrary {
  private index: Index | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly storage: KeyValueStorage;
  private readonly now: () => number;
  private sequence = 0;
  constructor(storage: KeyValueStorage, now = () => Date.now()) { this.storage = storage; this.now = now; }

  // Các thao tác ghi chạy tuần tự để tránh hai lần lưu ghi đè chỉ mục của nhau.
  private run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }
  private newId() { return 'p' + this.now().toString(36) + (++this.sequence).toString(36) + Math.random().toString(36).slice(2, 6); }
  private async writeIndex(index: Index) { await this.storage.setItem(LIBRARY_KEY, JSON.stringify(index)); this.index = index; }
  private async load(): Promise<Index> {
    if (this.index) return this.index;
    const raw = await this.storage.getItem(LIBRARY_KEY);
    if (raw) {
      try {
        const data = JSON.parse(raw) as Index;
        if (data?.version !== 1 || !Array.isArray(data.projects)) throw Error();
        const projects = data.projects.filter(validEntry).slice(0, MAX_PROJECTS);
        const ids = new Set(projects.map(p => p.id));
        this.index = { version: 1, projects: projects.filter((p, i) => projects.findIndex(q => q.id === p.id) === i), activeId: data.activeId && ids.has(data.activeId) ? data.activeId : projects[0]?.id ?? null };
        return this.index;
      } catch {
        // Chỉ mục hỏng: giữ bản lỗi rồi dựng lại từ các khóa dự án còn trên máy.
        await this.storage.setItem(LIBRARY_KEY + '.hong', raw);
        const keys = (await this.storage.getAllKeys?.()) ?? [];
        const projects: ProjectEntry[] = [];
        for (const key of keys) {
          const match = key.match(/^my3d\.cad\.project\.([A-Za-z0-9_-]{1,64})\.steps$/);
          if (!match) continue;
          const steps = await this.storage.getItem(key);
          let count = 0; try { count = (JSON.parse(steps ?? '[]') as unknown[]).length; } catch { /* Giữ dự án để người dùng tự xử lý. */ }
          projects.push({ id: match[1], name: 'Dự án khôi phục ' + (projects.length + 1), createdAt: this.now(), updatedAt: this.now(), stepCount: count });
        }
        await this.writeIndex({ version: 1, activeId: projects[0]?.id ?? null, projects });
        return this.index!;
      }
    }
    // Lần đầu: chuyển bản CAD tự lưu cũ thành dự án đầu tiên, giữ nguyên khóa cũ.
    const legacy = await this.storage.getItem(LEGACY_STEPS_KEY);
    const index: Index = { version: 1, activeId: null, projects: [] };
    if (legacy) {
      const id = this.newId(), time = this.now();
      let count = 0; try { count = (JSON.parse(legacy) as unknown[]).length; } catch { /* Bước lỗi được báo khi mở. */ }
      await this.storage.setItem(stepsKey(id), legacy);
      const name = cleanName((await this.storage.getItem(LEGACY_STEPS_KEY + '.name')) ?? DEFAULT_NAME);
      index.projects.push({ id, name, createdAt: time, updatedAt: time, stepCount: count });
      index.activeId = id;
    }
    await this.writeIndex(index);
    return index;
  }

  list(): Promise<ProjectEntry[]> { return this.run(async () => [...(await this.load()).projects].sort((a, b) => b.updatedAt - a.updatedAt)); }
  activeId(): Promise<string | null> { return this.run(async () => (await this.load()).activeId); }
  get(id: string): Promise<ProjectEntry | undefined> { return this.run(async () => (await this.load()).projects.find(p => p.id === id)); }

  create(name: string, steps: Step[] = [], activate = true): Promise<ProjectEntry> {
    return this.run(async () => {
      const index = await this.load();
      if (index.projects.length >= MAX_PROJECTS) throw Error('Đã đạt giới hạn ' + MAX_PROJECTS + ' dự án.');
      const text = JSON.stringify(checkSteps(steps));
      if (text.length > MAX_LOCAL_CAD_CHARS) throw Error('Dữ liệu CAD quá lớn để lưu trên thiết bị.');
      const time = this.now(), entry: ProjectEntry = { id: this.newId(), name: cleanName(name), createdAt: time, updatedAt: time, stepCount: steps.length };
      await this.storage.setItem(stepsKey(entry.id), text);
      await this.writeIndex({ ...index, activeId: activate ? entry.id : index.activeId, projects: [...index.projects, entry] });
      return entry;
    });
  }
  // Bản sao có mã và khóa lưu riêng; bước được sao chép theo giá trị.
  duplicate(id: string): Promise<ProjectEntry> {
    return this.run(async () => {
      const index = await this.load();
      const source = index.projects.find(p => p.id === id);
      if (!source) throw Error('Không tìm thấy dự án.');
      if (index.projects.length >= MAX_PROJECTS) throw Error('Đã đạt giới hạn ' + MAX_PROJECTS + ' dự án.');
      const raw = (await this.storage.getItem(stepsKey(id))) ?? '[]';
      const time = this.now(), entry: ProjectEntry = { id: this.newId(), name: cleanName(source.name + ' (bản sao)'), createdAt: time, updatedAt: time, stepCount: source.stepCount };
      await this.storage.setItem(stepsKey(entry.id), raw);
      await this.writeIndex({ ...index, projects: [...index.projects, entry] });
      return entry;
    });
  }
  rename(id: string, name: string): Promise<ProjectEntry> {
    return this.run(async () => {
      const index = await this.load();
      const entry = index.projects.find(p => p.id === id);
      if (!entry) throw Error('Không tìm thấy dự án.');
      const next = { ...entry, name: cleanName(name), updatedAt: this.now() };
      await this.writeIndex({ ...index, projects: index.projects.map(p => p.id === id ? next : p) });
      return next;
    });
  }
  remove(id: string): Promise<void> {
    return this.run(async () => {
      const index = await this.load();
      if (!index.projects.some(p => p.id === id)) return;
      const projects = index.projects.filter(p => p.id !== id);
      await this.writeIndex({ ...index, projects, activeId: index.activeId === id ? projects[0]?.id ?? null : index.activeId });
      await this.storage.removeItem(stepsKey(id));
    });
  }
  setActive(id: string): Promise<void> {
    return this.run(async () => {
      const index = await this.load();
      if (!index.projects.some(p => p.id === id)) throw Error('Không tìm thấy dự án.');
      if (index.activeId !== id) await this.writeIndex({ ...index, activeId: id });
    });
  }
  loadSteps(id: string): Promise<Step[]> {
    return this.run(async () => {
      const raw = await this.storage.getItem(stepsKey(id));
      if (raw === null) return [];
      let data: unknown;
      try { data = JSON.parse(raw); } catch { throw Error('Dữ liệu dự án bị hỏng.'); }
      return checkSteps(data);
    });
  }
  saveSteps(id: string, steps: Step[]): Promise<void> {
    return this.run(async () => {
      const index = await this.load();
      const entry = index.projects.find(p => p.id === id);
      if (!entry) throw Error('Không tìm thấy dự án.');
      const text = JSON.stringify(steps);
      if (text.length > MAX_LOCAL_CAD_CHARS) throw Error('Dữ liệu CAD quá lớn để lưu trên thiết bị.');
      await this.storage.setItem(stepsKey(id), text);
      await this.writeIndex({ ...index, projects: index.projects.map(p => p.id === id ? { ...p, stepCount: steps.length, updatedAt: this.now() } : p) });
    });
  }
  // Giữ bản bước lỗi trước khi người dùng chọn mở bản trống.
  backupRaw(id: string): Promise<void> {
    return this.run(async () => { const raw = await this.storage.getItem(stepsKey(id)); if (raw !== null) await this.storage.setItem(stepsKey(id) + '.backup', raw); });
  }
}
