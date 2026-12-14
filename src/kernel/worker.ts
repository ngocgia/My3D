import { replay, StepError, type Step } from './replay';
import { KernelError, OcctAdapter } from './OcctAdapter';
import { KERNEL_METHODS, type KernelRequest, type KernelResponse } from './protocol';
import { ReplayCache } from './replayCache';
let cache = new ReplayCache();
let adapter: OcctAdapter | null = null;
let queue = Promise.resolve();
const scope = globalThis as unknown as {
  postMessage(message: KernelResponse, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<KernelRequest>) => void) | null;
};
function buffersOf(value: unknown, buffers = new Set<ArrayBuffer>()) {
  if (ArrayBuffer.isView(value)) buffers.add(value.buffer as ArrayBuffer);
  else if (value instanceof ArrayBuffer) buffers.add(value);
  else if (value && typeof value === 'object') for (const child of Object.values(value)) buffersOf(child, buffers);
  return buffers;
}
async function receive(message: KernelRequest) {
  try {
    let data: unknown;
    if (message.type === 'init') {
      if (adapter) throw Error('Bộ dựng hình đã được khởi tạo.');
      adapter = new OcctAdapter({ wasm: message.wasm, maxBodies: 128, maxTrianglesPerBody: 100000, maxTotalTriangles: 300000, maxHeapBytes: 256 * 1024 * 1024 });
      await adapter.initialize();
      data = { capabilities: adapter.capabilities, stats: adapter.getStats() };
    } else if (message.type === 'dispose') {
      adapter?.dispose(); adapter = null;cache=new ReplayCache();
    } else {
      if (!adapter || !KERNEL_METHODS.includes(message.method)) throw Error('Công cụ chưa sẵn sàng.');
      if(message.method==='replay'){
        const steps=message.args[0] as Step[];
        try{data=await replay(adapter,steps,cache)}
        catch(e){
          const retry=cache.hits>0;
          cache=new ReplayCache();
          if(!retry)throw e;
          data=await replay(adapter,steps);
        }
      }
      else {
      const method = (adapter as unknown as Record<string, unknown>)[message.method];
      if (typeof method !== 'function') throw Error('Công cụ này chưa được hỗ trợ.');
      data = await method.apply(adapter, message.args);
      }
    }
    scope.postMessage({ id: message.id, ok: true, data }, [...buffersOf(data)]);
  } catch (error) {
    const step = error instanceof StepError ? { stepId: error.stepId, lost: error.lost, slot: error.slot } : {};
    scope.postMessage({ id: message.id, ok: false, error: error instanceof KernelError ? error.message : 'Không thể thực hiện thao tác dựng hình. Hãy kiểm tra lựa chọn và kích thước.', ...step });
  }
}
scope.onmessage = event => {
  const message = event.data;
  if (!message || !Number.isSafeInteger(message.id)) return;
  // Mỗi thao tác dùng cùng một nhân, được thực hiện theo đúng thứ tự.
  queue = queue.then(() => receive(message));
};
