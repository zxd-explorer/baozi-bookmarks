import { describe, expect, it } from 'vitest';
import { nextEditedChanges, visibleEditedChanges } from './edited';

describe('edited changes', () => {
  it('records only actually changed fields and merges later edits', () => {
    const first = nextEditedChanges(undefined, { title: 'Old', url: 'https://a.com/' }, { title: 'New' });
    expect(first).toEqual({ title: { before: 'Old', after: 'New' } });
    const second = nextEditedChanges(first, { title: 'New', url: 'https://a.com/' }, { url: 'https://b.com/' });
    expect(second).toEqual({
      title: { before: 'Old', after: 'New' },
      url: { before: 'https://a.com/', after: 'https://b.com/' },
    });
    const typed = nextEditedChanges(second, { title: 'New', url: 'https://b.com/' }, { title: 'New' });
    expect(typed).toEqual(second);
  });

  it('keeps original before value when editing same field again', () => {
    const first = nextEditedChanges(undefined, { title: 'A', url: 'https://a.com/' }, { title: 'B' });
    const second = nextEditedChanges(first, { title: 'B', url: 'https://a.com/' }, { title: 'C' });
    expect(second.title).toEqual({ before: 'A', after: 'C' });
  });

  it('hides changes that no longer match current bookmark values', () => {
    const changes = {
      title: { before: 'Old', after: 'New' },
      url: { before: 'https://a.com/', after: 'https://b.com/' },
    };
    expect(visibleEditedChanges(changes, { title: 'New', url: 'https://b.com/' })).toEqual(changes);
    expect(visibleEditedChanges(changes, { title: 'Old', url: 'https://a.com/' })).toBeUndefined();
    expect(visibleEditedChanges(changes, { title: 'Old', url: 'https://b.com/' })).toEqual({
      url: changes.url,
    });
  });
});
