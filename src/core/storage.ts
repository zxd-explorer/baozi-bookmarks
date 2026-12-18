export const STORAGE_KEYS = {
  settings: 'baozi.settings',
  meta: 'baozi.meta',
  ops: 'baozi.ops',
  snapshots: 'baozi.snapshots',
  scanState: 'baozi.scanState',
  audit: 'baozi.audit',
  rules: 'baozi.rules',
  smartFolders: 'baozi.smartFolders',
  trend: 'baozi.trend',
} as const;

const memory = new Map<string, unknown>();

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

export async function setSynced<T>(key: string, value: T): Promise<void> {
  try {
    if (!hasChromeSync()) return;
    await chrome.storage.sync.set({ [key]: value });
  } catch {
    // sync quota / offline: local copy still saved
  }
}

export async function setStored<T>(key: string, value: T): Promise<void> {
  try {
    if (!hasChromeStorage()) {
      memory.set(key, value);
      return;
    }
    await chrome.storage.local.set({ [key]: value });
  } catch {
    // storage failures are non-fatal; state stays in memory for this session
  }
}
