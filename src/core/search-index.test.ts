import { describe, expect, it } from 'vitest';
import { SEARCH_INDEX_THRESHOLD, filterBookmarks, parseQuery } from './search';
import type { BookmarkIndex, FlatBookmark } from './types';

function bigIndex(n: number): BookmarkIndex {
  const bookmarks: FlatBookmark[] = [];
  const bookmarksById = new Map<string, FlatBookmark>();
  for (let i = 0; i < n; i++) {
    const special = i === n - 1;
    const b: FlatBookmark = {
      id: `b${i}`,
      parentId: '1',
      title: special ? '包子书签整理教程' : `Bookmark ${i}`,
      url: special ? 'https://example.com/baozi' : `https://site${i % 100}.example.com/page/${i}`,
      urlKey: special ? 'example.com/baozi' : `site${i % 100}.example.com/page/${i}`,
      folderId: '1',
      folderPath: '书签栏',
      folderDepth: 0,
      dateAdded: i,
    };
    bookmarks.push(b);
    bookmarksById.set(b.id, b);
  }
  return {
    bookmarks,
    folders: [{ id: '1', parentId: '0', title: '书签栏', path: '书签栏', depth: 0 }],
    foldersById: new Map([['1', { id: '1', parentId: '0', title: '书签栏', path: '书签栏', depth: 0 }]]),
    bookmarksById,
  };
}

describe('search inverted index', () => {
  const index = bigIndex(Math.max(SEARCH_INDEX_THRESHOLD, 20_001));

  it('matches pinyin initials and text beyond threshold', () => {
    const pinyin = filterBookmarks(index, parseQuery('bzsqzl'), {});
    expect(pinyin.map((b) => b.id)).toEqual(['b20000']);
    const text = filterBookmarks(index, parseQuery('bookmark 19999'), {});
    expect(text.map((b) => b.id)).toEqual(['b19999']);
    const missing = filterBookmarks(index, parseQuery('zzzzzz'), {});
    expect(missing).toEqual([]);
  });

  it('applies tag and dup filters on candidate results', () => {
    const meta = { 'example.com/baozi': { tags: ['整理'] } };
    expect(filterBookmarks(index, parseQuery('tag:整理 bzsqzl'), meta).map((b) => b.id)).toEqual(['b20000']);
    expect(filterBookmarks(index, parseQuery('tag:整理 bookmark'), meta)).toEqual([]);
    expect(filterBookmarks(index, parseQuery('is:dup baozi'), meta)).toEqual([]);
  });
});
