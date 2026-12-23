import { describe, expect, it } from 'vitest';
import { bulkActionsFor } from './bulk-actions';

describe('bulkActionsFor', () => {
  it('returns no actions without selection', () => {
    expect(bulkActionsFor('dead', 0)).toEqual([]);
  });

  it('uses the same action set for every scan group', () => {
    const single = ['ok', 'update', 'search', 'edit', 'recheck', 'ignore', 'delete'];
    expect(bulkActionsFor('dead', 1)).toEqual(single);
    expect(bulkActionsFor('redirected', 1)).toEqual(single);
    expect(bulkActionsFor('needs-review', 1)).toEqual(single);
  });

  it('drops single-item only actions when multiple bookmarks are selected', () => {
    const multiple = ['ok', 'update', 'recheck', 'ignore', 'delete'];
    expect(bulkActionsFor('dead', 2)).toEqual(multiple);
    expect(bulkActionsFor('redirected', 3)).toEqual(multiple);
    expect(bulkActionsFor('needs-review', 20)).toEqual(multiple);
  });
});
