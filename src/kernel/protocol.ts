import type { BrepKernel, BrepKernelCapabilities } from '../cad/kernelInterface';
export const KERNEL_METHODS = [
  'createPrimitive', 'extrude', 'revolve', 'sweep', 'loft', 'fillet', 'chamfer', 'shell',
  'booleanOp', 'offsetFace', 'draft', 'splitBody', 'measureExact', 'projectView2D',
  'exportFormat', 'importFormat', 'disposeBody', 'disposeAll', 'getStats',
  'exportBrepBody', 'restoreBrepBody', 'getBodyMesh', 'transform', 'mirror',
  'patternLinear', 'patternCircular', 'replay', 'tangentChain', 'sectionCaps',
] as const;
export type KernelMethod = typeof KERNEL_METHODS[number];
export type KernelRequest =
  | { id: number; type: 'init'; wasm: ArrayBuffer }
  | { id: number; type: 'call'; method: KernelMethod; args: unknown[] }
  | { id: number; type: 'dispose' };
export type KernelResponse =
  | { id: number; ok: true; data: unknown }
  | { id: number; ok: false; error: string; stepId?: string; lost?: boolean; slot?: number };
export interface KernelInitialization { capabilities: BrepKernelCapabilities; stats: unknown; }
export type KernelRemote = {
  [K in keyof BrepKernel]: BrepKernel[K] extends (...args: infer A) => infer R ? (...args: A) => Promise<Awaited<R>> : BrepKernel[K];
} & {
  getStats(): Promise<unknown>;
  getBodyMesh(id: string): Promise<import('../cad/kernelInterface').TopologyMesh>;
  exportBrepBody(id: string): Promise<Uint8Array>;
  restoreBrepBody(id: string, bytes: Uint8Array): Promise<import('../cad/kernelInterface').TopologyMesh>;
};
