import { afterEach, describe, expect, it, vi } from 'vitest';
import { restoreSnapshot } from './snapshot-ops';
import type { Snapshot, TreeNode } from '../../core/types';

type MockNode = {
  id: string;
  parentId?: string;
  title: string;
  url?: string;
  dateAdded?: number;
  children?: MockNode[];
};

function mockTree(live: MockNode[]): MockNode {
  const root: MockNode = { id: '0', title: '', children: live };
  const walk = (node: MockNode, parentId?: string): void => {
    if (parentId !== undefined) node.parentId = parentId;
    for (const child of node.children ?? []) walk(child, node.id);
  };
  walk(root);
  return root;
}

function findNode(root: MockNode, id: string): MockNode | null {
  if (root.id === id) return root;
  for (const child of root.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

function parentOf(root: MockNode, id: string): MockNode | null {
  for (const child of root.children ?? []) {
    if (child.id === id) return root;
    const hit = parentOf(child, id);
    if (hit) return hit;
  }
  return null;
}

function setupChrome(root: MockNode) {
  let seq = 1000;
  const bookmarks = {
    getTree: async () => [root],
    get: async (id: string) => {
      const node = findNode(root, id);
      if (!node) throw new Error('not found');
      const { children: _children, ...rest } = node;
      return [rest];
    },
    getChildren: async (parentId: string) => {
      const parent = findNode(root, parentId);
      return [...(parent?.children ?? [])];
    },
    create: async (arg: { parentId: string; title?: string; url?: string; index?: number }) => {
      const parent = findNode(root, arg.parentId);
      if (!parent) throw new Error('parent missing');
      const node: MockNode = {
        id: `n${seq++}`,
        parentId: arg.parentId,
        title: arg.title ?? '',
        ...(arg.url !== undefined ? { url: arg.url } : { children: [] }),
        dateAdded: 9999,
      };
      if (!parent.children) parent.children = [];
      const index = arg.index === undefined ? parent.children.length : Math.max(0, Math.min(parent.children.length, arg.index));
      parent.children.splice(index, 0, node);
      return node;
    },
    update: async (id: string, changes: { title?: string; url?: string }) => {
      const node = findNode(root, id);
      if (!node) throw new Error('not found');
      if (changes.title !== undefined) node.title = changes.title;
      if (changes.url !== undefined) node.url = changes.url;
      return node;
    },
    move: async (id: string, dest: { parentId: string; index?: number }) => {
      const node = findNode(root, id);
      const oldParent = parentOf(root, id);
      const newParent = findNode(root, dest.parentId);
      if (!node || !oldParent || !newParent) throw new Error('move missing');
      oldParent.children = (oldParent.children ?? []).filter((c) => c.id !== id);
      if (!newParent.children) newParent.children = [];
      const index = dest.index === undefined ? newParent.children.length : Math.max(0, Math.min(newParent.children.length, dest.index));
      newParent.children.splice(index, 0, node);
      node.parentId = dest.parentId;
      return node;
    },
    remove: async (id: string) => {
      const parent = parentOf(root, id);
      if (parent) parent.children = (parent.children ?? []).filter((c) => c.id !== id);
    },
    removeTree: async (id: string) => {
      const parent = parentOf(root, id);
      if (parent) parent.children = (parent.children ?? []).filter((c) => c.id !== id);
    },
  };
  vi.stubGlobal('chrome', { bookmarks });
  return bookmarks;
}

function snapNode(barChildren: MockNode[]): Snapshot {
  const snapTree = JSON.parse(
    JSON.stringify([{ id: '0', title: '', children: [{ id: '1', parentId: '0', title: '书签栏', children: barChildren }, { id: '2', parentId: '0', title: '其他书签', children: [] }] }]),
  ) as TreeNode[];
  return { id: 's1', createdAt: 1, bookmarkCount: 2, tree: snapTree, meta: { 'a.com': { tags: ['snap'] } } };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('restoreSnapshot', () => {
  it('reconciles live nodes, preserves ids/dates of surviving bookmarks and removes extras', async () => {
    const snapshot = snapNode([
      {
        id: 'f',
        parentId: '1',
        title: 'Folder',
        dateAdded: 50,
        children: [
          { id: 'a', parentId: 'f', title: 'A', url: 'https://a.com', dateAdded: 100 },
          { id: 'b', parentId: 'f', title: 'B', url: 'https://b.com', dateAdded: 200 },
        ],
      },
    ]);
    // live: folder/date preserved; A renamed+url changed+reordered; B deleted; C added
    const liveRoot = mockTree([
      {
        id: '1',
        title: '书签栏',
        children: [
          {
            id: 'f',
            title: 'Folder',
            dateAdded: 50,
            children: [
              { id: 'c', title: 'C', url: 'https://c.com', dateAdded: 300 },
              { id: 'a', title: 'A changed', url: 'https://a.com?changed', dateAdded: 100 },
            ],
          },
        ],
      },
      { id: '2', title: '其他书签', children: [] },
    ]);
    setupChrome(liveRoot);
    const meta = await restoreSnapshot(snapshot, { current: { tags: ['c'] }, 'a.com': { note: 'n' } });
    expect(meta['a.com']).toMatchObject({ tags: ['snap'], note: 'n' });
    const root = liveRoot;
    const bar = findNode(root, '1')!;
    const folder = bar.children![0];
    expect(folder.id).toBe('f');
    expect(folder.dateAdded).toBe(50);
    expect(folder.children!.map((c) => c.id)[0]).toBe('a');
    const a = folder.children![0];
    expect(a.title).toBe('A');
    expect(a.url).toBe('https://a.com');
    expect(a.dateAdded).toBe(100);
    const b = folder.children![1];
    expect(b.title).toBe('B');
    expect(b.url).toBe('https://b.com');
    expect(b.dateAdded).toBe(9999);
    expect(folder.children!.some((c) => c.id === 'c')).toBe(false);
  });

  it('moves a surviving bookmark back between roots without recreating it', async () => {
    const snapshot = snapNode([
      { id: 'a', parentId: '1', title: 'A', url: 'https://a.com', dateAdded: 100 },
    ]);
    const liveRoot = mockTree([
      { id: '1', title: '书签栏', children: [] },
      { id: '2', title: '其他书签', children: [{ id: 'a', title: 'A moved', url: 'https://a.com', dateAdded: 100 }] },
    ]);
    setupChrome(liveRoot);
    await restoreSnapshot(snapshot, {});
    const bar = findNode(liveRoot, '1')!;
    expect(bar.children!.map((c) => c.id)).toEqual(['a']);
    expect(bar.children![0].dateAdded).toBe(100);
    expect(findNode(liveRoot, '2')!.children).toEqual([]);
  });
});
