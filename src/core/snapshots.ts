import type { BookmarkIndex, MetaMap, Snapshot, TreeNode } from './types';

export const MAX_SNAPSHOTS = 10;

export function addSnapshot(list: Snapshot[], snap: Snapshot): Snapshot[] {
  return [snap, ...list].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_SNAPSHOTS);
}

export function mergeMetaOnRestore(current: MetaMap, snapshotMeta: MetaMap): MetaMap {
  const out: MetaMap = { ...current };
  for (const [key, entry] of Object.entries(snapshotMeta)) {
    const prev = out[key] ?? {};
    const merged = {
      ...prev,
      ...entry,
      tags: [...new Set([...(prev.tags ?? []), ...(entry.tags ?? [])])],
    };
    // 扫描结果取更新的 checkedAt，避免恢复旧快照把最新失效/正常状态回退
    if (prev.check && entry.check) {
      merged.check = (entry.check.checkedAt ?? 0) > (prev.check.checkedAt ?? 0) ? entry.check : prev.check;
    } else if (prev.check) {
      merged.check = prev.check;
    } else if (entry.check) {
      merged.check = entry.check;
    } else {
      delete merged.check;
    }
    out[key] = merged;
  }
  return out;
}

export function snapshotFromIndex(
  index: BookmarkIndex,
  meta: MetaMap,
  tree: Snapshot['tree'],
  summary?: string,
  changes?: string[],
): Snapshot {
  return {
    id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
    bookmarkCount: index.bookmarks.length,
    summary,
    changes,
    tree,
    meta,
  };
}

/** 重命名恢复点（更新 summary，不改变其他字段）。 */
export function renameSnapshot(list: Snapshot[], id: string, summary: string): Snapshot[] {
  return list.map((s) => (s.id === id ? { ...s, summary } : s));
}

export const SNAPSHOT_EXPORT_FORMAT = 'baozi-snapshot';
export const SNAPSHOT_EXPORT_VERSION = 1;

/** 序列化单份恢复点为可交换 JSON。 */
export function exportSnapshot(snap: Snapshot): string {
  return JSON.stringify({ format: SNAPSHOT_EXPORT_FORMAT, version: SNAPSHOT_EXPORT_VERSION, snapshot: snap }, null, 2);
}

/** 校验并解析恢复点 JSON；格式/版本/结构不合法时抛错。 */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('invalid snapshot json');
  }
  if (!raw || typeof raw !== 'object') throw new Error('invalid snapshot');
  const obj = raw as { format?: unknown; version?: unknown; snapshot?: unknown };
  if (obj.format !== SNAPSHOT_EXPORT_FORMAT || obj.version !== SNAPSHOT_EXPORT_VERSION) {
    throw new Error('unsupported snapshot format');
  }
  const snap = obj.snapshot as Partial<Snapshot> | null | undefined;
  if (!snap || typeof snap !== 'object') throw new Error('invalid snapshot');
  if (typeof snap.id !== 'string' || !snap.id) throw new Error('invalid snapshot id');
  if (typeof snap.createdAt !== 'number' || !Number.isFinite(snap.createdAt)) throw new Error('invalid snapshot createdAt');
  if (!Array.isArray(snap.tree)) throw new Error('invalid snapshot tree');
  if (typeof snap.bookmarkCount !== 'number') throw new Error('invalid snapshot bookmarkCount');
  if (!snap.meta || typeof snap.meta !== 'object' || Array.isArray(snap.meta)) throw new Error('invalid snapshot meta');
  return {
    id: snap.id,
    createdAt: snap.createdAt,
    bookmarkCount: snap.bookmarkCount,
    ...(typeof snap.summary === 'string' ? { summary: snap.summary } : {}),
    ...(Array.isArray(snap.changes) ? { changes: snap.changes.filter((c): c is string => typeof c === 'string') } : {}),
    tree: snap.tree as TreeNode[],
    meta: snap.meta as MetaMap,
  };
}

export interface SnapshotDiff {
  /** 快照里有、当前没有的书签数（恢复后会新增）。 */
  added: number;
  /** 当前有、快照里没有的书签数（恢复后会删除）。 */
  removed: number;
  /** 同 id 但标题/网址/父目录不同的书签数。 */
  changed: number;
  /** meta 内容不同的 urlKey 数。 */
  metaChanged: number;
}

interface SnapBookmark {
  id: string;
  parentId?: string;
  title?: string;
  url?: string;
}

function snapshotBookmarks(tree: TreeNode[]): SnapBookmark[] {
  const out: SnapBookmark[] = [];
  const walk = (nodes: TreeNode[] | undefined): void => {
    for (const n of nodes ?? []) {
      if (n.url !== undefined) out.push({ id: n.id, parentId: n.parentId, title: n.title, url: n.url });
      if (n.children) walk(n.children);
    }
  };
  walk(tree);
  return out;
}

/** 比较恢复点与当前索引：恢复将新增/删除/修改多少书签、多少 meta 变化。 */
export function diffSnapshot(snap: Snapshot, index: BookmarkIndex, meta: MetaMap): SnapshotDiff {
  const snapBookmarks = snapshotBookmarks(snap.tree);
  const snapById = new Map(snapBookmarks.map((b) => [b.id, b]));
  let added = 0;
  let changed = 0;
  for (const b of snapBookmarks) {
    const current = index.bookmarksById.get(b.id);
    if (!current) {
      added++;
      continue;
    }
    if (
      (current.title ?? '') !== (b.title ?? '') ||
      current.url !== (b.url ?? '') ||
      (b.parentId !== undefined && current.parentId !== b.parentId)
    ) {
      changed++;
    }
  }
  let removed = 0;
  for (const b of index.bookmarks) if (!snapById.has(b.id)) removed++;
  const keys = new Set([...Object.keys(snap.meta), ...Object.keys(meta)]);
  let metaChanged = 0;
  for (const key of keys) {
    if (JSON.stringify(snap.meta[key] ?? null) !== JSON.stringify(meta[key] ?? null)) metaChanged++;
  }
  return { added, removed, changed, metaChanged };
}
