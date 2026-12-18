import type { BookmarkIndex } from './types';

export const BAR_LIMIT = 50;

export function barTopLevelCount(index: BookmarkIndex): number {
  const bar = index.folders.find((f) => f.depth === 0 && f.title === '书签栏') ?? index.folders.find((f) => f.depth === 0);
  if (!bar) return 0;
  const directBookmarks = index.bookmarks.filter((b) => b.folderId === bar.id).length;
  const childFolders = index.folders.filter((f) => f.parentId === bar.id).length;
  return directBookmarks + childFolders;
}

export function isBarPolluted(index: BookmarkIndex): boolean {
  return barTopLevelCount(index) > BAR_LIMIT;
}

export function barRootFolder(index: BookmarkIndex) {
  return index.folders.find((f) => f.depth === 0 && f.title === '书签栏') ?? index.folders.find((f) => f.depth === 0);
}
