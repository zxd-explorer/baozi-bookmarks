import { create } from 'zustand';
import type { CheckResult, MetaMap } from '../../core/types';
import { STORAGE_KEYS, getStored, setStored } from '../../core/storage';
import type { ScanConfig } from '../../worker/scan.worker';

export interface ScanState {
  status: 'idle' | 'running' | 'paused' | 'done';
  done: number;
  total: number;
  currentUrl: string;
  results: Record<string, CheckResult>;
  hydrate: () => Promise<void>;
  start: (items: { id: string; url: string }[], config: ScanConfig) => void;
  pause: () => void;
  resume: () => void;
  cancel: () => Promise<void>;
  acknowledge: () => void;
  applyResults: (meta: MetaMap, idToKey: Map<string, string>) => MetaMap;
}

interface PersistedScan {
  pending: { id: string; url: string }[];
  done: number;
  total: number;
  results?: Record<string, CheckResult>;
}

type SetFn = (partial: Partial<ScanState>) => void;

let activeWorker: Worker | null = null;
let pendingItems: { id: string; url: string }[] = [];
let scanConfig: ScanConfig = { concurrency: 4, timeout: 10_000, checkIntranet: false, followRedirects: true };
let pendingResults: Record<string, CheckResult> = {};
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function clearPending(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  pendingResults = {};
}

function flushResults(set: SetFn, get: () => ScanState): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  const keys = Object.keys(pendingResults);
  if (keys.length === 0) return;
  const incoming = pendingResults;
  pendingResults = {};
  set({ results: { ...get().results, ...incoming } });
}

function scheduleFlush(set: SetFn, get: () => ScanState): void {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushResults(set, get);
  }, 50);
}

function spawnWorker(
  items: { id: string; url: string }[],
  set: SetFn,
  get: () => ScanState,
  base = 0,
): void {
  const worker = new Worker(new URL('../../worker/scan.worker.ts', import.meta.url), { type: 'module' });
  activeWorker = worker;
  worker.onmessage = (event: MessageEvent) => {
    const msg = event.data as
      | { type: 'result'; id: string; result: CheckResult }
      | { type: 'progress'; done: number; total: number; url: string }
      | { type: 'done' };
    if (msg.type === 'result') {
      pendingResults[msg.id] = msg.result;
      scheduleFlush(set, get);
    } else if (msg.type === 'progress') {
      set({ done: base + msg.done, currentUrl: msg.url });
    } else if (msg.type === 'done') {
      flushResults(set, get);
      activeWorker = null;
      pendingItems = [];
      void setStored(STORAGE_KEYS.scanState, null);
      set({ status: 'done', currentUrl: '' });
    }
  };
  worker.onerror = () => {
    flushResults(set, get);
    activeWorker = null;
    const state = get();
    const finishedIds = new Set(Object.keys(state.results));
    pendingItems = pendingItems.filter((it) => !finishedIds.has(it.id));
    persistPending(state.done, state.total, state.results);
    set({ status: 'paused', currentUrl: '' });
  };
  worker.postMessage({ type: 'scan', items, ...scanConfig });
}

function persistPending(done: number, total: number, results: Record<string, CheckResult>): void {
  const persisted: PersistedScan = { pending: pendingItems, done, total, results };
  void setStored(STORAGE_KEYS.scanState, persisted);
}

export const useScanStore = create<ScanState>((set, get) => ({
  status: 'idle',
  done: 0,
  total: 0,
  currentUrl: '',
  results: {},

  hydrate: async () => {
    const current = get();
    if (current.status !== 'idle') return;
    const saved = await getStored<PersistedScan | null>(STORAGE_KEYS.scanState, null);
    if (!saved || !Array.isArray(saved.pending) || saved.pending.length === 0) return;
    if (get().status !== 'idle') return;
    clearPending();
    pendingItems = saved.pending;
    set({ status: 'paused', done: saved.done, total: saved.total, results: saved.results ?? {} });
  },

  start: (items, config) => {
    activeWorker?.terminate();
    clearPending();
    scanConfig = config;
    pendingItems = [...items];
    set({ status: 'running', done: 0, total: items.length, results: {}, currentUrl: '' });
    spawnWorker(items, set, get);
  },

  pause: () => {
    if (get().status !== 'running') return;
    activeWorker?.terminate();
    activeWorker = null;
    flushResults(set, get);
    const state = get();
    const finishedIds = new Set(Object.keys(state.results));
    pendingItems = pendingItems.filter((it) => !finishedIds.has(it.id));
    persistPending(state.done, state.total, state.results);
    set({ status: 'paused', currentUrl: '' });
  },

  resume: () => {
    if (get().status !== 'paused' || pendingItems.length === 0) return;
    const state = get();
    set({ status: 'running' });
    spawnWorker(pendingItems, set, get, state.done);
  },

  cancel: async () => {
    clearPending();
    activeWorker?.terminate();
    activeWorker = null;
    pendingItems = [];
    await setStored(STORAGE_KEYS.scanState, null);
    set({ status: 'idle', done: 0, total: 0, results: {}, currentUrl: '' });
  },

  acknowledge: () => {
    clearPending();
    set({ status: 'idle', done: 0, total: 0, results: {}, currentUrl: '' });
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
