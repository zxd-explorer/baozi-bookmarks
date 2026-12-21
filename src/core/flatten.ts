import type { BookmarkIndex, FlatBookmark } from './types';

export interface FlattenMove {
  bookmark: FlatBookmark;
  toFolderId: string;
  tag: string;
}

export function planFlatten(index: BookmarkIndex): FlattenMove[] {
  const rootByPath = new Map<string, string>();
  for (const f of index.folders) {
    if (f.depth === 0) rootByPath.set(f.path, f.id);
  }
  const moves: FlattenMove[] = [];
  for (const b of index.bookmarks) {
    const folder = index.foldersById.get(b.folderId);
    if (!folder || folder.depth < 2) continue;
    const path = folder.path;
    const slash = path.indexOf('/');
    const rootPath = slash === -1 ? path : path.slice(0, slash);
    const toFolderId = rootPath === '' ? b.folderId : (rootByPath.get(rootPath) ?? b.folderId);
    if (toFolderId === b.folderId) continue;
    moves.push({ bookmark: b, toFolderId, tag: path.slice(path.lastIndexOf('/') + 1) });
  }
  return moves;
}
