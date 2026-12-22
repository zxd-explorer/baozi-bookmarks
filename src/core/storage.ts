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

export async function getSynced<T>(key: string, fallback: T): Promise<T> {
  try {
    if (!hasChromeSync()) return fallback;
    const res = await chrome.storage.sync.get(key);
    const value = res?.[key];
    return value === undefined ? fallback : (value as T);
  } catch {
    return fallback;
  }
}

/** 写入同步存储；返回 false 表示配额/离线/权限等失败（调用方应给出反馈）。 */
export async function setSynced<T>(key: string, value: T): Promise<boolean> {
  try {
    if (!hasChromeSync()) return true;
    await enqueueWrite(`sync:${key}`, async () => {
      await chrome.storage.sync.set({ [key]: value });
    });
    return true;
  } catch {
    return false;
  }
}

/** 按 key 串行写入本地存储，避免并发读改写乱序覆盖；返回是否成功。 */
export async function setStored<T>(key: string, value: T): Promise<boolean> {
  try {
    if (!hasChromeStorage()) {
      memory.set(key, value);
      return true;
    }
    await enqueueWrite(`local:${key}`, async () => {
      await chrome.storage.local.set({ [key]: value });
    });
    return true;
  } catch {
    return false;
  }
}

/** 恢复出厂：清空所有 baozi.* 存储键（本地 + 同步 + session）。书签本身不动。 */
export async function clearAllStored(): Promise<void> {
  await Promise.allSettled([...writeQueues.values()]);
  writeQueues.clear();
  memory.clear();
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
