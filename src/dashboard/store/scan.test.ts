import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../core/storage';
import { useScanStore } from './scan';

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  posted: unknown[] = [];
  terminated = false;
  constructor() {
    FakeWorker.instances.push(this);
  }
  postMessage(msg: unknown) {
    this.posted.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
  emit(msg: unknown) {
    this.onmessage?.({ data: msg });
  }
  fail() {
    this.onerror?.();
  }
}

const store = new Map<string, unknown>();
let localGet: ReturnType<typeof vi.fn>;
let localSet: ReturnType<typeof vi.fn>;

function installChrome() {
  localGet = vi.fn(async (key: string) => (store.has(key) ? { [key]: store.get(key) } : {}));
  localSet = vi.fn(async (obj: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(obj)) {
      if (v === null || v === undefined) store.delete(k);
      else store.set(k, v);
    }
  });
  vi.stubGlobal('chrome', {
    storage: { local: { get: localGet, set: localSet } },
    permissions: { contains: vi.fn(async () => false) },
  });
}

const config = { concurrency: 2, timeout: 1000, checkIntranet: false, followRedirects: true };
const items = [
  { id: 'a', url: 'https://a.example.com/' },
  { id: 'b', url: 'https://b.example.com/' },
];

function resetState() {
  useScanStore.setState({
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
  });
}

beforeEach(() => {
  store.clear();
  FakeWorker.instances = [];
  installChrome();
  vi.stubGlobal('Worker', FakeWorker);
  vi.useFakeTimers();
  resetState();
});

afterEach(async () => {
  await useScanStore.getState().cancel();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('scan store', () => {
  it('starts a worker, stores results, maps urlKey and acknowledges diff', async () => {
    const p = useScanStore.getState().start(items, config, { a: undefined, b: 'dead' });
    await p;
    const worker = FakeWorker.instances[0];
    expect(worker.posted[0]).toMatchObject({ type: 'scan', items, concurrency: 2 });
    worker.emit({ type: 'result', id: 'a', result: { status: 'dead', checkedAt: 100 } });
    worker.emit({ type: 'progress', done: 1, total: 2, url: items[0].url });
    await vi.advanceTimersByTimeAsync(60);
    expect(useScanStore.getState().results.a).toMatchObject({ status: 'dead' });
    expect(useScanStore.getState().done).toBe(1);
    worker.emit({ type: 'result', id: 'b', result: { status: 'ok', checkedAt: 101 } });
    worker.emit({ type: 'done' });
    // flushResults 在 done 时同步落盘
    const state = useScanStore.getState();
    expect(state.status).toBe('done');
    expect(state.results.b).toMatchObject({ status: 'ok' });
    expect(store.has(STORAGE_KEYS.scanState)).toBe(false);

    const meta = state.applyResults({}, new Map([['a', 'a.example.com']]));
    expect(meta['a.example.com'].check).toMatchObject({ status: 'dead' });
    state.acknowledge();
    const after = useScanStore.getState();
    expect(after.status).toBe('idle');
    expect(after.lastDiffIds?.dead).toEqual(['a']);
    expect(after.results).toEqual({});
  });

  it('hydrates a paused scan and resumes only the pending items', async () => {
    store.set(STORAGE_KEYS.scanState, {
      pending: [items[1]],
      done: 1,
      total: 2,
      results: { a: { status: 'dead', checkedAt: 100 } },
      elapsedMs: 500,
      keys: { a: 'a.example.com', b: 'b.example.com' },
    });
    await useScanStore.getState().hydrate();
    expect(useScanStore.getState()).toMatchObject({ status: 'paused', done: 1, total: 2, elapsedMs: 500 });
    await useScanStore.getState().resume();
    const worker = FakeWorker.instances.at(-1)!;
    expect(worker.posted[0]).toMatchObject({ items: [items[1]] });
    worker.emit({ type: 'result', id: 'b', result: { status: 'ok', checkedAt: 101 } });
    worker.emit({ type: 'done' });
    expect(useScanStore.getState().results.b).toMatchObject({ status: 'ok' });
    const meta = useScanStore.getState().applyResults({});
    expect(meta['b.example.com'].check).toMatchObject({ status: 'ok' });
  });

  it('pauses when the worker errors and persists unfinished items', async () => {
    await useScanStore.getState().start(items, config);
    const worker = FakeWorker.instances[0];
    worker.emit({ type: 'result', id: 'a', result: { status: 'dead', checkedAt: 100 } });
    worker.fail();
    await vi.advanceTimersByTimeAsync(0);
    const state = useScanStore.getState();
    expect(state.status).toBe('paused');
    expect(state.results.a).toBeTruthy();
    const saved = store.get(STORAGE_KEYS.scanState) as { pending: typeof items };
    expect(saved.pending.map((x) => x.id)).toEqual(['b']);
  });

  it('cancel terminates the worker and clears persisted state', async () => {
    await useScanStore.getState().start(items, config);
    const worker = FakeWorker.instances[0];
    await useScanStore.getState().cancel();
    expect(worker.terminated).toBe(true);
    expect(useScanStore.getState()).toMatchObject({ status: 'idle', done: 0, total: 0, results: {} });
    expect(store.has(STORAGE_KEYS.scanState)).toBe(false);
  });

  it('ignores messages from stale runs after pause', async () => {
    await useScanStore.getState().start(items, config);
    const worker = FakeWorker.instances[0];
    useScanStore.getState().pause();
    expect(useScanStore.getState().status).toBe('paused');
    worker.emit({ type: 'result', id: 'a', result: { status: 'dead', checkedAt: 1 } });
    await vi.advanceTimersByTimeAsync(60);
    expect(useScanStore.getState().results).toEqual({});
  });
});
