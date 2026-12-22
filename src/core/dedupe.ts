import type { BookmarkIndex, FlatBookmark, MetaMap } from './types';

export interface DupGroup {
  key: string;
  bookmarks: FlatBookmark[];
}

export function groupDuplicates(index: BookmarkIndex, meta?: MetaMap): DupGroup[] {
  const map = new Map<string, FlatBookmark[]>();
  for (const b of index.bookmarks) {
    if (!b.urlKey) continue;
    if (meta && meta[b.urlKey]?.ignored) continue;
    const list = map.get(b.urlKey) ?? [];
    list.push(b);
    map.set(b.urlKey, list);
  }
  return [...map.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([key, bookmarks]) => ({ key, bookmarks }))
    .sort((a, b) => b.bookmarks.length - a.bookmarks.length);
}

export function pickKeep(group: FlatBookmark[], visits?: Record<string, number>): FlatBookmark {
  if (visits) {
    let best = group[0];
    let bestVisits = -1;
    for (const b of group) {
      const v = visits[b.id] ?? 0;
      if (v > bestVisits) {
        best = b;
        bestVisits = v;
      }
    }
    if (bestVisits > 0) return best;
  }
  let earliest = group[0];
  for (const b of group) {
    if ((b.dateAdded ?? Number.MAX_SAFE_INTEGER) < (earliest.dateAdded ?? Number.MAX_SAFE_INTEGER)) {
      earliest = b;
    }
  }
  return earliest;
}

export function countDuplicateExtras(index: BookmarkIndex, meta?: MetaMap): number {
  const counts = new Map<string, number>();
  for (const b of index.bookmarks) {
    if (!b.urlKey) continue;
    if (meta && meta[b.urlKey]?.ignored) continue;
    counts.set(b.urlKey, (counts.get(b.urlKey) ?? 0) + 1);
  }
  let extras = 0;
  for (const n of counts.values()) if (n > 1) extras += n - 1;
  return extras;
}
