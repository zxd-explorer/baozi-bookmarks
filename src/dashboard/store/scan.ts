import { create } from 'zustand';
import type { CheckResult, CheckStatus, MetaMap } from '../../core/types';
import { STORAGE_KEYS, getStored, setStored } from '../../core/storage';
import type { ScanConfig } from '../../worker/scan.worker';
import { hasWebRequestPermission, startRedirectTracker, type RedirectTracker } from '../lib/redirect-chain';
import { summarizeScanDiff, type ScanDiff } from '../../core/scan-diff';

export interface ScanState {
  status: 'idle' | 'running' | 'paused' | 'done';
  done: number;
  total: number;
  /** 本次扫描（含暂停前）开始时间与已累计耗时；用于估算剩余时间。 */
  startedAt: number | null;
  elapsedMs: number;
  currentUrl: string;
  results: Record<string, CheckResult>;
  /** 本次扫描开始前各书签的检查状态，用于完成后的变化摘要。 */
  before: Record<string, CheckStatus | undefined>;
  /** 最近一次扫描的变化摘要与新增问题书签 id（扫描完成后保留到下次开始）。 */
  lastDiff: ScanDiff | null;
  lastDiffIds: { dead: string[]; redirected: string[]; needsReview: string[] } | null;
  hydrate: () => Promise<void>;
  start: (items: { id: string; url: string }[], config: ScanConfig, before?: Record<string, CheckStatus | undefined>) => Promise<void>;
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
  elapsedMs?: number;
}

type SetFn = (partial: Partial<ScanState>) => void;

let activeWorker: Worker | null = null;
let tracker: RedirectTracker | null = null;
let pendingItems: { id: string; url: string }[] = [];
let scanConfig: ScanConfig = { concurrency: 4, timeout: 10_000, checkIntranet: false, followRedirects: true };
let pendingResults: Record<string, CheckResult> = {};
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function stopTracker(): void {
  tracker?.stop();
  tracker = null;
}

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
  const urlById = new Map(items.map((it) => [it.id, it.url]));
  worker.onmessage = (event: MessageEvent) => {
    const msg = event.data as
      | { type: 'result'; id: string; result: CheckResult }
      | { type: 'progress'; done: number; total: number; url: string }
      | { type: 'done' };
    if (msg.type === 'result') {
      const chain = tracker?.getChain(urlById.get(msg.id) ?? '');
      pendingResults[msg.id] = chain && chain.length > 1 ? { ...msg.result, redirectChain: chain } : msg.result;
      scheduleFlush(set, get);
    } else if (msg.type === 'progress') {
      set({ done: base + msg.done, currentUrl: msg.url });
    } else if (msg.type === 'done') {
      flushResults(set, get);
      activeWorker = null;
      stopTracker();
      pendingItems = [];
      void setStored(STORAGE_KEYS.scanState, null);
      set({ status: 'done', currentUrl: '', startedAt: null });
    }
  };
  worker.onerror = () => {
    flushResults(set, get);
    activeWorker = null;
    stopTracker();
    const state = get();
    const finishedIds = new Set(Object.keys(state.results));
    pendingItems = pendingItems.filter((it) => !finishedIds.has(it.id));
    const elapsedMs = state.elapsedMs + (state.startedAt ? Date.now() - state.startedAt : 0);
    persistPending(state.done, state.total, state.results, elapsedMs);
    set({ status: 'paused', currentUrl: '', startedAt: null, elapsedMs });
  };
  worker.postMessage({ type: 'scan', items, ...scanConfig });
}

async function prepareTracker(items: { id: string; url: string }[]): Promise<void> {
  stopTracker();
  try {
    if (await hasWebRequestPermission()) tracker = startRedirectTracker(items.map((it) => it.url));
  } catch {
    tracker = null;
  }
}

function persistPending(done: number, total: number, results: Record<string, CheckResult>, elapsedMs = 0): void {
  const persisted: PersistedScan = { pending: pendingItems, done, total, results, elapsedMs };
  void setStored(STORAGE_KEYS.scanState, persisted);
}

export const useScanStore = create<ScanState>((set, get) => ({
  status: 'idle',
  done: 0,
  total: 0,
  startedAt: null,
  elapsedMs: 0,
  currentUrl: '',
  results: {},
  before: {},
  lastDiff: null,
  lastDiffIds: null,

  hydrate: async () => {
    const current = get();
    if (current.status !== 'idle') return;
    const saved = await getStored<PersistedScan | null>(STORAGE_KEYS.scanState, null);
    if (!saved || !Array.isArray(saved.pending) || saved.pending.length === 0) return;
    if (get().status !== 'idle') return;
    clearPending();
    pendingItems = saved.pending;
    set({
      status: 'paused',
      done: saved.done,
      total: saved.total,
      results: saved.results ?? {},
      startedAt: null,
      elapsedMs: saved.elapsedMs ?? 0,
    });
  },

  start: async (items, config, before) => {
    activeWorker?.terminate();
    stopTracker();
    clearPending();
    scanConfig = config;
    pendingItems = [...items];
    set({
      status: 'running',
      done: 0,
      total: items.length,
      results: {},
      currentUrl: '',
      before: before ?? {},
      lastDiff: null,
      lastDiffIds: null,
      startedAt: Date.now(),
      elapsedMs: 0,
    });
    await prepareTracker(items);
    if (get().status !== 'running') return;
    spawnWorker(items, set, get);
  },

  pause: () => {
    if (get().status !== 'running') return;
    activeWorker?.terminate();
    activeWorker = null;
    stopTracker();
    flushResults(set, get);
    const state = get();
    const finishedIds = new Set(Object.keys(state.results));
    pendingItems = pendingItems.filter((it) => !finishedIds.has(it.id));
    const elapsedMs = state.elapsedMs + (state.startedAt ? Date.now() - state.startedAt : 0);
    persistPending(state.done, state.total, state.results, elapsedMs);
    set({ status: 'paused', currentUrl: '', startedAt: null, elapsedMs });
  },

  resume: async () => {
    if (get().status !== 'paused' || pendingItems.length === 0) return;
    const state = get();
    set({ status: 'running', startedAt: Date.now() });
    await prepareTracker(pendingItems);
    if (get().status !== 'running' || pendingItems.length === 0) return;
    spawnWorker(pendingItems, set, get, state.done);
  },

  cancel: async () => {
    clearPending();
    stopTracker();
    activeWorker?.terminate();
    activeWorker = null;
    pendingItems = [];
    await setStored(STORAGE_KEYS.scanState, null);
    set({ status: 'idle', done: 0, total: 0, results: {}, currentUrl: '', before: {}, startedAt: null, elapsedMs: 0 });
  },

  acknowledge: () => {
    clearPending();
    stopTracker();
    const state = get();
    const diff = summarizeScanDiff(state.before, state.results);
    const ids: { dead: string[]; redirected: string[]; needsReview: string[] } = { dead: [], redirected: [], needsReview: [] };
    for (const [id, r] of Object.entries(state.results)) {
      if (r.status === 'dead' && state.before[id] !== 'dead') ids.dead.push(id);
      else if (r.status === 'redirected' && state.before[id] !== 'redirected') ids.redirected.push(id);
      else if (r.status === 'needs-review' && state.before[id] !== 'needs-review') ids.needsReview.push(id);
    }
    set({ status: 'idle', done: 0, total: 0, results: {}, currentUrl: '', before: {}, startedAt: null, elapsedMs: 0, lastDiff: diff, lastDiffIds: ids });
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
