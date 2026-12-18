import type { Snapshot, TreeNode } from '../../core/types';
import { createBookmark, createFolder, firstRootFolderId, hasBookmarksApi, loadTree } from './chrome-bookmarks';
import { mergeMetaOnRestore } from '../../core/snapshots';

async function removeAllChildren(parentId: string): Promise<void> {
  const children = await chrome.bookmarks.getChildren(parentId);
  for (const child of children) {
    await chrome.bookmarks.removeTree(child.id);
  }
}

async function recreateChildren(parentId: string, nodes: TreeNode[]): Promise<void> {
  for (const node of nodes) {
    if (node.url) {
      await createBookmark(parentId, node.title, node.url);
    } else if (node.children) {
      const folderId = await createFolder(parentId, node.title);
      await recreateChildren(folderId, node.children);
    }
  }
}

export async function restoreSnapshot(snap: Snapshot, currentMeta: Snapshot['meta']): Promise<Snapshot['meta']> {
  if (!hasBookmarksApi()) return currentMeta;
  const currentTree = await loadTree();
  const root = currentTree[0];
  const currentRoots = (root.children ?? []).filter((c) => !c.url);
  const snapRoots = (snap.tree[0]?.children ?? []).filter((c) => !c.url);
  for (const snapRoot of snapRoots) {
    const target = currentRoots.find((c) => c.title === snapRoot.title) ?? currentRoots[0];
    if (!target) continue;
    await removeAllChildren(target.id);
    await recreateChildren(target.id, snapRoot.children ?? []);
  }
  return mergeMetaOnRestore(currentMeta, snap.meta);
}

export async function createSnapshotNow(tree: TreeNode[], meta: Snapshot['meta'], bookmarkCount: number): Promise<Snapshot> {
  return {
    id: `snap-${Date.now()}`,
    createdAt: Date.now(),
    bookmarkCount,
    tree,
    meta,
  };
}

export async function rootBarId(): Promise<string> {
  return firstRootFolderId();
}
