import type { BookmarkIndex, MetaMap } from './types';
import { computeScore } from './stats';
import { findEmptyFolders } from './folder';
import { isUnclassified } from './tree';

export interface Overview {
  bookmarkCount: number;
  folderCount: number;
  score: number;
  unclassified: number;
}

export interface OverviewExtra {
  broken?: number;
  dup?: number;
  emptyFolders?: number;
}

export interface OverviewData extends Overview {
  broken: number;
  dup: number;
  emptyFolders: number;
  redirected: number;
  needsReview: number;
  unscanned: number;
}

export function deriveOverview(index: BookmarkIndex, meta: MetaMap, extra?: OverviewExtra): Overview {
  const data = computeOverviewData(index, meta);
  const score = computeScore({
    broken: extra?.broken ?? data.broken,
    dup: extra?.dup ?? data.dup,
    emptyFolders: extra?.emptyFolders ?? data.emptyFolders,
    unclassified: data.unclassified,
  });
  return {
    bookmarkCount: data.bookmarkCount,
    folderCount: data.folderCount,
    score,
    unclassified: data.unclassified,
  };
}

/** 一次遍历书签同时产出状态计数、重复数与未归类数，避免各统计函数各扫一遍。 */
function scanBookmarks(index: BookmarkIndex, meta: MetaMap) {
  let broken = 0;
  let redirected = 0;
  let needsReview = 0;
  let unscanned = 0;
  let unclassified = 0;
  let dup = 0;
  const counts = new Map<string, number>();
  for (const b of index.bookmarks) {
    const entry = meta[b.urlKey];
    if (entry?.ignored) continue;
    const st = entry?.check?.status;
    if (st === 'dead') broken++;
    else if (st === 'redirected') redirected++;
    else if (st === 'needs-review') needsReview++;
    if (b.urlKey && !st) unscanned++;
    if (isUnclassified(b, meta)) unclassified++;
    if (b.urlKey) {
      const n = (counts.get(b.urlKey) ?? 0) + 1;
      counts.set(b.urlKey, n);
      if (n > 1) dup++;
    }
  }
  return { broken, redirected, needsReview, unscanned, unclassified, dup };
}

export function computeOverviewData(index: BookmarkIndex, meta: MetaMap): OverviewData {
  const scanned = scanBookmarks(index, meta);
  const emptyFolders = findEmptyFolders(index).length;
  const score = computeScore({
    broken: scanned.broken,
    dup: scanned.dup,
    emptyFolders,
    unclassified: scanned.unclassified,
  });
  return {
    bookmarkCount: index.bookmarks.length,
    folderCount: index.folders.length,
    score,
    unclassified: scanned.unclassified,
    broken: scanned.broken,
    dup: scanned.dup,
    emptyFolders,
    redirected: scanned.redirected,
    needsReview: scanned.needsReview,
    unscanned: scanned.unscanned,
  };
}
