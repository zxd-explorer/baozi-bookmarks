import { describe, expect, it } from 'vitest';
import { summarizeScanDiff } from './scan-diff';

describe('summarizeScanDiff', () => {
  it('counts new problems, recovered and unchanged', () => {
    const diff = summarizeScanDiff(
      { a: 'ok', b: undefined, c: 'dead', d: 'redirected' },
      {
        a: { status: 'dead' }, // new dead
        b: { status: 'needs-review' }, // new needs-review
        c: { status: 'ok' }, // recovered
        d: { status: 'redirected' }, // unchanged problem
      },
    );
    expect(diff).toEqual({ newDead: 1, newRedirected: 0, newNeedsReview: 1, recovered: 1, unchanged: 1 });
  });

  it('does not recount an existing dead link as new', () => {
    const diff = summarizeScanDiff({ a: 'dead' }, { a: { status: 'dead' } });
    expect(diff.newDead).toBe(0);
    expect(diff.unchanged).toBe(1);
  });

  it('counts new redirected links', () => {
    const diff = summarizeScanDiff({}, { a: { status: 'redirected' }, b: { status: 'ok' } });
    expect(diff.newRedirected).toBe(1);
    expect(diff.unchanged).toBe(1);
    expect(diff.recovered).toBe(0);
  });
});
