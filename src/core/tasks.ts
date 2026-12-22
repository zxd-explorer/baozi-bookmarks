import type { BookmarkIndex, MetaMap } from './types';
import { findEmptyFolders, findSingleBookmarkFolders } from './folder';
import { countDuplicateExtras } from './dedupe';
import { planFlatten } from './flatten';
import { isUnclassified } from './tree';

export interface TaskCounts {
  unscanned: number;
  broken: number;
  redirected: number;
  needsReview: number;
  duplicates: number;
  emptyFolders: number;
  singleFolders: number;
  deepBookmarks: number;
  unclassified: number;
}

export function computeTaskCounts(index: BookmarkIndex, meta: MetaMap): TaskCounts {
  let unscanned = 0;
  let broken = 0;
  let redirected = 0;
  let needsReview = 0;
  let unclassified = 0;
  for (const b of index.bookmarks) {
    const entry = meta[b.urlKey];
    if (entry?.ignored) continue;
    const st = entry?.check?.status;
    if (!st && b.urlKey) unscanned++;
    else if (st === 'dead') broken++;
    else if (st === 'redirected') redirected++;
    else if (st === 'needs-review') needsReview++;
    if (isUnclassified(b, meta)) unclassified++;
  }
  return {
    unscanned,
    broken,
    redirected,
    needsReview,
    duplicates: countDuplicateExtras(index, meta),
    emptyFolders: findEmptyFolders(index).length,
    singleFolders: findSingleBookmarkFolders(index).length,
    deepBookmarks: planFlatten(index).length,
    unclassified,
  };
}
