import type { BookmarkIndex, MetaMap } from './types';
import { computeStats } from './tree';
import { computeScore } from './stats';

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

export function deriveOverview(index: BookmarkIndex, meta: MetaMap, extra?: OverviewExtra): Overview {
  const stats = computeStats(index, meta);
  const score = computeScore({
    bookmarkCount: stats.bookmarkCount,
    broken: extra?.broken ?? 0,
    dup: extra?.dup ?? 0,
    emptyFolders: extra?.emptyFolders ?? 0,
    unclassified: stats.unclassified,
  });
  return {
    bookmarkCount: stats.bookmarkCount,
    folderCount: stats.folderCount,
    score,
    unclassified: stats.unclassified,
  };
}
