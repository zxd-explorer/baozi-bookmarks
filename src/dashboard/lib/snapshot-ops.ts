import type { Snapshot, TreeNode } from '../../core/types';
import {
  createBookmark,
  createFolder,
  hasBookmarksApi,
  loadTree,
  moveBookmark,
  removeBookmark,
  removeFolderTree,
  updateBookmark,
} from './chrome-bookmarks';
import { mergeMetaOnRestore } from '../../core/snapshots';

function collectIds(nodes: TreeNode[], out: Set<string>): void {
  for (const node of nodes) {
    out.add(node.id);
    if (node.children) collectIds(node.children, out);
  }
}

async function pruneExtraNodes(nodes: TreeNode[], allowedIds: Set<string>): Promise<void> {
  for (const node of nodes) {
    if (!allowedIds.has(node.id)) {
      if (node.url) await removeBookmark(node.id).catch(() => {});
      else await removeFolderTree(node.id).catch(() => {});
      continue;
    }
    if (node.children) await pruneExtraNodes(node.children, allowedIds);
  }
}

async function liveNode(id: string): Promise<TreeNode | null> {
  try {
    const [node] = await chrome.bookmarks.get(id);
    return (node as unknown as TreeNode) ?? null;
  } catch {
    return null;
  }
}

async function reconcileChildren(parentId: string, expected: TreeNode[]): Promise<void> {
  for (let i = 0; i < expected.length; i++) {
    const target = expected[i];
    let existing = await liveNode(target.id);
    const targetIsFolder = target.url === undefined;
    const existingIsFolder = existing !== null && existing.url === undefined;
    if (existing && targetIsFolder !== existingIsFolder) {
      if (existingIsFolder) await removeFolderTree(existing.id).catch(() => {});
      else await removeBookmark(existing.id).catch(() => {});
      existing = null;
    }

    if (existing) {
      if (existing.parentId !== parentId) {
        await moveBookmark(target.id, parentId, i);
      } else {
        const siblings = await chrome.bookmarks.getChildren(parentId);
        if (siblings[i]?.id !== target.id) await moveBookmark(target.id, parentId, i);
      }
      const changes: { title?: string; url?: string } = {};
      if (existing.title !== target.title) changes.title = target.title;
      if (!targetIsFolder && existing.url !== target.url) changes.url = target.url;
      if (Object.keys(changes).length > 0) await updateBookmark(target.id, changes);
      if (!targetIsFolder && target.children) {
        // 书签节点不会有 children（保持与 flattenTree 一致）
      }
    } else {
      if (targetIsFolder) {
        const newId = await createFolder(parentId, target.title, i);
        await reconcileChildren(newId, target.children ?? []);
        continue;
      }
      await createBookmark(parentId, target.title, target.url ?? '', i);
      continue;
    }
    if (targetIsFolder) await reconcileChildren(target.id, target.children ?? []);
  }
}

export async function restoreSnapshot(snap: Snapshot, currentMeta: Snapshot['meta']): Promise<Snapshot['meta']> {
  if (!hasBookmarksApi()) return currentMeta;
  const currentTree = await loadTree();
  const currentRoots = (currentTree[0]?.children ?? []).filter((c) => !c.url);
  const snapshotIds = new Set<string>();
  for (const node of snap.tree[0]?.children ?? []) {
    if (node.children) collectIds(node.children, snapshotIds);
  }

  const snapshotRoots = (snap.tree[0]?.children ?? []).filter((c) => !c.url);
  const matchedRoots: { live: TreeNode; snap: TreeNode }[] = [];
  const usedLive = new Set<string>();
  for (const snapRoot of snapshotRoots) {
    // 优先按根节点 id 匹配（同一浏览器跨语言仍稳定），标题只作兜底
    let target = currentRoots.find((c) => c.id === snapRoot.id && !usedLive.has(c.id));
    if (!target) {
      target = currentRoots.find((c) => c.title === snapRoot.title && !usedLive.has(c.id));
    }
    if (target) {
      usedLive.add(target.id);
      matchedRoots.push({ live: target, snap: snapRoot });
    }
  }
  if (snapshotRoots.length > 0 && matchedRoots.length === 0) {
    throw new Error('snapshot-root-mismatch');
  }
  for (const { live } of matchedRoots) {
    await pruneExtraNodes(live.children ?? [], snapshotIds);
  }
  for (const { live, snap: snapRoot } of matchedRoots) {
    await reconcileChildren(live.id, snapRoot.children ?? []);
  }
  return mergeMetaOnRestore(currentMeta, snap.meta);
}
