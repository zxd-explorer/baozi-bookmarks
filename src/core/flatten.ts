import type { BookmarkIndex, FlatBookmark } from './types';

export interface FlattenMove {
  bookmark: FlatBookmark;
  toFolderId: string;
  tag: string;
}

export function planFlatten(index: BookmarkIndex): FlattenMove[] {
  const moves: FlattenMove[] = [];
  for (const b of index.bookmarks) {
    const folder = index.foldersById.get(b.folderId);
    if (!folder || folder.depth < 2) continue;
    const parts = folder.path.split('/');
    const toFolderId = parts[0] === '' ? b.folderId : (index.folders.find((f) => f.path === parts[0])?.id ?? b.folderId);
    if (toFolderId === b.folderId) continue;
    moves.push({ bookmark: b, toFolderId, tag: parts[parts.length - 1] });
  }
  return moves;
}
