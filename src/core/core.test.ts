import { describe, expect, it } from 'vitest';
import { flattenTree, computeStats, isRootLevelFolder } from './tree';
import { computeScore } from './stats';
import { groupDuplicates, pickKeep, countDuplicateExtras } from './dedupe';
import { findEmptyFolders, findSingleBookmarkFolders } from './folder';
import { filterBookmarks, fuzzyMatch, parseQuery } from './search';
import { deriveOverview } from './overview';
import { appendAudit } from './audit';
import { markUndone, canUndo, recordOp, type OpRecord } from './undo';
import type { TreeNode } from './types';

function sampleTree(): TreeNode[] {
  return [
    {
      id: '0',
      title: '',
      children: [
        {
          id: '1',
          title: '书签栏',
          parentId: '0',
          children: [
            {
              id: '10',
              title: '开发',
              parentId: '1',
              children: [
                { id: '100', title: 'GitHub', url: 'https://github.com/', parentId: '10', dateAdded: 1000 },
                { id: '101', title: 'GitHub 重复', url: 'https://www.github.com', parentId: '10', dateAdded: 2000 },
              ],
            },
            {
              id: '11',
              title: '空文件夹',
              parentId: '1',
              children: [],
            },
            {
              id: '12',
              title: '单条',
              parentId: '1',
              children: [{ id: '120', title: '单条书签', url: 'https://example.com/', parentId: '12' }],
            },
          ],
        },
        {
          id: '2',
          title: '其他书签',
          parentId: '0',
          children: [{ id: '200', title: '根级书签', url: 'https://example.org', parentId: '2' }],
        },
      ],
    },
  ];
}

describe('tree', () => {
  it('flattens tree and computes paths', () => {
    const index = flattenTree(sampleTree());
    expect(index.bookmarks.length).toBe(4);
    expect(index.folders.length).toBe(5);
    expect(index.foldersById.get('10')?.path).toBe('书签栏/开发');
    expect(index.bookmarksById.get('100')?.folderPath).toBe('书签栏/开发');
    expect(index.foldersById.get('1')?.depth).toBe(0);
  });

  it('works with non-standard root ids', () => {
    const tree: TreeNode[] = [
      { id: 'root-x', title: '', children: [{ id: 'bar-x', title: '书签栏', parentId: 'root-x', children: [{ id: 'b1', title: 'A', url: 'https://a.com', parentId: 'bar-x' }] }] },
    ];
    const index = flattenTree(tree);
    expect(index.bookmarks.length).toBe(1);
    expect(index.foldersById.get('bar-x')?.depth).toBe(0);
  });

  it('keeps folders with the same title separate by id', () => {
    const tree: TreeNode[] = [
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            title: '书签栏',
            parentId: '0',
            children: [
              { id: 'a', title: '同名', parentId: '1', children: [] },
              { id: 'b', title: '同名', parentId: '1', children: [] },
            ],
          },
        ],
      },
    ];
    const index = flattenTree(tree);
    expect(index.foldersById.get('a')?.id).toBe('a');
    expect(index.foldersById.get('b')?.id).toBe('b');
    expect(index.folders.length).toBe(3);
  });

  it('handles 10000 bookmarks', () => {
    const children = Array.from({ length: 10000 }, (_, i) => ({
      id: `b${i}`,
      title: `Bookmark ${i}`,
      url: `https://example.com/${i}`,
      parentId: '1',
    }));
    const index = flattenTree([{ id: '0', title: '', children: [{ id: '1', title: '书签栏', parentId: '0', children }] }]);
    expect(index.bookmarks.length).toBe(10000);
  });

  it('counts unclassified only for root-level untagged bookmarks', () => {
    const index = flattenTree(sampleTree());
    const stats = computeStats(index, {});
    expect(stats.bookmarkCount).toBe(4);
    expect(stats.unclassified).toBe(1);
    const meta = { 'example.org': { tags: ['x'] } };
    expect(computeStats(index, meta).unclassified).toBe(0);
  });

  it('handles empty index', () => {
    const index = flattenTree([]);
    expect(computeStats(index, {})).toEqual({ bookmarkCount: 0, folderCount: 0, unclassified: 0 });
    expect(deriveOverview(index, {})).toEqual({ bookmarkCount: 0, folderCount: 0, score: 100, unclassified: 0 });
    expect(Number.isNaN(deriveOverview(index, {}).score)).toBe(false);
  });

  it('detects root-level folders', () => {
    const index = flattenTree(sampleTree());
    expect(isRootLevelFolder(index.foldersById.get('1')!)).toBe(true);
    expect(isRootLevelFolder(index.foldersById.get('10')!)).toBe(false);
  });
});

describe('stats', () => {
  it('computes score', () => {
    expect(computeScore({ bookmarkCount: 10, broken: 1, dup: 1, emptyFolders: 1, unclassified: 1 })).toBe(93);
    expect(computeScore({ bookmarkCount: 0, broken: 0, dup: 0, emptyFolders: 0, unclassified: 0 })).toBe(100);
    expect(computeScore({ bookmarkCount: 1, broken: 50, dup: 0, emptyFolders: 0, unclassified: 0 })).toBe(0);
  });
});

describe('dedupe', () => {
  it('groups duplicates by urlKey and picks keep', () => {
    const index = flattenTree(sampleTree());
    const groups = groupDuplicates(index);
    expect(groups.length).toBe(1);
    expect(groups[0].bookmarks.length).toBe(2);
    expect(countDuplicateExtras(index)).toBe(1);
    expect(pickKeep(groups[0].bookmarks).id).toBe('100');
    expect(pickKeep(groups[0].bookmarks, { 101: 5 }).id).toBe('101');
  });
});

describe('folder', () => {
  it('finds empty and single-bookmark folders', () => {
    const index = flattenTree(sampleTree());
    expect(findEmptyFolders(index).map((f) => f.id)).toEqual(['11']);
    expect(findSingleBookmarkFolders(index).map((f) => f.id)).toEqual(['12']);
  });
});

describe('search', () => {
  it('parses query syntax', () => {
    expect(parseQuery('site:github.com tag:ai is:dead 学习')).toEqual({ text: '学习', site: 'github.com', tag: 'ai', is: 'dead' });
    expect(parseQuery('is:nope hi')).toEqual({ text: 'hi' });
  });

  it('matches text, site, tag, is', () => {
    const index = flattenTree(sampleTree());
    const meta = { 'github.com': { tags: ['code'], check: { status: 'dead' as const, checkedAt: 1 } } };
    expect(filterBookmarks(index, parseQuery('site:github.com'), meta).length).toBe(2);
    expect(filterBookmarks(index, parseQuery('tag:code'), meta).length).toBe(2);
    expect(filterBookmarks(index, parseQuery('is:dead'), meta).length).toBe(2);
    expect(filterBookmarks(index, parseQuery('is:dup'), meta).length).toBe(2);
    expect(filterBookmarks(index, parseQuery('folder:开发'), meta).length).toBe(2);
    expect(filterBookmarks(index, parseQuery('根级书签'), meta).length).toBe(1);
  });

  it('fuzzy matches subsequences', () => {
    expect(fuzzyMatch('GitHub', 'ghb')).toBe(true);
    expect(fuzzyMatch('GitHub', 'zz')).toBe(false);
  });

  it('untagged filter', () => {
    const index = flattenTree(sampleTree());
    expect(filterBookmarks(index, parseQuery('is:untagged'), {}).length).toBe(1);
  });
});

describe('audit', () => {
  it('prepends and caps at 500', () => {
    let list = appendAudit([], { at: 1, action: 'x', count: 1, summary: 'a' });
    expect(list.length).toBe(1);
    for (let i = 0; i < 600; i++) list = appendAudit(list, { at: i + 2, action: 'x', count: 1, summary: String(i) });
    expect(list.length).toBe(500);
    expect(list[0].summary).toBe('599');
  });
});

describe('undo', () => {
  const rec = (i: number): OpRecord => ({ id: `op-${i}`, at: i, action: 'delete', summary: `s${i}`, affected: [] });

  it('records ops newest first with cap', () => {
    let ops: OpRecord[] = [];
    for (let i = 0; i < 201; i++) ops = recordOp(ops, rec(i));
    expect(ops.length).toBe(200);
    expect(ops[0].id).toBe('op-200');
  });

  it('marks undone', () => {
    const ops = [rec(1)];
    expect(canUndo(ops[0])).toBe(true);
    expect(canUndo(markUndone(ops, 'op-1')[0])).toBe(false);
  });
});
