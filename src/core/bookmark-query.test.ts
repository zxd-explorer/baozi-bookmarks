import { describe, expect, it } from 'vitest';
import { buildBookmarkHash, parseBookmarkQuery, DEFAULT_BOOKMARK_QUERY } from './bookmark-query';

describe('bookmark query', () => {
  it('roundtrips all filter fields', () => {
    const state = {
      folderId: 'f1',
      search: 'react 文档',
      domain: 'github.com',
      tag: '开发',
      status: 'dead' as const,
      focus: 'b1',
    };
    const hash = buildBookmarkHash(state);
    expect(hash).toContain('#/bookmarks?');
    expect(parseBookmarkQuery(hash)).toEqual(state);
  });

  it('omits defaults', () => {
    expect(buildBookmarkHash(DEFAULT_BOOKMARK_QUERY)).toBe('#/bookmarks');
    expect(parseBookmarkQuery('#/bookmarks')).toEqual(DEFAULT_BOOKMARK_QUERY);
  });

  it('falls back for invalid status and non-bookmark route', () => {
    expect(parseBookmarkQuery('#/bookmarks?status=bad').status).toBe('all');
    expect(parseBookmarkQuery('#/scan?q=x')).toEqual(DEFAULT_BOOKMARK_QUERY);
    expect(parseBookmarkQuery('')).toEqual(DEFAULT_BOOKMARK_QUERY);
  });

  it('decodes encoded values', () => {
    const hash = buildBookmarkHash({ search: 'a&b=c', tag: '前端/React' });
    expect(parseBookmarkQuery(hash).search).toBe('a&b=c');
    expect(parseBookmarkQuery(hash).tag).toBe('前端/React');
  });
});
