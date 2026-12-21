import { describe, expect, it } from 'vitest';
import { applyIndexEvent, applyTreeEvent, type BookmarkChangeEvent } from './incremental';
import { flattenTree } from './tree';
import type { BookmarkIndex, TreeNode } from './types';

function baseTree(): TreeNode[] {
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
            { id: '10', title: '开发', parentId: '1', children: [
              { id: '100', title: 'GitHub', url: 'https://github.com/', parentId: '10', dateAdded: 100 },
            ] },
            { id: '11', title: '阅读', parentId: '1', children: [] },
            { id: '12', title: '松散', url: 'https://loose.example.com/', parentId: '1' },
          ],
        },
        { id: '2', title: '其他书签', parentId: '0', children: [] },
      ],
    },
  ];
}

function normIndex(index: BookmarkIndex) {
  return {
    bookmarks: [...index.bookmarks].sort((a, b) => a.id.localeCompare(b.id)),
    folders: [...index.folders].sort((a, b) => a.id.localeCompare(b.id)),
    markSize: index.bookmarksById.size,
    folderSize: index.foldersById.size,
  };
}

function check(tree: TreeNode[], events: BookmarkChangeEvent[]) {
  let t = tree;
  let idx = flattenTree(tree);
  for (const ev of events) {
    const nt = applyTreeEvent(t, ev);
    const ni = applyIndexEvent(idx, ev);
    expect(nt).not.toBeNull();
    expect(ni).not.toBeNull();
    t = nt!;
    idx = ni!;
    const full = flattenTree(t);
    expect(normIndex(idx)).toEqual(normIndex(full));
  }
  return { tree: t, index: idx };
}

describe('incremental', () => {
  it('creates bookmarks and folders', () => {
    const { index } = check(baseTree(), [
      { type: 'created', node: { id: '13', parentId: '1', title: '新文件夹', children: [] } },
      { type: 'created', node: { id: '101', parentId: '13', title: 'Docs', url: 'https://example.com/docs?utm_source=x' } },
      { type: 'created', node: { id: '102', parentId: '1', title: '栏内书签', url: 'https://bar.example.com' } },
    ]);
    expect(index.bookmarksById.get('101')?.folderPath).toBe('书签栏/新文件夹');
    expect(index.bookmarksById.get('101')?.folderDepth).toBe(1);
    expect(index.bookmarksById.get('101')?.urlKey).toBe('example.com/docs');
    expect(index.bookmarksById.get('102')?.folderDepth).toBe(0);
  });

  it('changes bookmark and folder titles', () => {
    const { index } = check(baseTree(), [
      { type: 'changed', id: '100', title: 'GitHub 新标题' },
      { type: 'changed', id: '100', url: 'https://github.com/new?utm_source=a' },
      { type: 'changed', id: '10', title: '研发' },
    ]);
    expect(index.bookmarksById.get('100')?.title).toBe('GitHub 新标题');
    expect(index.bookmarksById.get('100')?.urlKey).toBe('github.com/new');
    expect(index.bookmarksById.get('100')?.folderPath).toBe('书签栏/研发');
  });

  it('moves bookmarks and folder subtrees', () => {
    const { index } = check(baseTree(), [
      { type: 'moved', id: '100', parentId: '11' },
      { type: 'moved', id: '11', parentId: '2' },
      { type: 'moved', id: '12', parentId: '10' },
    ]);
    expect(index.bookmarksById.get('100')?.folderPath).toBe('其他书签/阅读');
    expect(index.bookmarksById.get('100')?.folderDepth).toBe(1);
    expect(index.bookmarksById.get('12')?.folderPath).toBe('书签栏/开发');
    expect(index.bookmarksById.get('12')?.folderDepth).toBe(1);
    expect(index.foldersById.get('11')?.depth).toBe(1);
  });

  it('removes subtrees and rejects invalid moves', () => {
    const { index } = check(baseTree(), [
      { type: 'removed', id: '10' },
      { type: 'removed', id: '12' },
    ]);
    expect(index.bookmarksById.has('100')).toBe(false);
    expect(index.foldersById.has('10')).toBe(false);
    expect(index.bookmarksById.has('12')).toBe(false);

    const idx = flattenTree(baseTree());
    expect(applyIndexEvent(idx, { type: 'moved', id: '10', parentId: '10' })).toBeNull();
    expect(applyIndexEvent(idx, { type: 'moved', id: '10', parentId: 'missing' })).toBeNull();
    expect(applyIndexEvent(idx, { type: 'removed', id: 'nope' })).toBeNull();
    expect(applyIndexEvent(idx, { type: 'moved', id: 'nope', parentId: '1' })).toBeNull();
    expect(applyTreeEvent(baseTree(), { type: 'moved', id: '10', parentId: '10' })).toBeNull();
    expect(applyTreeEvent(baseTree(), { type: 'moved', id: '10', parentId: 'missing' })).toBeNull();
  });
});
