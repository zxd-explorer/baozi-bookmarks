import { describe, expect, it } from 'vitest';
import { undoRecord } from './ops';
import type { OpRecord } from '../../core/undo';

function metaOp(affected: OpRecord['affected']): OpRecord {
  return { id: 'op-meta', at: 1, action: 'meta', summary: 'meta', affected };
}

describe('undo meta ops', () => {
  it('restores ignored flag and keeps other meta fields', async () => {
    const op = metaOp([
      { before: { urlKey: 'example.com', ignored: false }, after: { urlKey: 'example.com', ignored: true } },
    ]);
    const { meta } = await undoRecord(op, { 'example.com': { ignored: true, tags: ['a'] } });
    expect(meta['example.com']).toEqual({ tags: ['a'] });
  });

  it('skips restoring ignored when the value changed after the op', async () => {
    const op = metaOp([
      { before: { urlKey: 'example.com', ignored: false }, after: { urlKey: 'example.com', ignored: true } },
    ]);
    const { meta } = await undoRecord(op, { 'example.com': { ignored: false } });
    expect(meta['example.com']).toEqual({ ignored: false });
  });

  it('restores check while leaving ignored untouched', async () => {
    const prev = { status: 'needs-review' as const, checkedAt: 1 };
    const next = { status: 'ok' as const, checkedAt: 2 };
    const op = metaOp([
      { before: { urlKey: 'example.com', check: prev }, after: { urlKey: 'example.com', check: next } },
    ]);
    const { meta } = await undoRecord(op, { 'example.com': { check: next, ignored: true } });
    expect(meta['example.com']).toEqual({ check: prev, ignored: true });
  });
});
