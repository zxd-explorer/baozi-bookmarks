import type { BookmarkIndex, MetaMap, Snapshot } from './types';

export const MAX_SNAPSHOTS = 10;

export function addSnapshot(list: Snapshot[], snap: Snapshot): Snapshot[] {
  return [snap, ...list].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_SNAPSHOTS);
}

export function mergeMetaOnRestore(current: MetaMap, snapshotMeta: MetaMap): MetaMap {
  const out: MetaMap = { ...current };
  for (const [key, entry] of Object.entries(snapshotMeta)) {
    const prev = out[key] ?? {};
    out[key] = {
      ...prev,
      ...entry,
      tags: [...new Set([...(prev.tags ?? []), ...(entry.tags ?? [])])],
    };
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
