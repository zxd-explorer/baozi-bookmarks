import { create } from 'zustand';
import type { CheckResult, MetaMap } from '../../core/types';
import { STORAGE_KEYS, getStored, setStored } from '../../core/storage';

export interface ScanState {
  status: 'idle' | 'running' | 'paused' | 'done';
  done: number;
  total: number;
  results: Record<string, CheckResult>;
  hydrate: () => Promise<void>;
  start: (items: { id: string; url: string }[], concurrency: number, timeout: number) => void;
  pause: () => void;
  resume: () => void;
  cancel: () => void;
  applyResults: (meta: MetaMap, idToKey: Map<string, string>) => MetaMap;
}

interface PersistedScan {
  pending: { id: string; url: string }[];
  done: number;
  total: number;
}

let activeWorker: Worker | null = null;
let pendingItems: { id: string; url: string }[] = [];
let scanConfig = { concurrency: 4, timeout: 10_000 };

function spawnWorker(
  items: { id: string; url: string }[],
  set: (partial: Partial<ScanState>) => void,
  get: () => ScanState,
  base = 0,
): void {
  const worker = new Worker(new URL('../../worker/scan.worker.ts', import.meta.url), { type: 'module' });
  activeWorker = worker;
  worker.onmessage = (event: MessageEvent) => {
    const msg = event.data as
      | { type: 'result'; id: string; result: CheckResult }
      | { type: 'progress'; done: number; total: number }
      | { type: 'done' };
    if (msg.type === 'result') {
      const state = get();
      set({ results: { ...state.results, [msg.id]: msg.result } });
    } else if (msg.type === 'progress') {
      set({ done: base + msg.done });
    } else if (msg.type === 'done') {
      activeWorker = null;
      pendingItems = [];
      void setStored(STORAGE_KEYS.scanState, null);
      set({ status: 'done' });
    }
  };
  worker.onerror = () => {
    activeWorker = null;
    set({ status: 'paused' });
  };
  worker.postMessage({ type: 'scan', items, concurrency: scanConfig.concurrency, timeout: scanConfig.timeout });
}

function persistPending(done: number, total: number): void {
  const persisted: PersistedScan = { pending: pendingItems, done, total };
  void setStored(STORAGE_KEYS.scanState, persisted);
}

export const useScanStore = create<ScanState>((set, get) => ({
  status: 'idle',
  done: 0,
  total: 0,
  results: {},

  hydrate: async () => {
    const saved = await getStored<PersistedScan | null>(STORAGE_KEYS.scanState, null);
    if (!saved || !Array.isArray(saved.pending) || saved.pending.length === 0) return;
    pendingItems = saved.pending;
    set({ status: 'paused', done: saved.done, total: saved.total, results: {} });
  },

  start: (items, concurrency, timeout) => {
    activeWorker?.terminate();
    scanConfig = { concurrency, timeout };
    pendingItems = [...items];
    set({ status: 'running', done: 0, total: items.length, results: {} });
    spawnWorker(items, set, get);
  },

  pause: () => {
    if (get().status !== 'running') return;
    activeWorker?.terminate();
    activeWorker = null;
    const state = get();
    const finishedIds = new Set(Object.keys(state.results));
    pendingItems = pendingItems.filter((it) => !finishedIds.has(it.id));
    persistPending(state.done, state.total);
    set({ status: 'paused' });
  },

  resume: () => {
    if (get().status !== 'paused' || pendingItems.length === 0) return;
    const state = get();
    set({ status: 'running' });
    spawnWorker(pendingItems, set, get, state.done);
  },

  cancel: () => {
    activeWorker?.terminate();
    activeWorker = null;
    pendingItems = [];
    void setStored(STORAGE_KEYS.scanState, null);
    set({ status: 'idle', done: 0, total: 0, results: {} });
  },

  applyResults: (meta, idToKey) => {
    const state = get();
    const next: MetaMap = { ...meta };
    for (const [id, result] of Object.entries(state.results)) {
      const key = idToKey.get(id);
      if (!key) continue;
      next[key] = { ...(next[key] ?? {}), check: result };
    }
    return next;
  },
}));
