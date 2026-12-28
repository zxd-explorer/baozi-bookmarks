import type { BookmarkIndex, FlatBookmark, FlatFolder, TreeNode } from './types';
import { urlKey } from './url';

/** 超过 1000 条书签时，书签变更走增量更新；失败返回 null 由调用方回落全量重建。 */
export const INCREMENTAL_INDEX_THRESHOLD = 1000;

export type BookmarkChangeEvent =
  | { type: 'created'; node: TreeNode & { index?: number } }
  | { type: 'removed'; id: string }
  | { type: 'changed'; id: string; title?: string; url?: string }
  | { type: 'moved'; id: string; parentId: string; index?: number };

interface ParentInfo {
  folderId: string;
  path: string;
  depth: number;
}

function isRootId(index: BookmarkIndex, parentId: string): boolean {
  return (
    index.folders.some((f) => f.depth === 0 && f.parentId === parentId) ||
    index.bookmarks.some((b) => b.folderDepth === -1 && b.folderId === parentId)
  );
}

function parentInfo(index: BookmarkIndex, parentId: string): ParentInfo | null {
  const f = index.foldersById.get(parentId);
  if (f) return { folderId: f.id, path: f.path, depth: f.depth };
  // 未收录为文件夹的父节点只有根目录有效（flattenTree 根下直属书签 folderDepth=-1）
  return isRootId(index, parentId) ? { folderId: parentId, path: '', depth: -1 } : null;
}

function folderPath(parentPath: string, title: string): string {
  return parentPath ? `${parentPath}/${title}` : title;
}

function childMap(folders: FlatFolder[]): Map<string, FlatFolder[]> {
  const map = new Map<string, FlatFolder[]>();
  for (const f of folders) {
    const list = map.get(f.parentId);
    if (list) list.push(f);
    else map.set(f.parentId, [f]);
  }
  return map;
}

function descendants(folders: FlatFolder[], rootId: string): FlatFolder[] {
  const map = childMap(folders);
  const out: FlatFolder[] = [];
  const stack = [...(map.get(rootId) ?? [])];
  while (stack.length > 0) {
    const f = stack.pop()!;
    out.push(f);
    stack.push(...(map.get(f.id) ?? []));
  }
  return out;
}

function cloneMaps(index: BookmarkIndex) {
  return {
    foldersById: new Map(index.foldersById),
    bookmarksById: new Map(index.bookmarksById),
  };
}

function patchCreated(index: BookmarkIndex, node: TreeNode): BookmarkIndex | null {
  // 应用自身写入后已 reload 过，迟到的 created 事件不能再插一次
  if (index.bookmarksById.has(node.id) || index.foldersById.has(node.id)) return index;
  const parentId = node.parentId;
  if (!parentId) return null;
  const parent = parentInfo(index, parentId);
  if (!parent) return null;
  const maps = cloneMaps(index);
  if (node.url !== undefined) {
    const b: FlatBookmark = {
      id: node.id,
      parentId: parent.folderId,
      title: node.title,
      url: node.url,
      urlKey: urlKey(node.url) ?? '',
      folderId: parent.folderId,
      folderPath: parent.path,
      folderDepth: parent.depth,
      dateAdded: node.dateAdded,
    };
    let pos = -1;
    const bookmarks = index.bookmarks;
    for (let i = bookmarks.length - 1; i >= 0; i--) {
      if (bookmarks[i].folderId === parent.folderId) {
        pos = i + 1;
        break;
      }
    }
    const next = [...bookmarks];
    if (pos === -1) next.push(b);
    else next.splice(pos, 0, b);
    maps.bookmarksById.set(b.id, b);
    return { ...index, bookmarks: next, ...maps };
  }
  const f: FlatFolder = {
    id: node.id,
    parentId: parent.folderId,
    title: node.title,
    path: folderPath(parent.path, node.title),
    depth: parent.depth + 1,
  };
  maps.foldersById.set(f.id, f);
  return { ...index, folders: [...index.folders, f], ...maps };
}

function patchRemoved(index: BookmarkIndex, id: string): BookmarkIndex | null {
  if (index.bookmarksById.has(id)) {
    const maps = cloneMaps(index);
    maps.bookmarksById.delete(id);
    return { ...index, bookmarks: index.bookmarks.filter((b) => b.id !== id), ...maps };
  }
  const folder = index.foldersById.get(id);
  if (!folder) return null;
  const removedFolders = new Set<string>([id, ...descendants(index.folders, id).map((f) => f.id)]);
  const maps = cloneMaps(index);
  for (const fid of removedFolders) maps.foldersById.delete(fid);
  for (const b of index.bookmarks) if (removedFolders.has(b.folderId)) maps.bookmarksById.delete(b.id);
  return {
    ...index,
    folders: index.folders.filter((f) => !removedFolders.has(f.id)),
    bookmarks: index.bookmarks.filter((b) => !removedFolders.has(b.folderId)),
    ...maps,
  };
}

function patchChanged(index: BookmarkIndex, ev: Extract<BookmarkChangeEvent, { type: 'changed' }>): BookmarkIndex | null {
  const existing = index.bookmarksById.get(ev.id);
  if (existing) {
    const maps = cloneMaps(index);
    const next: FlatBookmark = { ...existing };
    if (ev.title !== undefined) next.title = ev.title;
    if (ev.url !== undefined) {
      next.url = ev.url;
      next.urlKey = urlKey(ev.url) ?? '';
    }
    maps.bookmarksById.set(ev.id, next);
    return {
      ...index,
      bookmarks: index.bookmarks.map((b) => (b.id === ev.id ? next : b)),
      ...maps,
    };
  }
  const folder = index.foldersById.get(ev.id);
  if (!folder) return null;
  if (ev.title === undefined) return index;
  const children = childMap(index.folders);
  const maps = cloneMaps(index);
  const pathById = new Map<string, { path: string; depth: number }>();
  const parent = index.foldersById.get(folder.parentId);
  const newFolder: FlatFolder = { ...folder, title: ev.title, path: folderPath(parent?.path ?? '', ev.title) };
  pathById.set(folder.id, { path: newFolder.path, depth: newFolder.depth });
  maps.foldersById.set(folder.id, newFolder);
  const stack = [...(children.get(folder.id) ?? [])];
  while (stack.length > 0) {
    const child = stack.pop()!;
    const pp = pathById.get(child.parentId)!;
    const moved: FlatFolder = { ...child, path: folderPath(pp.path, child.title), depth: pp.depth + 1 };
    pathById.set(child.id, { path: moved.path, depth: moved.depth });
    maps.foldersById.set(child.id, moved);
    stack.push(...(children.get(child.id) ?? []));
  }
  const folders = index.folders.map((f) => maps.foldersById.get(f.id) ?? f);
  const bookmarks = index.bookmarks.map((b) => {
    const info = pathById.get(b.folderId);
    if (!info) return b;
    const nb: FlatBookmark = { ...b, folderPath: info.path, folderDepth: info.depth };
    maps.bookmarksById.set(b.id, nb);
    return nb;
  });
  return { ...index, folders, bookmarks, ...maps };
}

function patchMoved(index: BookmarkIndex, ev: Extract<BookmarkChangeEvent, { type: 'moved' }>): BookmarkIndex | null {
  const parent = parentInfo(index, ev.parentId);
  if (!parent) return null;
  const b = index.bookmarksById.get(ev.id);
  if (b) {
    if (b.folderId === parent.folderId) return index;
    const maps = cloneMaps(index);
    const nb: FlatBookmark = {
      ...b,
      parentId: parent.folderId,
      folderId: parent.folderId,
      folderPath: parent.path,
      folderDepth: parent.depth,
    };
    maps.bookmarksById.set(b.id, nb);
    return { ...index, bookmarks: index.bookmarks.map((x) => (x.id === ev.id ? nb : x)), ...maps };
  }
  const folder = index.foldersById.get(ev.id);
  if (!folder) return null;
  const sub = descendants(index.folders, folder.id);
  if (sub.some((f) => f.id === ev.parentId) || ev.parentId === ev.id) return null;
  if (folder.parentId === parent.folderId) return index;
  const children = childMap(index.folders);
  const maps = cloneMaps(index);
  const pathById = new Map<string, { path: string; depth: number }>();
  const moved: FlatFolder = {
    ...folder,
    parentId: parent.folderId,
    path: folderPath(parent.path, folder.title),
    depth: parent.depth + 1,
  };
  maps.foldersById.set(folder.id, moved);
  pathById.set(folder.id, { path: moved.path, depth: moved.depth });
  const stack = [...(children.get(folder.id) ?? [])];
  while (stack.length > 0) {
    const child = stack.pop()!;
    const pp = pathById.get(child.parentId)!;
    const nf: FlatFolder = { ...child, path: folderPath(pp.path, child.title), depth: pp.depth + 1 };
    maps.foldersById.set(child.id, nf);
    pathById.set(child.id, { path: nf.path, depth: nf.depth });
    stack.push(...(children.get(child.id) ?? []));
  }
  const folders = index.folders.map((f) => maps.foldersById.get(f.id) ?? f);
  const bookmarks = index.bookmarks.map((x) => {
    if (x.folderId !== folder.id && !sub.some((f) => f.id === x.folderId)) return x;
    const info = pathById.get(x.folderId);
    if (!info) return x;
    const nb: FlatBookmark = { ...x, folderPath: info.path, folderDepth: info.depth };
    maps.bookmarksById.set(x.id, nb);
    return nb;
  });
  return { ...index, folders, bookmarks, ...maps };
}

export function applyIndexEvent(index: BookmarkIndex, event: BookmarkChangeEvent): BookmarkIndex | null {
  switch (event.type) {
    case 'created':
      return patchCreated(index, event.node);
    case 'removed':
      return patchRemoved(index, event.id);
    case 'changed':
      return patchChanged(index, event);
    case 'moved':
      return patchMoved(index, event);
  }
}

/* ---------------- tree patches ---------------- */

function updateNode(nodes: TreeNode[], id: string, fn: (n: TreeNode) => TreeNode): TreeNode[] | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.id === id) {
      const next = [...nodes];
      next[i] = fn(n);
      return next;
    }
    if (n.children) {
      const updated = updateNode(n.children, id, fn);
      if (updated) {
        const next = [...nodes];
        next[i] = { ...n, children: updated };
        return next;
      }
    }
  }
  return null;
}

function detachNode(nodes: TreeNode[], id: string): { nodes: TreeNode[]; node: TreeNode } | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.id === id) {
      const next = [...nodes];
      next.splice(i, 1);
      return { nodes: next, node: n };
    }
    if (n.children) {
      const res = detachNode(n.children, id);
      if (res) {
        const next = [...nodes];
        next[i] = { ...n, children: res.nodes };
        return { nodes: next, node: res.node };
      }
    }
  }
  return null;
}

function insertChild(nodes: TreeNode[], parentId: string, child: TreeNode, at?: number): TreeNode[] | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.id === parentId) {
      if (!n.children) return null;
      const kids = [...n.children];
      const pos = at === undefined ? kids.length : Math.max(0, Math.min(kids.length, at));
      kids.splice(pos, 0, child);
      const next = [...nodes];
      next[i] = { ...n, children: kids };
      return next;
    }
    if (n.children) {
      const updated = insertChild(n.children, parentId, child, at);
      if (updated) {
        const next = [...nodes];
        next[i] = { ...n, children: updated };
        return next;
      }
    }
  }
  return null;
}

function containsNode(node: TreeNode, id: string): boolean {
  if (node.id === id) return true;
  return (node.children ?? []).some((c) => containsNode(c, id));
}

function treeHasNode(nodes: TreeNode[], id: string): boolean {
  return nodes.some((n) => containsNode(n, id));
}

export function applyTreeEvent(tree: TreeNode[], event: BookmarkChangeEvent): TreeNode[] | null {
  switch (event.type) {
    case 'created': {
      // 与 applyIndexEvent 同：节点已存在（自身写入已 reload）时幂等返回
      if (treeHasNode(tree, event.node.id)) return tree;
      const inserted = insertChild(tree, event.node.parentId ?? '', event.node, event.node.index);
      return inserted;
    }
    case 'removed':
      return detachNode(tree, event.id)?.nodes ?? null;
    case 'changed':
      return updateNode(tree, event.id, (n) => ({
        ...n,
        ...(event.title !== undefined ? { title: event.title } : {}),
        ...(event.url !== undefined ? { url: event.url } : {}),
      }));
    case 'moved': {
      if (event.id === event.parentId) return null;
      const found = detachNode(tree, event.id);
      if (!found) return null;
      if (containsNode(found.node, event.parentId)) return null;
      return insertChild(found.nodes, event.parentId, found.node, event.index);
    }
  }
}

/**
 * 增量 patch 只改节点内容、不维护数组顺序（created/moved 的 index 只落在树上）；
 * 按同步后的树重排 bookmarks/folders 回到 flattenTree 的 DFS 顺序，节点对不上返回 null 由调用方回落全量。
 */
export function reorderIndex(index: BookmarkIndex, tree: TreeNode[]): BookmarkIndex | null {
  const bookmarks: FlatBookmark[] = [];
  const folders: FlatFolder[] = [];
  const pushBookmark = (node: TreeNode): boolean => {
    const b = index.bookmarksById.get(node.id);
    if (!b) return false;
    bookmarks.push(b);
    return true;
  };
  const walkFolder = (node: TreeNode): boolean => {
    const f = index.foldersById.get(node.id);
    if (!f) return false;
    folders.push(f);
    for (const child of node.children ?? []) {
      if (child.children) {
        if (!walkFolder(child)) return false;
      } else if (child.url) {
        if (!pushBookmark(child)) return false;
      }
    }
    return true;
  };
  const root = tree[0];
  if (!root) return null;
  for (const child of root.children ?? []) {
    if (child.children) {
      if (!walkFolder(child)) return null;
    } else if (child.url) {
      if (!pushBookmark(child)) return null;
    }
  }
  if (bookmarks.length !== index.bookmarks.length || folders.length !== index.folders.length) return null;
  return { ...index, bookmarks, folders };
}
