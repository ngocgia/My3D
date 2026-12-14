import type { KernelInitialization, KernelMethod, KernelRequest, KernelResponse } from './protocol';

export class KernelBridge {
  private worker: Worker | null = null;
  private url: string | null = null;
  private nextId = 0;
  private pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }>();
  private readonly source: string;
  private readonly onLost: (reason: string) => void;
  constructor(source: string, onLost: (reason: string) => void) { this.source = source; this.onLost = onLost; }

  async initialize(wasm: ArrayBuffer): Promise<KernelInitialization> {
    if (this.worker) throw Error('Bộ dựng hình đã được khởi tạo.');
    if (typeof Worker === 'undefined') throw Error('Hãy cập nhật Android System WebView để sử dụng công cụ dựng hình.');
    this.url = URL.createObjectURL(new Blob([this.source], { type: 'text/javascript' }));
    this.worker = new Worker(this.url);
    this.worker.onmessage = (event: MessageEvent<KernelResponse>) => {
      const response = event.data;
      const pending = this.pending.get(response.id);
      if (!pending) return;
      this.pending.delete(response.id); clearTimeout(pending.timer);
      if (response.ok) pending.resolve(response.data);
      else pending.reject(Object.assign(Error(response.error), { stepId: response.stepId, lost: response.lost, slot: response.slot }));
    };
    this.worker.onerror = () => this.fail('Bộ dựng hình đã dừng. Bạn có thể nạp lại dự án để tiếp tục.');
    try {
      const initialized = await this.request<KernelInitialization>({ type: 'init', wasm }, [wasm]);
      if (this.url) { URL.revokeObjectURL(this.url); this.url = null; }
      return initialized;
    } catch (error) { this.dispose(); throw error; }
  }

  call<T>(method: KernelMethod, args: unknown[] = []): Promise<T> {
    return this.request<T>({ type: 'call', method, args });
  }

  private request<T>(message: Omit<Extract<KernelRequest, { type: 'init' }>, 'id'> | Omit<Extract<KernelRequest, { type: 'call' }>, 'id'>, transfer: Transferable[] = []): Promise<T> {
    if (!this.worker) return Promise.reject(Error('Bộ dựng hình chưa sẵn sàng.'));
    const id = ++this.nextId;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => this.fail('Thao tác mất quá lâu và đã được dừng để bảo vệ ứng dụng.'), 60000);
      this.pending.set(id, { resolve: value => resolve(value as T), reject, timer });
      try { this.worker!.postMessage({ ...message, id }, transfer); }
      catch { this.pending.delete(id); clearTimeout(timer); reject(Error('Không gửi được thao tác dựng hình.')); }
    });
  }

  private fail(reason: string) { this.dispose(reason); this.onLost(reason); }
  dispose(reason = 'Bộ dựng hình đã đóng.') {
    this.worker?.terminate(); this.worker = null;
    if (this.url) URL.revokeObjectURL(this.url); this.url = null;
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(Error(reason)); }
    this.pending.clear();
  }
}
