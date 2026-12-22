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

export async function createFolder(parentId: string, title: string, index?: number): Promise<string> {
  const node = await chrome.bookmarks.create({ parentId, title, index });
  return node.id;
}

export async function updateBookmark(id: string, changes: { title?: string; url?: string }): Promise<void> {
  await chrome.bookmarks.update(id, changes);
}

export async function moveBookmark(id: string, parentId: string, index?: number): Promise<void> {
  await chrome.bookmarks.move(id, { parentId, index });
}

export async function findChildFolder(parentId: string, title: string): Promise<string | null> {
  const children = await chrome.bookmarks.getChildren(parentId);
  const existing = children.find((c) => !c.url && c.title === title);
  return existing ? existing.id : null;
}

export async function findOrCreateFolder(parentId: string, title: string): Promise<string> {
  const existing = await findChildFolder(parentId, title);
  if (existing) return existing;
  const created = await chrome.bookmarks.create({ parentId, title });
  return created.id;
}

export async function findOrCreateFolderPath(parentId: string, path: string): Promise<string> {
  let parent = parentId;
  for (const raw of path.split('/')) {
    const part = raw.trim();
    if (!part) continue;
    parent = await findOrCreateFolder(parent, part);
  }
  return parent;
}

export async function firstRootFolderId(): Promise<string> {
  const tree = await chrome.bookmarks.getTree();
  const root = tree[0];
  const children = root.children ?? [];
  const bar = children.find((c) => !c.url && (c.title === '书签栏' || c.title === 'Bookmarks bar' || c.title === 'Barra de favoritos' || c.title === 'ブックマーク バー')) ?? children[0];
  return bar?.id ?? '1';
}
