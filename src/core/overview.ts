import type { BookmarkIndex, MetaMap } from './types';
import { computeStats } from './tree';
import { computeScore } from './stats';
import { countDuplicateExtras } from './dedupe';
import { findEmptyFolders } from './folder';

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

function countStatuses(index: BookmarkIndex, meta: MetaMap) {
  let broken = 0;
  let redirected = 0;
  let needsReview = 0;
  let unscanned = 0;
  for (const b of index.bookmarks) {
    const entry = meta[b.urlKey];
    if (entry?.ignored) continue;
    const st = entry?.check?.status;
    if (st === 'dead') broken++;
    else if (st === 'redirected') redirected++;
    else if (st === 'needs-review') needsReview++;
    if (b.urlKey && !st) unscanned++;
  }
  return { broken, redirected, needsReview, unscanned };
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

export function computeOverviewData(index: BookmarkIndex, meta: MetaMap): OverviewData {
  const stats = computeStats(index, meta);
  const counts = countStatuses(index, meta);
  const dup = countDuplicateExtras(index, meta);
  const emptyFolders = findEmptyFolders(index).length;
  const score = computeScore({
    broken: counts.broken,
    dup,
    emptyFolders,
    unclassified: stats.unclassified,
  });
  return {
    bookmarkCount: stats.bookmarkCount,
    folderCount: stats.folderCount,
    score,
    unclassified: stats.unclassified,
    broken: counts.broken,
    dup,
    emptyFolders,
    redirected: counts.redirected,
    needsReview: counts.needsReview,
    unscanned: counts.unscanned,
  };
}
