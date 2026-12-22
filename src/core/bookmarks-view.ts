import type { BookmarkIndex, FlatBookmark, MetaMap } from './types';
import { isUnclassified } from './tree';

export function displayTitle(b: FlatBookmark, mode: 'title' | 'title_domain' | 'title_url'): string {
  if (mode === 'title') return b.title || b.url;
  if (mode === 'title_domain') {
    try {
      return `${b.title || b.url} · ${new URL(b.url).hostname.replace(/^www\./, '')}`;
    } catch {
      return b.title || b.url;
    }
  }
  try {
    const u = new URL(b.url);
    u.username = '';
    u.password = '';
    u.search = '';
    u.hash = '';
    return `${b.title || b.url} · ${u.toString()}`;
  } catch {
    return b.title || b.url;
  }
}

export interface FolderGroup {
  folderId: string;
  path: string;
  depth: number;
  bookmarks: FlatBookmark[];
}

export function groupByFolder(index: BookmarkIndex): FolderGroup[] {
  const byFolder = new Map<string, FlatBookmark[]>();
  for (const b of index.bookmarks) {
    const list = byFolder.get(b.folderId) ?? [];
    list.push(b);
    byFolder.set(b.folderId, list);
  }
  return index.folders
    .filter((f) => byFolder.has(f.id))
    .map((f) => ({
      folderId: f.id,
      path: f.path,
      depth: f.depth,
      bookmarks: byFolder.get(f.id) ?? [],
    }));
}

export type BookmarkStatusFilter = 'all' | 'ok' | 'dead' | 'review' | 'unscanned' | 'dup' | 'untagged';

/** 书签列表状态筛选：用稳定代码判断，不依赖当前界面语言文案。 */
export function matchesStatusFilter(
  filter: BookmarkStatusFilter,
  b: FlatBookmark,
  meta: MetaMap,
  dupKeys: Set<string>,
): boolean {
  if (filter === 'all') return true;
  const entry = meta[b.urlKey];
  const st = entry?.check?.status;
  switch (filter) {
    case 'ok':
      return st === 'ok';
    case 'dead':
      return st === 'dead';
    case 'review':
      return st === 'needs-review' || st === 'redirected';
    case 'unscanned':
      return !st;
    case 'dup':
      return dupKeys.has(b.urlKey);
    case 'untagged':
      return isUnclassified(b, meta);
  }
}

export function bookmarksInFolder(index: BookmarkIndex, folderId: string | null): FlatBookmark[] {
  if (!folderId) return index.bookmarks;
  const folder = index.foldersById.get(folderId);
  if (!folder) return [];
  const prefix = `${folder.path}/`;
  return index.bookmarks.filter((b) => b.folderPath === folder.path || b.folderPath.startsWith(prefix));
}
