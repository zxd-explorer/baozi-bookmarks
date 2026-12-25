import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAllStored, getSynced, isSelfWrite, setStored, setSynced } from './storage';

interface SyncMock {
  data: Map<string, unknown>;
  maxItemBytes: number;
  failSet?: boolean;
  get: (keys: string | string[] | null) => Promise<Record<string, unknown>>;
  set: (obj: Record<string, unknown>) => Promise<void>;
  remove: (keys: string | string[]) => Promise<void>;
}

function makeSync(initial: Record<string, unknown> = {}, maxItemBytes = 8192): SyncMock {
  const data = new Map(Object.entries(initial));
  const mock: SyncMock = {
    data,
    maxItemBytes,
    get: vi.fn(async (keys: string | string[] | null) => {
      const list = keys === null ? [...data.keys()] : Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of list) if (data.has(k)) out[k] = data.get(k);
      return out;
    }),
    set: vi.fn(async (obj: Record<string, unknown>) => {
      if (mock.failSet) throw new Error('QUOTA_BYTES quota exceeded');
      for (const [k, v] of Object.entries(obj)) {
        const bytes = new TextEncoder().encode(JSON.stringify({ [k]: v })).length;
        if (bytes > mock.maxItemBytes) throw new Error('QUOTA_BYTES_PER_ITEM quota exceeded');
      }
      for (const [k, v] of Object.entries(obj)) data.set(k, v);
    }),
    remove: vi.fn(async (keys: string | string[]) => {
      for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k);
    }),
  };
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('self write tracking', () => {
  it('consumes each pending self write once and ignores cross-tab same-value replays', async () => {
    const sync = makeSync();
    const local = {
      data: new Map<string, unknown>(),
      get: vi.fn(async (keys: string | string[] | null) => {
        const list = keys === null ? [...local.data.keys()] : Array.isArray(keys) ? keys : [keys];
        const out: Record<string, unknown> = {};
        for (const k of list) if (local.data.has(k)) out[k] = local.data.get(k);
        return out;
      }),
      set: vi.fn(async (obj: Record<string, unknown>) => {
        for (const [k, v] of Object.entries(obj)) local.data.set(k, v);
      }),
      remove: vi.fn(async (keys: string | string[]) => {
        for (const k of Array.isArray(keys) ? keys : [keys]) local.data.delete(k);
      }),
    };
    vi.stubGlobal('chrome', { storage: { local, sync } });
    await setStored('baozi.meta', { a: 1 });
    expect(isSelfWrite('local', 'baozi.meta', { a: 1 })).toBe(true);
    // 同值再次出现（另一标签页重放旧值）不再被当成自写回声
    expect(isSelfWrite('local', 'baozi.meta', { a: 1 })).toBe(false);
    // 两次同值写入可分别消费两次
    await setStored('baozi.settings', { a: 1 });
    await setStored('baozi.settings', { a: 1 });
    expect(isSelfWrite('local', 'baozi.settings', { a: 1 })).toBe(true);
    expect(isSelfWrite('local', 'baozi.settings', { a: 1 })).toBe(true);
    expect(isSelfWrite('local', 'baozi.settings', { a: 1 })).toBe(false);
    await setSynced('baozi.meta', { a: 1 });
    expect(isSelfWrite('sync', 'baozi.meta', { a: 1 })).toBe(true);
    expect(isSelfWrite('sync', 'baozi.meta', { a: 1 })).toBe(false);
  });

  it('drops pending self writes when the write fails or expires', async () => {
    vi.useFakeTimers();
    try {
      const sync = makeSync();
      vi.stubGlobal('chrome', { storage: { sync } });
      sync.failSet = true;
      expect(await setSynced('baozi.meta', { a: 2 })).toBe(false);
      expect(isSelfWrite('sync', 'baozi.meta', { a: 2 })).toBe(false);

      sync.failSet = false;
      expect(await setSynced('baozi.meta', { a: 3 })).toBe(true);
      vi.advanceTimersByTime(10_001);
      expect(isSelfWrite('sync', 'baozi.meta', { a: 3 })).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('recognizes values written by this context in local and sync storage', async () => {
    const sync = makeSync();
    const local = {
      data: new Map<string, unknown>(),
      get: vi.fn(async (keys: string | string[] | null) => {
        const list = keys === null ? [...local.data.keys()] : Array.isArray(keys) ? keys : [keys];
        const out: Record<string, unknown> = {};
        for (const k of list) if (local.data.has(k)) out[k] = local.data.get(k);
        return out;
      }),
      set: vi.fn(async (obj: Record<string, unknown>) => {
        for (const [k, v] of Object.entries(obj)) local.data.set(k, v);
      }),
      remove: vi.fn(async (keys: string | string[]) => {
        for (const k of Array.isArray(keys) ? keys : [keys]) local.data.delete(k);
      }),
    };
    vi.stubGlobal('chrome', { storage: { local, sync } });
    await setStored('baozi.meta', { a: { tags: ['x'] } });
    expect(isSelfWrite('local', 'baozi.meta', { a: { tags: ['x'] } })).toBe(true);
    expect(isSelfWrite('local', 'baozi.meta', { a: { tags: ['y'] } })).toBe(false);
    await setSynced('baozi.meta', { a: { tags: ['x'] } });
    expect(isSelfWrite('sync', 'baozi.meta', { a: { tags: ['x'] } })).toBe(true);
    expect(isSelfWrite('sync', 'baozi.meta', { a: { tags: ['y'] } })).toBe(false);
  });
});

describe('sync storage chunking', () => {
  it('keeps small values as a single direct key', async () => {
    const sync = makeSync();
    vi.stubGlobal('chrome', { storage: { sync } });
    expect(await setSynced('baozi.meta', { 'a.com': { tags: ['x'] } })).toBe(true);
    expect([...sync.data.keys()]).toEqual(['baozi.meta']);
    expect(await getSynced('baozi.meta', {})).toEqual({ 'a.com': { tags: ['x'] } });
  });

  it('splits large values under the 8KB per-item quota and reassembles them', async () => {
    const sync = makeSync({}, 8192);
    vi.stubGlobal('chrome', { storage: { sync } });
    const big: Record<string, { tags: string[]; note: string }> = {};
    for (let i = 0; i < 400; i++) {
      big[`site-${i}.example.com`] = { tags: ['标签', '引号"', '反斜杠\\'], note: '很长的备注'.repeat(8) };
    }
    expect(new TextEncoder().encode(JSON.stringify({ 'baozi.meta': big })).length).toBeGreaterThan(8192);
    expect(await setSynced('baozi.meta', big)).toBe(true);
    for (const [k, v] of sync.data) {
      expect(new TextEncoder().encode(JSON.stringify({ [k]: v })).length).toBeLessThanOrEqual(8192);
    }
    expect(await getSynced('baozi.meta', {})).toEqual(big);
  });

  it('removes stale chunks when a chunked value shrinks or becomes direct', async () => {
    const sync = makeSync({}, 8192);
    vi.stubGlobal('chrome', { storage: { sync } });
    const big = { a: '字'.repeat(6000) };
    expect(await setSynced('baozi.meta', big)).toBe(true);
    const chunkedKeys = [...sync.data.keys()].filter((k) => k.startsWith('baozi.meta.'));
    expect(chunkedKeys.length).toBeGreaterThan(0);

    const small = { a: '小' };
    expect(await setSynced('baozi.meta', small)).toBe(true);
    expect([...sync.data.keys()]).toEqual(['baozi.meta']);
    expect(await getSynced('baozi.meta', {})).toEqual(small);
  });

  it('returns false and keeps the previous value when quota fails', async () => {
    const sync = makeSync();
    vi.stubGlobal('chrome', { storage: { sync } });
    const first = { a: 1 };
    expect(await setSynced('baozi.meta', first)).toBe(true);
    sync.failSet = true;
    expect(await setSynced('baozi.meta', { a: 2 })).toBe(false);
    expect(await getSynced('baozi.meta', {})).toEqual(first);
  });

  it('handles lone surrogates and concurrent writes under the quota', async () => {
    const sync = makeSync({}, 8192);
    vi.stubGlobal('chrome', { storage: { sync } });
    const weird = { text: '\ud800'.repeat(3000) };
    expect(await setSynced('baozi.meta', weird)).toBe(true);
    for (const [k, v] of sync.data) {
      expect(new TextEncoder().encode(JSON.stringify({ [k]: v })).length).toBeLessThanOrEqual(8192);
    }
    expect(await getSynced('baozi.meta', {})).toEqual(weird);
    const results = await Promise.all([
      setSynced('baozi.meta', { order: 1 }),
      setSynced('baozi.meta', { order: 2 }),
      setSynced('baozi.meta', { order: 3 }),
    ]);
    expect(results.every(Boolean)).toBe(true);
    expect(await getSynced('baozi.meta', {})).toEqual({ order: 3 });
  });

  it('clears chunked keys with clearAllStored', async () => {
    const sync = makeSync({}, 8192);
    const local = new Map<string, unknown>();
    vi.stubGlobal('chrome', {
      storage: {
        sync,
        local: {
          get: async (key: string | null) =>
            Object.fromEntries(key === null ? local : [[key, local.get(key)]]),
          set: async (obj: Record<string, unknown>) => {
            for (const [k, v] of Object.entries(obj)) local.set(k, v);
          },
          remove: async (keys: string[]) => keys.forEach((k) => local.delete(k)),
        },
      },
    });
    expect(await setSynced('baozi.meta', { a: '长'.repeat(6000) })).toBe(true);
    expect(sync.data.size).toBeGreaterThan(1);
    await clearAllStored();
    expect(sync.data.size).toBe(0);
  });
});
