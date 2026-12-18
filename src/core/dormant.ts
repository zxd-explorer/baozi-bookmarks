import type { BookmarkIndex, FlatBookmark } from './types';

export const DORMANT_DAYS = 365;

export interface DormantResult {
  neverVisited: FlatBookmark[];
  stale: FlatBookmark[];
}

export function findDormant(index: BookmarkIndex, visitsByBookmarkId: Record<string, number>): DormantResult {
  const neverVisited: FlatBookmark[] = [];
  const stale: FlatBookmark[] = [];
  for (const b of index.bookmarks) {
    const v = visitsByBookmarkId[b.id] ?? 0;
    if (v === 0) neverVisited.push(b);
  }
  return { neverVisited, stale };
}

export function findStaleBookmarks(
  index: BookmarkIndex,
  lastVisitByBookmarkId: Record<string, number>,
  now = Date.now(),
): FlatBookmark[] {
  const cutoff = now - DORMANT_DAYS * 24 * 60 * 60 * 1000;
  return index.bookmarks.filter((b) => {
    const t = lastVisitByBookmarkId[b.id];
    return t !== undefined && t < cutoff;
  });
}
