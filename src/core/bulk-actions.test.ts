import { describe, expect, it } from 'vitest';
import { bulkActionsFor } from './bulk-actions';

describe('bulkActionsFor', () => {
  it('returns no actions without selection', () => {
    expect(bulkActionsFor('dead', 0)).toEqual([]);
  });

  it('maps each scan group to its actions', () => {
    expect(bulkActionsFor('dead', 2)).toEqual(['delete', 'recheck', 'ignore', 'edit']);
    expect(bulkActionsFor('redirected', 1)).toEqual(['update', 'ignore', 'edit']);
    expect(bulkActionsFor('needs-review', 3)).toEqual(['recheck', 'ignore', 'edit']);
  });
});
