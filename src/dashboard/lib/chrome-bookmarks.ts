import type { TreeNode } from '../../core/types';

export function hasBookmarksApi(): boolean {
  return typeof chrome !== 'undefined' && !!chrome.bookmarks;
}

export async function loadTree(): Promise<TreeNode[]> {
  if (!hasBookmarksApi()) return [];
  const tree = await chrome.bookmarks.getTree();
  return tree as unknown as TreeNode[];
}

export async function removeBookmark(id: string): Promise<void> {
  await chrome.bookmarks.remove(id);
}

export async function removeFolderTree(id: string): Promise<void> {
  await chrome.bookmarks.removeTree(id);
}

export async function createBookmark(parentId: string, title: string, url: string, index?: number): Promise<string> {
  const node = await chrome.bookmarks.create({ parentId, title, url, index });
  return node.id;
}

export async function createFolder(parentId: string, title: string): Promise<string> {
  const node = await chrome.bookmarks.create({ parentId, title });
  return node.id;
}

export async function updateBookmark(id: string, changes: { title?: string; url?: string }): Promise<void> {
  await chrome.bookmarks.update(id, changes);
}

export async function moveBookmark(id: string, parentId: string, index?: number): Promise<void> {
  await chrome.bookmarks.move(id, { parentId, index });
}

export async function findOrCreateFolder(parentId: string, title: string): Promise<string> {
  const children = await chrome.bookmarks.getChildren(parentId);
  const existing = children.find((c) => !c.url && c.title === title);
  if (existing) return existing.id;
  const created = await chrome.bookmarks.create({ parentId, title });
  return created.id;
}

export async function findFolderByTitlePath(path: string): Promise<string | null> {
  if (!hasBookmarksApi()) return null;
  const all = await chrome.bookmarks.search({});
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  const roots = all.filter((n) => !n.url && n.parentId === '0');
  const root = roots.find((r) => r.title === parts[0]);
  if (!root) return null;
  let parentId = root.id;
  for (const part of parts.slice(1)) {
    const children = await chrome.bookmarks.getChildren(parentId);
    const next = children.find((c) => !c.url && c.title === part);
    if (!next) return null;
    parentId = next.id;
  }
  return parentId;
}

export async function firstRootFolderId(): Promise<string> {
  const tree = await chrome.bookmarks.getTree();
  const root = tree[0];
  const children = root.children ?? [];
  const bar = children.find((c) => !c.url && (c.title === '书签栏' || c.title === 'Bookmarks bar')) ?? children[0];
  return bar?.id ?? '1';
}
