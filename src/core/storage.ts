export const STORAGE_KEYS = {
  settings: 'baozi.settings',
  meta: 'baozi.meta',
  ops: 'baozi.ops',
  snapshots: 'baozi.snapshots',
  scanState: 'baozi.scanState',
  audit: 'baozi.audit',
  rules: 'baozi.rules',
  smartFolders: 'baozi.smartFolders',
} as const;

const memory = new Map<string, unknown>();
const writeQueues = new Map<string, Promise<unknown>>();

const SELF_WRITE_TTL_MS = 10_000;
const SELF_WRITE_MAX = 32;
interface PendingWrite {
  id: number;
  sig: string;
  at: number;
}
const selfWrites = new Map<string, PendingWrite[]>();
let nextWriteId = 1;

type StorageArea = 'local' | 'sync';

function valueSignature(value: unknown): string {
  try {
    const s = JSON.stringify(value);
    let h1 = 5381;
    let h2 = 52711;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = ((h1 << 5) + h1 + c) >>> 0;
      h2 = ((h2 ^ c) * 16777619) >>> 0;
    }
    return `${s.length}:${h1}:${h2}`;
  } catch {
    return 'x';
  }
}

function recordSelfWrite(area: StorageArea, key: string, value: unknown): number {
  const bucketKey = `${area}:${key}`;
  const now = Date.now();
  const list = (selfWrites.get(bucketKey) ?? []).filter((p) => now - p.at <= SELF_WRITE_TTL_MS);
  const id = nextWriteId++;
  list.push({ id, sig: valueSignature(value), at: now });
  while (list.length > SELF_WRITE_MAX) list.shift();
  selfWrites.set(bucketKey, list);
  return id;
}

/** 写入失败时撤销已登记的待确认项，避免失败写入扩大误判窗口。 */
function cancelSelfWrite(area: StorageArea, key: string, id: number): void {
  const bucketKey = `${area}:${key}`;
  const list = selfWrites.get(bucketKey);
  if (!list) return;
  const i = list.findIndex((p) => p.id === id);
  if (i >= 0) list.splice(i, 1);
  if (list.length === 0) selfWrites.delete(bucketKey);
}

/**
 * 判断 storage.onChanged 事件是否是自己刚写入的回声（自写快照可能已过时，不能回写内存状态）。
 * 待确认写入命中即消费一条：同值的外部重放（如另一标签页撤销到旧值）不会被 10s 窗口长期误忽略。
 */
export function isSelfWrite(area: StorageArea, key: string, value: unknown): boolean {
  const bucketKey = `${area}:${key}`;
  const list = selfWrites.get(bucketKey);
  if (!list) return false;
  const now = Date.now();
  const sig = valueSignature(value);
  const i = list.findIndex((p) => p.sig === sig && now - p.at <= SELF_WRITE_TTL_MS);
  if (i < 0) {
    const alive = list.filter((p) => now - p.at <= SELF_WRITE_TTL_MS);
    if (alive.length === 0) selfWrites.delete(bucketKey);
    else selfWrites.set(bucketKey, alive);
    return false;
  }
  list.splice(i, 1);
  if (list.length === 0) selfWrites.delete(bucketKey);
  return true;
}

function enqueueWrite(taskKey: string, task: () => Promise<void>): Promise<void> {
  const prev = writeQueues.get(taskKey) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  writeQueues.set(
    taskKey,
    next.catch(() => undefined),
  );
  return next;
}

function hasChromeStorage(): boolean {
  return typeof globalThis.chrome !== 'undefined' && !!globalThis.chrome.storage?.local;
}

export async function getStored<T>(key: string, fallback: T): Promise<T> {
  try {
    if (!hasChromeStorage()) {
      return (memory.has(key) ? memory.get(key) : fallback) as T;
    }
    const res = await chrome.storage.local.get(key);
    const value = res?.[key];
    return value === undefined ? fallback : (value as T);
  } catch {
    return fallback;
  }
}

function hasChromeSync(): boolean {
  return typeof globalThis.chrome !== 'undefined' && !!globalThis.chrome.storage?.sync;
}

const SYNC_ITEM_LIMIT = 8000;
const CHUNK_COUNT = '__baoziSyncChunks';
const CHUNK_GEN = '__baoziSyncGen';

interface SyncChunkMarker {
  [CHUNK_COUNT]: number;
  [CHUNK_GEN]: string;
}

/** 同步值超出单键配额时改存分片，原键写标记对象；调用方无感。 */
export function isSyncChunkMarker(value: unknown): value is SyncChunkMarker {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const marker = value as Record<string, unknown>;
  return (
    Object.keys(marker).length === 2 &&
    typeof marker[CHUNK_COUNT] === 'number' &&
    Number.isInteger(marker[CHUNK_COUNT]) &&
    (marker[CHUNK_COUNT] as number) > 0 &&
    typeof marker[CHUNK_GEN] === 'string' &&
    (marker[CHUNK_GEN] as string).length > 0
  );
}

function utf8Bytes(s: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
  return unescape(encodeURIComponent(s)).length;
}

function chunkKey(key: string, gen: string, index: number): string {
  return `${key}.chunk.${gen}.${index}`;
}

/** JSON 字符串里单个码点的 UTF-8 字节数（含转义）。 */
function jsonCharBytes(cp: number): number {
  if (cp === 0x22 || cp === 0x5c || cp === 0x08 || cp === 0x0c || cp === 0x0a || cp === 0x0d || cp === 0x09) return 2;
  if (cp < 0x20) return 6;
  // 孤立代理项在 JSON.stringify 中会转义为 \\udxxx（6 字节）
  if (cp >= 0xd800 && cp <= 0xdfff) return 6;
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

/** 把 JSON 文本切成每条 sync 写入都不超过单键上限的字符串分片。 */
function splitSyncPayload(key: string, payload: string, gen: string): string[] {
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = SYNC_ITEM_LIMIT - utf8Bytes(JSON.stringify({ [chunkKey(key, gen, 0)]: '' }));
  for (const ch of payload) {
    const bytes = jsonCharBytes(ch.codePointAt(0)!);
    if (currentBytes + bytes > limit) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
      limit = SYNC_ITEM_LIMIT - utf8Bytes(JSON.stringify({ [chunkKey(key, gen, chunks.length)]: '' }));
    }
    current += ch;
    currentBytes += bytes;
  }
  if (current.length > 0 || chunks.length === 0) chunks.push(current);
  return chunks;
}

async function removeSyncChunks(key: string, marker: SyncChunkMarker): Promise<void> {
  try {
    const keys = Array.from({ length: marker[CHUNK_COUNT] }, (_, i) => chunkKey(key, marker[CHUNK_GEN], i));
    if (keys.length > 0) await chrome.storage.sync.remove(keys);
  } catch {
    // 清理旧分片失败不覆盖写入结果，残留键仍在 baozi. 命名空间内
  }
}

export async function getSynced<T>(key: string, fallback: T): Promise<T> {
  try {
    if (!hasChromeSync()) return fallback;
    const res = await chrome.storage.sync.get(key);
    const value = res?.[key];
    if (value === undefined) return fallback;
    if (!isSyncChunkMarker(value)) return value as T;
    const keys = Array.from({ length: value[CHUNK_COUNT] }, (_, i) => chunkKey(key, value[CHUNK_GEN], i));
    const parts = await chrome.storage.sync.get(keys);
    let joined = '';
    for (const k of keys) {
      const part = parts?.[k];
      if (typeof part !== 'string') return fallback;
      joined += part;
    }
    return JSON.parse(joined) as T;
  } catch {
    return fallback;
  }
}

/** 写入同步存储；单键超 8KB 自动分片；返回 false 表示配额/离线/权限等失败（调用方应给出反馈）。 */
export async function setSynced<T>(key: string, value: T): Promise<boolean> {
  const writeId = recordSelfWrite('sync', key, value);
  try {
    if (!hasChromeSync()) {
      cancelSelfWrite('sync', key, writeId);
      return true;
    }
    await enqueueWrite(`sync:${key}`, async () => {
      const raw = await chrome.storage.sync.get(key);
      const previous = raw?.[key];
      const prevMarker = isSyncChunkMarker(previous) ? previous : null;
      const directOk = utf8Bytes(JSON.stringify({ [key]: value })) <= SYNC_ITEM_LIMIT;
      if (directOk) {
        await chrome.storage.sync.set({ [key]: value });
        if (prevMarker) await removeSyncChunks(key, prevMarker);
        return;
      }
      let gen = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      while (prevMarker && prevMarker[CHUNK_GEN] === gen) {
        gen = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      }
      const chunks = splitSyncPayload(key, JSON.stringify(value), gen);
      const entries: Record<string, string> = {};
      chunks.forEach((chunk, i) => {
        entries[chunkKey(key, gen, i)] = chunk;
      });
      try {
        await chrome.storage.sync.set(entries);
        await chrome.storage.sync.set({
          [key]: { [CHUNK_COUNT]: chunks.length, [CHUNK_GEN]: gen } satisfies SyncChunkMarker,
        });
      } catch (err) {
        // 新分片写失败时清掉本次分片，保留旧标记和旧分片
        try {
          await chrome.storage.sync.remove(Object.keys(entries));
        } catch {
          // 忽略清理失败
        }
        throw err;
      }
      if (prevMarker) await removeSyncChunks(key, prevMarker);
    });
    return true;
  } catch {
    cancelSelfWrite('sync', key, writeId);
    return false;
  }
}

/** 按 key 串行写入本地存储，避免并发读改写乱序覆盖；返回是否成功。 */
export async function setStored<T>(key: string, value: T): Promise<boolean> {
  const writeId = recordSelfWrite('local', key, value);
  try {
    if (!hasChromeStorage()) {
      cancelSelfWrite('local', key, writeId);
      memory.set(key, value);
      return true;
    }
    await enqueueWrite(`local:${key}`, async () => {
      await chrome.storage.local.set({ [key]: value });
    });
    return true;
  } catch {
    cancelSelfWrite('local', key, writeId);
    return false;
  }
}

/** 恢复出厂：清空所有 baozi.* 存储键（本地 + 同步 + session）。书签本身不动。 */
export async function clearAllStored(): Promise<void> {
  await Promise.allSettled([...writeQueues.values()]);
  writeQueues.clear();
  memory.clear();
  selfWrites.clear();
  if (hasChromeStorage()) {
    try {
      const all = await chrome.storage.local.get(null);
      const keys = Object.keys(all).filter((k) => k.startsWith('baozi.'));
      if (keys.length > 0) await chrome.storage.local.remove(keys);
    } catch {
      // 清理失败留给调用方提示
    }
  }
  if (hasChromeSync()) {
    try {
      const all = await chrome.storage.sync.get(null);
      const keys = Object.keys(all).filter((k) => k.startsWith('baozi.'));
      if (keys.length > 0) await chrome.storage.sync.remove(keys);
    } catch {
      // 同上
    }
  }
  try {
    const session = (globalThis.chrome as { storage?: { session?: { get: (k: null) => Promise<Record<string, unknown>>; remove: (k: string[]) => Promise<void> } } }).storage?.session;
    if (session) {
      const all = await session.get(null);
      const keys = Object.keys(all).filter((k) => k.startsWith('baozi.'));
      if (keys.length > 0) await session.remove(keys);
    }
  } catch {
    // session 存储并非所有环境都有
  }
}
