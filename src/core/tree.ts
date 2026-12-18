import type { BookmarkIndex, FlatBookmark, FlatFolder, MetaMap, TreeNode } from './types';
import { urlKey } from './url';

export function flattenTree(tree: TreeNode[]): BookmarkIndex {
  const bookmarks: FlatBookmark[] = [];
  const folders: FlatFolder[] = [];
  const foldersById = new Map<string, FlatFolder>();
  const bookmarksById = new Map<string, FlatBookmark>();

  const addBookmark = (node: TreeNode, folderId: string, folderPath: string, folderDepth: number): void => {
    if (!node.url) return;
    const b: FlatBookmark = {
      id: node.id,
      parentId: folderId,
      title: node.title,
      url: node.url,
      urlKey: urlKey(node.url) ?? '',
      folderId,
      folderPath,
      folderDepth,
      dateAdded: node.dateAdded,
    };
    bookmarks.push(b);
    bookmarksById.set(b.id, b);
  };

  const walkFolder = (node: TreeNode, parentPath: string | null, depth: number): void => {
    const path = parentPath === null ? node.title : `${parentPath}/${node.title}`;
    const folder: FlatFolder = {
      id: node.id,
      parentId: node.parentId ?? '',
      title: node.title,
      path,
      depth,
    };
    folders.push(folder);
    foldersById.set(folder.id, folder);
    for (const child of node.children ?? []) {
      if (child.children) walkFolder(child, path, depth + 1);
      else addBookmark(child, folder.id, path, depth);
    }
  };

  const root = tree[0];
  for (const child of root?.children ?? []) {
    if (child.children) walkFolder(child, null, 0);
    else addBookmark(child, root.id, '', -1);
  }

  return { bookmarks, folders, foldersById, bookmarksById };
}

export function isRootLevelFolder(f: FlatFolder): boolean {
  return f.depth === 0;
}

export interface Stats {
  bookmarkCount: number;
  folderCount: number;
  unclassified: number;
}

export function isUnclassified(b: FlatBookmark, _index: BookmarkIndex, meta: MetaMap): boolean {
  const rootLevel = b.folderDepth <= 0;
  const tags = meta[b.urlKey]?.tags ?? [];
  return rootLevel && tags.length === 0;
}

export function computeStats(index: BookmarkIndex, meta: MetaMap): Stats {
  let unclassified = 0;
  for (const b of index.bookmarks) {
    if (isUnclassified(b, index, meta)) unclassified++;
  }
  return {
    bookmarkCount: index.bookmarks.length,
    folderCount: index.folders.length,
    unclassified,
  };
}
