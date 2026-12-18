import type { Snapshot, TreeNode } from '../../core/types';
import { createBookmark, createFolder, hasBookmarksApi, loadTree, removeBookmark, removeFolderTree } from './chrome-bookmarks';
import { mergeMetaOnRestore } from '../../core/snapshots';

async function removeAllChildren(parentId: string): Promise<void> {
  for (const child of await chrome.bookmarks.getChildren(parentId)) {
    if (child.url) await removeBookmark(child.id);
    else await removeFolderTree(child.id);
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
  const currentRoots = (currentTree[0]?.children ?? []).filter((c) => !c.url);
  for (const snapRoot of (snap.tree[0]?.children ?? []).filter((c) => !c.url)) {
    const target = currentRoots.find((c) => c.title === snapRoot.title);
    if (!target) continue;
    await removeAllChildren(target.id);
    await recreateChildren(target.id, snapRoot.children ?? []);
  }
  return mergeMetaOnRestore(currentMeta, snap.meta);
}
