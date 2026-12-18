import type { BookmarkIndex, FlatFolder } from './types';

function childFolders(index: BookmarkIndex): Map<string, FlatFolder[]> {
  const map = new Map<string, FlatFolder[]>();
  for (const f of index.folders) {
    const list = map.get(f.parentId) ?? [];
    list.push(f);
    map.set(f.parentId, list);
  }
  return map;
}

function countBookmarksInSubtree(index: BookmarkIndex): Map<string, number> {
  const direct = new Map<string, number>();
  for (const b of index.bookmarks) {
    direct.set(b.folderId, (direct.get(b.folderId) ?? 0) + 1);
  }
  const children = childFolders(index);
  const memo = new Map<string, number>();
  const count = (id: string): number => {
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    let total = direct.get(id) ?? 0;
    for (const child of children.get(id) ?? []) total += count(child.id);
    memo.set(id, total);
    return total;
  };
  for (const f of index.folders) count(f.id);
  return memo;
}

export function findEmptyFolders(index: BookmarkIndex): FlatFolder[] {
  const counts = countBookmarksInSubtree(index);
  return index.folders.filter((f) => f.depth >= 1 && (counts.get(f.id) ?? 0) === 0);
}

export function topmostFolders(index: BookmarkIndex, ids: Iterable<string>): FlatFolder[] {
  const selected = new Set(ids);
  const out: FlatFolder[] = [];
  for (const id of selected) {
    const folder = index.foldersById.get(id);
    if (!folder) continue;
    let parentId: string | undefined = folder.parentId;
    let covered = false;
    const seen = new Set<string>();
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      if (selected.has(parentId)) {
        covered = true;
        break;
      }
      parentId = index.foldersById.get(parentId)?.parentId;
    }
    if (!covered) out.push(folder);
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export function collectFolderTree(index: BookmarkIndex, rootIds: string[]): FlatFolder[] {
  const children = childFolders(index);
  const out: FlatFolder[] = [];
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visited.has(id)) return;
    const folder = index.foldersById.get(id);
    if (!folder) return;
    visited.add(id);
    out.push(folder);
    for (const child of children.get(id) ?? []) visit(child.id);
  };
  for (const id of rootIds) visit(id);
  return out;
}

export function findSingleBookmarkFolders(index: BookmarkIndex): FlatFolder[] {
  const direct = new Map<string, number>();
  for (const b of index.bookmarks) {
    direct.set(b.folderId, (direct.get(b.folderId) ?? 0) + 1);
  }
  const children = childFolders(index);
  return index.folders.filter(
    (f) => f.depth >= 1 && (direct.get(f.id) ?? 0) === 1 && (children.get(f.id) ?? []).length === 0,
  );
}
