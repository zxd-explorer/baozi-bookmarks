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

  it('tracks tags, note and alias changes and hides stale values', () => {
    const first = nextEditedChanges(
      undefined,
      { title: 'T', url: 'https://a.com/', tags: ['旧'], note: '旧备注', alias: '旧别名' },
      { tags: ['旧', '新'], note: '新备注', alias: '' },
    );
    expect(first).toEqual({
      tags: { before: '旧', after: '旧，新' },
      note: { before: '旧备注', after: '新备注' },
      alias: { before: '旧别名', after: '' },
    });
    const current = { title: 'T', url: 'https://a.com/', tags: ['旧', '新'], note: '新备注', alias: '' };
    expect(visibleEditedChanges(first, current)).toEqual(first);
    expect(visibleEditedChanges(first, { ...current, alias: '又改了' })).toEqual({
      tags: first.tags,
      note: first.note,
    });
    expect(nextEditedChanges(first, current, { tags: ['旧', '新'], note: '新备注' })).toEqual(first);
  });
});
