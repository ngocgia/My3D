// Thư viện nhiều dự án CAD lưu cục bộ. Mỗi dự án có mã riêng và khóa lưu bước riêng,
// nên sửa, nhân bản hoặc xóa một dự án không chạm tới dữ liệu của dự án khác.
import type { Step } from './kernel/replay';
import { parseMy3dFile, MAX_LOCAL_CAD_CHARS } from './cadFile.ts';
import { sanitizeItems, type ItemState } from './itemState.ts';
import { sanitizeDraft, type SketchDraft } from './sketchDoc.ts';

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  multiSet?(entries: [string, string][]): Promise<void>;
  getAllKeys?(): Promise<readonly string[]>;
}
export type VersionData = { steps: Step[]; items: ItemState; sketch: SketchDraft; legacy: boolean };
export type VersionEntry = { full?: boolean; id: string; savedAt: number; stepCount: number; bytes: number; label?: string };
// deletedAt có giá trị nghĩa là dự án nằm trong thùng rác, dữ liệu vẫn còn nguyên.
export type ProjectEntry = { id: string; name: string; createdAt: number; updatedAt: number; stepCount: number; deletedAt?: number; versions?: VersionEntry[]; folderId?: string };
export type FolderEntry = { id: string; name: string; createdAt: number };
type Index = { version: 1; activeId: string | null; projects: ProjectEntry[]; folders?: FolderEntry[] };

export const LIBRARY_KEY = 'my3d.library.v1';
export const LEGACY_STEPS_KEY = 'my3d.cad.steps.1';
const STEPS_PREFIX = 'my3d.cad.project.';
export const stepsKey = (id: string) => STEPS_PREFIX + id + '.steps';
export const MAX_PROJECTS = 200;
export const thumbKey = (id: string) => STEPS_PREFIX + id + '.thumb';
export const itemsKey = (id: string) => STEPS_PREFIX + id + '.items';
export const sketchKey = (id: string) => STEPS_PREFIX + id + '.sketch';
// Ảnh thu nhỏ JPEG dạng data URL, giữ nhỏ để không chiếm bộ nhớ cục bộ.
export const MAX_THUMB_CHARS = 96 * 1024;
export const MAX_FOLDERS = 50;
export const versionKey = (id: string, version: string) => STEPS_PREFIX + id + '.v.' + version;
// Bộ nhớ cục bộ Android mặc định khoảng 6 MB, nên giới hạn số và dung lượng phiên bản mỗi dự án.
export const MAX_VERSIONS = 10;
export const MAX_VERSION_BYTES = 1536 * 1024;
export const AUTO_VERSION_MS = 10 * 60 * 1000;
const DEFAULT_NAME = 'Thiết kế của tôi';

function cleanName(name: string): string {
  const value = name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80);
  return value || DEFAULT_NAME;
}
function validVersion(v: unknown): v is VersionEntry {
  const e = v as VersionEntry;
  return !!e && typeof e.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(e.id) && [e.savedAt, e.stepCount, e.bytes].every(n => Number.isFinite(n) && n >= 0)
    && (e.label === undefined || typeof e.label === 'string');
}
function validEntry(v: unknown): v is ProjectEntry {
  const e = v as ProjectEntry;
  if (!e || typeof e.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(e.id) || typeof e.name !== 'string'
    || ![e.createdAt, e.updatedAt, e.stepCount].every(n => Number.isFinite(n) && n >= 0)) return false;
  if (e.deletedAt !== undefined && !(Number.isFinite(e.deletedAt) && e.deletedAt >= 0)) return false;
  if (e.folderId !== undefined && (typeof e.folderId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(e.folderId))) delete e.folderId;
  if (e.versions !== undefined) { if (!Array.isArray(e.versions)) return false; e.versions = e.versions.filter(validVersion).slice(-MAX_VERSIONS); }
  return true;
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
        const folders = (Array.isArray(data.folders) ? data.folders : []).filter((f): f is FolderEntry => !!f && typeof f.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(f.id) && typeof f.name === 'string' && Number.isFinite(f.createdAt)).slice(0, MAX_FOLDERS);
        for (const p of projects) if (p.folderId && !folders.some(f => f.id === p.folderId)) delete p.folderId;
        const live = projects.filter(p => p.deletedAt === undefined);
        const activeOk = data.activeId && ids.has(data.activeId) && live.some(p => p.id === data.activeId);
        this.index = { version: 1, folders, projects: projects.filter((p, i) => projects.findIndex(q => q.id === p.id) === i), activeId: activeOk ? data.activeId : live[0]?.id ?? null };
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

  list(): Promise<ProjectEntry[]> { return this.run(async () => (await this.load()).projects.filter(p => p.deletedAt === undefined).sort((a, b) => b.updatedAt - a.updatedAt)); }
  listTrash(): Promise<ProjectEntry[]> { return this.run(async () => (await this.load()).projects.filter(p => p.deletedAt !== undefined).sort((a, b) => b.deletedAt! - a.deletedAt!)); }
  private live(index: Index, id: string): ProjectEntry {
    const entry = index.projects.find(p => p.id === id);
    if (!entry || entry.deletedAt !== undefined) throw Error('Không tìm thấy dự án.');
    return entry;
  }
  private async update(index: Index, id: string, change: (p: ProjectEntry) => ProjectEntry, activeId = index.activeId) {
    await this.writeIndex({ ...index, activeId, projects: index.projects.map(p => p.id === id ? change(p) : p) });
  }
  // Đưa vào thùng rác: chỉ đánh dấu, giữ nguyên tên, bước và phiên bản để khôi phục đủ.
  trash(id: string): Promise<void> {
    return this.run(async () => {
      const index = await this.load(); this.live(index, id);
      if (index.activeId === id) throw Error('Không đưa dự án đang mở vào thùng rác. Hãy mở dự án khác trước.');
      await this.update(index, id, p => ({ ...p, deletedAt: this.now() }));
    });
  }
  restore(id: string): Promise<ProjectEntry> {
    return this.run(async () => {
      const index = await this.load();
      const entry = index.projects.find(p => p.id === id);
      if (!entry || entry.deletedAt === undefined) throw Error('Dự án không có trong thùng rác.');
      const { deletedAt: _, ...restored } = entry;
      await this.update(index, id, () => restored);
      return restored;
    });
  }
  emptyTrash(): Promise<number> {
    return this.run(async () => {
      const index = await this.load();
      const gone = index.projects.filter(p => p.deletedAt !== undefined);
      await this.writeIndex({ ...index, projects: index.projects.filter(p => p.deletedAt === undefined) });
      for (const p of gone) await this.dropData(p);
      return gone.length;
    });
  }
  private async dropData(entry: ProjectEntry) {
    await this.storage.removeItem(stepsKey(entry.id));
    await this.storage.removeItem(thumbKey(entry.id));
    await this.storage.removeItem(itemsKey(entry.id));
    await this.storage.removeItem(sketchKey(entry.id));
    for (const v of entry.versions ?? []) await this.dropVersion(entry.id, v);
  }
  private async dropVersion(id: string, v: VersionEntry) {
    const key = versionKey(id, v.id);
    for (const suffix of v.full ? ['', '.items', '.sketch'] : ['']) await this.storage.removeItem(key + suffix);
  }

  // Android ghi cả nhóm khóa trong một giao dịch SQLite. Giữ mỗi phần dưới giới hạn một hàng.
  private async writeBatch(index: Index, values: [string, string][]) {
    const entries: [string,string][] = [...values, [LIBRARY_KEY, JSON.stringify(index)]];
    if (this.storage.multiSet) await this.storage.multiSet(entries);
    else {
      const previous = await Promise.all(entries.map(([key]) => this.storage.getItem(key)));
      let count = 0;
      try {
        for (const [key, value] of entries) { await this.storage.setItem(key, value); count++; }
      } catch (error) {
        while (count > 0) {
          const [key] = entries[--count], old = previous[count];
          if (old === null) await this.storage.removeItem(key);
          else await this.storage.setItem(key, old);
        }
        throw error;
      }
    }
    this.index = index;
  }

  // Chụp dữ liệu trước thay đổi. Chỉ dọn bản cũ sau khi dữ liệu và chỉ mục mới cùng ghi thành công.
  private async snapshotLocked(index: Index, id: string, label: string | undefined,
    changes: [string,string][] = [], count?: number, interval = 0) {
    const entry = this.live(index, id);
    const kept = [...(entry.versions ?? [])], last = kept.at(-1), time = this.now();
    const values: [string,string][] = [], expired: VersionEntry[] = [];
    if (!last || interval === 0 || time - last.savedAt >= interval) {
      const steps = await this.storage.getItem(stepsKey(id));
      if (steps === null) throw Error('Không tìm thấy dữ liệu dự án.');
      const items = await this.storage.getItem(itemsKey(id)) ?? JSON.stringify(sanitizeItems(null));
      const sketch = await this.storage.getItem(sketchKey(id)) ?? JSON.stringify(sanitizeDraft(null));
      const prev = last && versionKey(id, last.id);
      if (!prev || !last?.full || await this.storage.getItem(prev) !== steps
          || await this.storage.getItem(prev + '.items') !== items || await this.storage.getItem(prev + '.sketch') !== sketch) {
        let stepCount = 0;
        try { stepCount = JSON.parse(steps)?.length ?? 0; } catch { /* Vẫn cho phép lưu lại dữ liệu lỗi trước khi mở bản trống. */ }
        let vid: string;
        do { vid = 'v' + time.toString(36) + (++this.sequence).toString(36); } while (kept.some(v => v.id === vid));
        const key = versionKey(id, vid);
        values.push([key, steps], [key + '.items', items], [key + '.sketch', sketch]);
        kept.push({ id: vid, full: true, savedAt: time, stepCount, bytes: 2 * (steps.length + items.length + sketch.length), label: label?.slice(0, 80) });
        while (kept.length > 1 && (kept.length > MAX_VERSIONS || kept.reduce((n, v) => n + v.bytes, 0) > MAX_VERSION_BYTES)) expired.push(kept.shift()!);
      }
    }
    if (!values.length && !changes.length) return;
    const next = { ...entry, versions: kept, stepCount: count ?? entry.stepCount, updatedAt: changes.length ? time : entry.updatedAt };
    await this.writeBatch({ ...index, projects: index.projects.map(p => p.id === id ? next : p) }, [...values, ...changes]);
    for (const v of expired) await this.dropVersion(id, v).catch(() => undefined);
  }
  snapshot(id: string, label?: string): Promise<void> {
    return this.run(async () => { await this.snapshotLocked(await this.load(), id, label); });
  }
  listVersions(id: string): Promise<VersionEntry[]> {
    return this.run(async () => [...(this.live(await this.load(), id).versions ?? [])].reverse());
  }
  async loadVersion(id: string, version: string): Promise<Step[]> {
    return (await this.readVersion(id, version)).steps;
  }
  readVersion(id: string, version: string): Promise<VersionData> {
    return this.run(async () => {
      const v = this.live(await this.load(), id).versions?.find(x => x.id === version);
      if (!v) throw Error('Không tìm thấy phiên bản.');
      const key = versionKey(id, version);
      const read = async (suffix: string) => {
        const raw = await this.storage.getItem(key + suffix);
        if (raw === null) throw Error('Phiên bản thiếu dữ liệu.');
        try { return JSON.parse(raw); } catch { throw Error('Dữ liệu phiên bản bị hỏng.'); }
      };
      const steps = checkSteps(await read(''));
      if (steps.length !== v.stepCount) throw Error('Số bước của phiên bản không khớp.');
      if (!v.full) return { steps, items: sanitizeItems(null), sketch: sanitizeDraft(null), legacy: true };
      const items = await read('.items'), sketch = await read('.sketch');
      if (!items?.bodies || !Array.isArray(items.groups) || sketch?.version !== 1 || !Array.isArray(sketch.strokes))
        throw Error('Thông tin vật thể hoặc phác thảo bị hỏng.');
      return { steps, items: sanitizeItems(items), sketch: sanitizeDraft(sketch), legacy: false };
    });
  }

  // Chỉ gọi sau khi nhân CAD đã dựng thử thành công.
  restoreVersion(id: string, data: VersionData): Promise<void> {
    return this.run(async () => {
      const steps = JSON.stringify(checkSteps(data.steps));
      const items = JSON.stringify(sanitizeItems(data.items)), sketch = JSON.stringify(sanitizeDraft(data.sketch));
      if ([steps, items, sketch].some(x => x.length > MAX_LOCAL_CAD_CHARS)) throw Error('Phiên bản quá lớn để lưu trên máy.');
      await this.snapshotLocked(await this.load(), id, 'Trước khi khôi phục',
        [[stepsKey(id), steps], [itemsKey(id), items], [sketchKey(id), sketch]], data.steps.length);
    });
  }
  activeId(): Promise<string | null> { return this.run(async () => (await this.load()).activeId); }
  get(id: string): Promise<ProjectEntry | undefined> { return this.run(async () => (await this.load()).projects.find(p => p.id === id)); }

  create(name: string, steps: Step[] = [], activate = true, extra?: {items?: ItemState; sketch?: SketchDraft}): Promise<ProjectEntry> {
    return this.run(async () => {
      const index = await this.load();
      if (index.projects.length >= MAX_PROJECTS) throw Error('Đã đạt giới hạn ' + MAX_PROJECTS + ' dự án.');
      const text = JSON.stringify(checkSteps(steps));
      if (text.length > MAX_LOCAL_CAD_CHARS) throw Error('Dữ liệu CAD quá lớn để lưu trên thiết bị.');
      const time = this.now(), entry: ProjectEntry = { id: this.newId(), name: cleanName(name), createdAt: time, updatedAt: time, stepCount: steps.length };
      const values: [string,string][] = [[stepsKey(entry.id), text]];
      if (extra) values.push([itemsKey(entry.id), JSON.stringify(sanitizeItems(extra.items))], [sketchKey(entry.id), JSON.stringify(sanitizeDraft(extra.sketch))]);
      if (values.some(([, value]) => value.length > MAX_LOCAL_CAD_CHARS)) throw Error('Dữ liệu dự án quá lớn để lưu trên thiết bị.');
      await this.writeBatch({ ...index, activeId: activate ? entry.id : index.activeId, projects: [...index.projects, entry] }, values);
      return entry;
    });
  }
  // Bản sao có mã và khóa lưu riêng; bước được sao chép theo giá trị.
  duplicate(id: string): Promise<ProjectEntry> {
    return this.run(async () => {
      const index = await this.load();
      const source = this.live(index, id);
      if (index.projects.length >= MAX_PROJECTS) throw Error('Đã đạt giới hạn ' + MAX_PROJECTS + ' dự án.');
      const raw = (await this.storage.getItem(stepsKey(id))) ?? '[]';
      const time = this.now(), entry: ProjectEntry = { id: this.newId(), name: cleanName(source.name + ' (bản sao)'), createdAt: time, updatedAt: time, stepCount: source.stepCount };
      if (source.folderId) entry.folderId = source.folderId;
      await this.storage.setItem(stepsKey(entry.id), raw);
      const thumb = await this.storage.getItem(thumbKey(id));
      if (thumb !== null) await this.storage.setItem(thumbKey(entry.id), thumb);
      const items = await this.storage.getItem(itemsKey(id));
      if (items !== null) await this.storage.setItem(itemsKey(entry.id), items);
      const sketch = await this.storage.getItem(sketchKey(id));
      if (sketch !== null) await this.storage.setItem(sketchKey(entry.id), sketch);
      await this.writeIndex({ ...index, projects: [...index.projects, entry] });
      return entry;
    });
  }
  rename(id: string, name: string): Promise<ProjectEntry> {
    return this.run(async () => {
      const index = await this.load();
      const entry = this.live(index, id);
      const next = { ...entry, name: cleanName(name), updatedAt: this.now() };
      await this.writeIndex({ ...index, projects: index.projects.map(p => p.id === id ? next : p) });
      return next;
    });
  }
  // Xóa vĩnh viễn, gồm cả các phiên bản đã lưu.
  remove(id: string): Promise<void> {
    return this.run(async () => {
      const index = await this.load();
      const entry = index.projects.find(p => p.id === id);
      if (!entry) return;
      const projects = index.projects.filter(p => p.id !== id);
      await this.writeIndex({ ...index, projects, activeId: index.activeId === id ? projects.find(p => p.deletedAt === undefined)?.id ?? null : index.activeId });
      await this.dropData(entry);
    });
  }
  setActive(id: string): Promise<void> {
    return this.run(async () => {
      const index = await this.load(); this.live(index, id);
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
  // Tự lưu bước. Khi phiên bản gần nhất đã cũ hơn autoVersionMs, giữ trạng thái trước đó thành phiên bản.
  saveSteps(id: string, steps: Step[], autoVersionMs = AUTO_VERSION_MS, items?: ItemState): Promise<void> {
    return this.run(async () => {
      const text = JSON.stringify(steps);
      if (text.length > MAX_LOCAL_CAD_CHARS) throw Error('Dữ liệu CAD quá lớn để lưu trên thiết bị.');
      const changes: [string,string][] = [[stepsKey(id), text]];
      if (items) changes.push([itemsKey(id), JSON.stringify(sanitizeItems(items))]);
      await this.snapshotLocked(await this.load(), id, 'Tự động', changes, steps.length, autoVersionMs);
    });
  }
  // Giữ bản bước lỗi trước khi người dùng chọn mở bản trống.
  backupRaw(id: string): Promise<void> {
    return this.run(async () => { const raw = await this.storage.getItem(stepsKey(id)); if (raw !== null) await this.storage.setItem(stepsKey(id) + '.backup', raw); });
  }

  // Ảnh xem trước của dự án, chụp từ vùng vẽ sau mỗi lần dựng.
  saveThumbnail(id: string, dataUrl: string): Promise<void> {
    return this.run(async () => {
      this.live(await this.load(), id);
      if (!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(dataUrl) || dataUrl.length > MAX_THUMB_CHARS) throw Error('Ảnh xem trước không hợp lệ.');
      await this.storage.setItem(thumbKey(id), dataUrl);
    });
  }
  thumbnails(ids: string[]): Promise<Record<string, string>> {
    return this.run(async () => {
      const out: Record<string, string> = {};
      for (const id of ids) { const v = await this.storage.getItem(thumbKey(id)); if (v) out[id] = v; }
      return out;
    });
  }

  folders(): Promise<FolderEntry[]> { return this.run(async () => [...((await this.load()).folders ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'vi'))); }
  createFolder(name: string): Promise<FolderEntry> {
    return this.run(async () => {
      const index = await this.load(), folders = index.folders ?? [];
      if (folders.length >= MAX_FOLDERS) throw Error('Đã đạt giới hạn ' + MAX_FOLDERS + ' thư mục.');
      const folder: FolderEntry = { id: 'f' + this.newId().slice(1), name: cleanName(name), createdAt: this.now() };
      await this.writeIndex({ ...index, folders: [...folders, folder] });
      return folder;
    });
  }
  renameFolder(id: string, name: string): Promise<void> {
    return this.run(async () => {
      const index = await this.load();
      if (!(index.folders ?? []).some(f => f.id === id)) throw Error('Không tìm thấy thư mục.');
      await this.writeIndex({ ...index, folders: index.folders!.map(f => f.id === id ? { ...f, name: cleanName(name) } : f) });
    });
  }
  // Xóa thư mục chỉ chuyển các dự án bên trong ra ngoài, không xóa dự án.
  deleteFolder(id: string): Promise<void> {
    return this.run(async () => {
      const index = await this.load();
      await this.writeIndex({ ...index, folders: (index.folders ?? []).filter(f => f.id !== id),
        projects: index.projects.map(p => { if (p.folderId !== id) return p; const { folderId: _, ...rest } = p; return rest; }) });
    });
  }
  moveToFolder(projectId: string, folderId: string | null): Promise<void> {
    return this.run(async () => {
      const index = await this.load(); this.live(index, projectId);
      if (folderId !== null && !(index.folders ?? []).some(f => f.id === folderId)) throw Error('Không tìm thấy thư mục.');
      await this.update(index, projectId, p => { const { folderId: _, ...rest } = p; return folderId ? { ...rest, folderId } : rest; });
    });
  }

  // Tên, ẩn hiện, khóa và nhóm vật thể của dự án.
  loadItems(id: string): Promise<ItemState> {
    return this.run(async () => {
      const raw = await this.storage.getItem(itemsKey(id));
      if (!raw) return sanitizeItems(null);
      try { return sanitizeItems(JSON.parse(raw)); } catch { return sanitizeItems(null); }
    });
  }
  // Phác thảo nhiều nét chưa dựng khối, lưu để mở lại và sửa tiếp.
  loadSketch(id: string): Promise<SketchDraft> {
    return this.run(async () => {
      const raw = await this.storage.getItem(sketchKey(id));
      try { return sanitizeDraft(raw ? JSON.parse(raw) : null); } catch { return sanitizeDraft(null); }
    });
  }
  saveSketch(id: string, draft: SketchDraft): Promise<void> {
    return this.run(async () => {
      this.live(await this.load(), id);
      const text = JSON.stringify(sanitizeDraft(draft));
      if (text.length > MAX_LOCAL_CAD_CHARS) throw Error('Phác thảo quá lớn để lưu trên thiết bị.');
      await this.snapshotLocked(await this.load(), id, 'Tự động', [[sketchKey(id), text]], undefined, AUTO_VERSION_MS);
    });
  }
  saveItems(id: string, items: ItemState): Promise<void> {
    return this.run(async () => {
      this.live(await this.load(), id);
      const text = JSON.stringify(sanitizeItems(items));
      if (text.length > MAX_LOCAL_CAD_CHARS) throw Error('Dữ liệu vật thể quá lớn để lưu trên thiết bị.');
      await this.snapshotLocked(await this.load(), id, 'Tự động', [[itemsKey(id), text]], undefined, AUTO_VERSION_MS);
    });
  }
}
