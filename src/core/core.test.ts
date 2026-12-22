import { describe, expect, it } from 'vitest';
import { flattenTree, computeStats } from './tree';
import { computeScore } from './stats';
import { groupDuplicates, pickKeep, countDuplicateExtras } from './dedupe';
import { collectFolderTree, findEmptyFolders, findSingleBookmarkFolders, topmostFolders } from './folder';
import { filterBookmarks, fuzzyMatch, parseQuery, pinyinMatch } from './search';
import { pinyinInitials } from './pinyin';
import { computeOverviewData, deriveOverview } from './overview';
import { computeTaskCounts } from './tasks';
import { appendAudit } from './audit';
import { markUndone, canUndo, recordOp, remapFolderIds, restoreCustomTags, type OpRecord } from './undo';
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

});

describe('overview', () => {
  it('computes ignored-aware counts and self-contained score', () => {
    const index = flattenTree(sampleTree());
    const meta = {
      'github.com': { tags: ['x'], check: { status: 'dead' as const, checkedAt: 1 } },
      'example.org': { ignored: true, check: { status: 'dead' as const, checkedAt: 1 } },
    };
    const data = computeOverviewData(index, meta);
    expect(data.broken).toBe(2);
    expect(data.unclassified).toBe(0);
    expect(data.dup).toBe(1);
    expect(data.score).toBe(91);
    expect(deriveOverview(index, meta).score).toBe(data.score);
  });

  it('keeps unscanned counts consistent for malformed urls', () => {
    const tree: TreeNode[] = [
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            title: '书签栏',
            parentId: '0',
            children: [{ id: 'b1', title: '脚本书签', url: 'javascript:void(0)', parentId: '1' }],
          },
        ],
      },
    ];
    const index = flattenTree(tree);
    expect(computeTaskCounts(index, {}).unscanned).toBe(0);
    expect(computeOverviewData(index, {}).unscanned).toBe(0);
  });
});

describe('stats', () => {
  it('computes score', () => {
    expect(computeScore({ broken: 1, dup: 1, emptyFolders: 1, unclassified: 1 })).toBe(93);
    expect(computeScore({ broken: 0, dup: 0, emptyFolders: 0, unclassified: 0 })).toBe(100);
    expect(computeScore({ broken: 50, dup: 0, emptyFolders: 0, unclassified: 0 })).toBe(0);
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

  it('excludes ignored bookmarks from duplicate groups and counts', () => {
    const index = flattenTree(sampleTree());
    expect(groupDuplicates(index, { 'github.com': { ignored: true } })).toEqual([]);
    expect(countDuplicateExtras(index, { 'github.com': { ignored: true } })).toBe(0);
    expect(groupDuplicates(index, { 'github.com': { ignored: false } })[0].bookmarks.length).toBe(2);
    const duplicatedWithOneIgnored = {
      ...index,
      bookmarks: [
        { ...index.bookmarks[0], id: 'a' },
        { ...index.bookmarks[1], id: 'b' },
        { ...index.bookmarks[0], id: 'c' },
      ],
    };
    // 同 urlKey 的 ignore 是元数据级，整组一起被排除
    expect(countDuplicateExtras(duplicatedWithOneIgnored, { 'github.com': { ignored: true } })).toBe(0);
    expect(countDuplicateExtras(duplicatedWithOneIgnored, {})).toBe(2);
  });

  it('excludes ignored duplicates from overview and task counts', () => {
    const index = flattenTree(sampleTree());
    const ignored = { 'github.com': { ignored: true } };
    expect(computeOverviewData(index, ignored).dup).toBe(0);
    expect(computeTaskCounts(index, ignored).duplicates).toBe(0);
    expect(computeOverviewData(index, {}).dup).toBe(1);
    expect(computeTaskCounts(index, {}).duplicates).toBe(1);
  });
});

describe('folder', () => {
  it('finds empty and single-bookmark folders', () => {
    const index = flattenTree(sampleTree());
    expect(findEmptyFolders(index).map((f) => f.id)).toEqual(['11']);
    expect(findSingleBookmarkFolders(index).map((f) => f.id)).toEqual(['12']);
  });

  it('normalizes nested selections and collects subtree parent-first', () => {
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
              { id: '10', title: '父', parentId: '1', children: [{ id: '11', title: '子', parentId: '10', children: [] }] },
              { id: '12', title: '独立空', parentId: '1', children: [] },
            ],
          },
        ],
      },
    ];
    const index = flattenTree(tree);
    expect(findEmptyFolders(index).map((f) => f.id).sort()).toEqual(['10', '11', '12']);
    expect(topmostFolders(index, ['10', '11', '12']).map((f) => f.id).sort()).toEqual(['10', '12']);
    expect(collectFolderTree(index, ['10']).map((f) => f.id)).toEqual(['10', '11']);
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

  it('matches pinyin initials', () => {
    expect(pinyinInitials('包子书签整理')).toBe('bzsqzl');
    expect(pinyinInitials('React 官方文档')).toBe('reactgfwd');
    expect(pinyinMatch('包子书签整理', 'bzsqzl')).toBe(true);
    expect(pinyinMatch('包子书签整理', 'bsql')).toBe(true);
    expect(pinyinMatch('包子书签整理', 'b')).toBe(false);
    expect(pinyinMatch('包子书签整理', 'xyz')).toBe(false);
    const tree: TreeNode[] = [
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            title: '书签栏',
            children: [{ id: '10', title: '包子书签整理', url: 'https://example.com/bz' }],
          },
        ],
      },
    ];
    expect(filterBookmarks(flattenTree(tree), parseQuery('bzsqzl'), {}).map((b) => b.id)).toEqual(['10']);
  });

  it('untagged filter', () => {
    const index = flattenTree(sampleTree());
    expect(filterBookmarks(index, parseQuery('is:untagged'), {}).length).toBe(1);
  });

  it('ignores ignored bookmarks in is: filters', () => {
    const index = flattenTree(sampleTree());
    const dead = { check: { status: 'dead' as const, checkedAt: 1 } };
    expect(filterBookmarks(index, parseQuery('is:dead'), { 'github.com': dead }).length).toBe(2);
    expect(filterBookmarks(index, parseQuery('is:dead'), { 'github.com': { ...dead, ignored: true } }).length).toBe(0);
    expect(filterBookmarks(index, parseQuery('github.com'), { 'github.com': { ...dead, ignored: true } }).length).toBe(2);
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

  it('restores custom tags only when settings were not changed afterwards', () => {
    const op: OpRecord = {
      id: 'op-tag',
      at: 1,
      action: 'tag',
      summary: 'tag',
      affected: [],
      customTagsBefore: ['a', 'b'],
      customTagsAfter: ['b'],
    };
    expect(restoreCustomTags(['b'], op)).toEqual(['a', 'b']);
    expect(restoreCustomTags(['b', 'c'], op)).toBeUndefined();
    expect(restoreCustomTags(undefined, op)).toBeUndefined();
    expect(restoreCustomTags(['a'], { ...op, customTagsBefore: undefined })).toBeUndefined();
  });

  it('remaps folder ids in older ops after undo delete', () => {
    const move: OpRecord = {
      id: 'op-move',
      at: 1,
      action: 'move',
      summary: 'move',
      affected: [{ bookmarkId: 'b1', before: { parentId: 'old-folder' }, after: { parentId: 'keep' } }],
    };
    const [next] = remapFolderIds([move], { 'old-folder': 'new-folder' });
    expect((next.affected[0].before as { parentId: string }).parentId).toBe('new-folder');
    expect((next.affected[0].after as { parentId: string }).parentId).toBe('keep');
  });
});
