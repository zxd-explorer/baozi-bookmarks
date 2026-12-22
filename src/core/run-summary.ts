import type { OpRecord } from './undo';

export interface RunStats {
  bookmarkCount: number;
  folderCount: number;
  score: number;
}

export interface RunSummary {
  deleted: number;
  updated: number;
  folders: number;
  scoreBefore: number;
  scoreAfter: number;
}

/** 根据整理前后的统计与本次操作记录生成本次整理摘要。 */
export function buildRunSummary(before: RunStats, after: RunStats, ops: OpRecord[]): RunSummary {
  const updated = ops
    .filter((o) => o.action === 'update' || o.action === 'rename')
    .reduce((n, o) => n + o.affected.length, 0);
  return {
    deleted: Math.max(0, before.bookmarkCount - after.bookmarkCount),
    updated,
    folders: Math.max(0, before.folderCount - after.folderCount),
    scoreBefore: before.score,
    scoreAfter: after.score,
  };
}
