import { describe, expect, it } from 'vitest';
import { buildRunSummary } from './run-summary';
import type { OpRecord } from './undo';

const updateOp: OpRecord = {
  id: 'o1',
  at: 1,
  action: 'update',
  summary: 'x',
  affected: [{ bookmarkId: 'a', before: null, after: null }, { bookmarkId: 'b', before: null, after: null }],
};
const deleteOp: OpRecord = { id: 'o2', at: 2, action: 'delete', summary: 'y', affected: [] };

describe('buildRunSummary', () => {
  it('computes deltas and score change', () => {
    const s = buildRunSummary(
      { bookmarkCount: 10, folderCount: 5, score: 70 },
      { bookmarkCount: 8, folderCount: 3, score: 83 },
      [updateOp, deleteOp],
    );
    expect(s).toEqual({ deleted: 2, updated: 2, folders: 2, scoreBefore: 70, scoreAfter: 83 });
  });

  it('never returns negative deltas', () => {
    const s = buildRunSummary(
      { bookmarkCount: 1, folderCount: 1, score: 90 },
      { bookmarkCount: 2, folderCount: 2, score: 90 },
      [],
    );
    expect(s.deleted).toBe(0);
    expect(s.folders).toBe(0);
    expect(s.updated).toBe(0);
  });
});
