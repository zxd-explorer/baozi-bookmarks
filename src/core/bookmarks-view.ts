import type { BookmarkIndex, FlatBookmark } from './types';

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

export function bookmarksInFolder(index: BookmarkIndex, folderId: string | null): FlatBookmark[] {
  if (!folderId) return index.bookmarks;
  const folder = index.foldersById.get(folderId);
  if (!folder) return [];
  return index.bookmarks.filter((b) => {
    const f = index.foldersById.get(b.folderId);
    return f !== undefined && (f.id === folderId || f.path.startsWith(`${folder.path}/`));
  });
}
