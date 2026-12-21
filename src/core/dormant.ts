import type { BookmarkIndex, FlatBookmark } from './types';

export const DORMANT_DAYS = 365;

export interface DormantResult {
  neverVisited: FlatBookmark[];
}

export function findDormant(index: BookmarkIndex, visitsByBookmarkId: Record<string, number>): DormantResult {
  const neverVisited: FlatBookmark[] = [];
  for (const b of index.bookmarks) {
    if ((visitsByBookmarkId[b.id] ?? 0) === 0) neverVisited.push(b);
  }
  return { neverVisited };
}

export function findStaleBookmarks(
  index: BookmarkIndex,
  lastVisitByBookmarkId: Record<string, number>,
  now = Date.now(),
  days = DORMANT_DAYS,
): FlatBookmark[] {
  const cutoff = now - days * 24 * 60 * 60 * 1000;
  return index.bookmarks.filter((b) => {
    const t = lastVisitByBookmarkId[b.id];
    return t !== undefined && t < cutoff;
  });
}
