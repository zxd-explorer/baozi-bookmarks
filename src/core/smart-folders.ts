import type { BookmarkIndex, FlatBookmark, MetaMap } from './types';
import { parseQuery, filterBookmarks } from './search';
import type { SmartFolder } from './types';

export function evaluateSmartFolder(folder: SmartFolder, index: BookmarkIndex, meta: MetaMap): FlatBookmark[] {
  return filterBookmarks(index, parseQuery(folder.query), meta);
}

export function createSmartFolder(name: string, query: string, pinned = false): SmartFolder {
  return { id: `sf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name, query, pinned };
}
