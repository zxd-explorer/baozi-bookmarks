import { describe, expect, it } from 'vitest';
import { bulkActionsFor } from './bulk-actions';

describe('bulkActionsFor', () => {
  it('returns no actions without selection', () => {
    expect(bulkActionsFor('dead', 0)).toEqual([]);
  });

  it('uses the same action set for every scan group', () => {
    const expected = ['edit', 'search', 'ok', 'update', 'recheck', 'ignore', 'delete'];
    expect(bulkActionsFor('dead', 2)).toEqual(expected);
    expect(bulkActionsFor('redirected', 1)).toEqual(expected);
    expect(bulkActionsFor('needs-review', 3)).toEqual(expected);
  });
});
