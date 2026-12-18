import type { AffectedItem, OpRecord } from '../../core/undo';
import { newOpId } from '../../core/undo';
import type { FlatBookmark, MetaMap } from '../../core/types';
import { createBookmark, createFolder, moveBookmark, removeBookmark, updateBookmark } from './chrome-bookmarks';

export async function deleteBookmarksWithRecord(bookmarks: FlatBookmark[]): Promise<OpRecord> {
  const affected: AffectedItem[] = [];
  for (const b of bookmarks) {
    affected.push({
      bookmarkId: b.id,
      parentId: b.parentId,
      before: { parentId: b.parentId, title: b.title, url: b.url, dateAdded: b.dateAdded },
      after: null,
    });
    await removeBookmark(b.id);
  }
  return {
    id: newOpId(),
    at: Date.now(),
    action: 'delete',
    summary: `删除 ${bookmarks.length} 个书签`,
    affected,
  };
}

export async function moveBookmarksWithRecord(
  bookmarks: FlatBookmark[],
  toFolderId: string,
): Promise<OpRecord> {
  const affected: AffectedItem[] = [];
  for (const b of bookmarks) {
    affected.push({
      bookmarkId: b.id,
      parentId: b.parentId,
      before: { parentId: b.parentId },
      after: { parentId: toFolderId },
    });
    await moveBookmark(b.id, toFolderId);
  }
  return {
    id: newOpId(),
    at: Date.now(),
    action: 'move',
    summary: `移动 ${bookmarks.length} 个书签到其他目录`,
    affected,
  };
}

export async function updateBookmarkWithRecord(
  b: FlatBookmark,
  changes: { title?: string; url?: string },
): Promise<OpRecord> {
  const before: Record<string, string> = {};
  if (changes.title !== undefined) before.title = b.title;
  if (changes.url !== undefined) before.url = b.url;
  await updateBookmark(b.id, changes);
  return {
    id: newOpId(),
    at: Date.now(),
    action: 'update',
    summary: `修改「${b.title}」`,
    affected: [{ bookmarkId: b.id, before, after: changes }],
  };
}

export async function tagBookmarksWithRecord(
  bookmarks: FlatBookmark[],
  meta: MetaMap,
  tag: string,
): Promise<{ record: OpRecord; meta: MetaMap }> {
  const next: MetaMap = { ...meta };
  const affected: AffectedItem[] = [];
  for (const b of bookmarks) {
    if (!b.urlKey) continue;
    const prev = next[b.urlKey] ?? {};
    const prevTags = prev.tags ?? [];
    if (prevTags.includes(tag)) continue;
    const tags = [...prevTags, tag];
    next[b.urlKey] = { ...prev, tags };
    affected.push({ bookmarkId: b.id, before: { urlKey: b.urlKey, tags: prevTags }, after: { urlKey: b.urlKey, tags } });
  }
  return {
    record: {
      id: newOpId(),
      at: Date.now(),
      action: 'tag',
      summary: `给 ${affected.length} 个书签打标签「${tag}」`,
      affected,
    },
    meta: next,
  };
}

async function currentBookmark(id: string): Promise<chrome.bookmarks.BookmarkTreeNode | null> {
  try {
    return (await chrome.bookmarks.get(id))[0] ?? null;
  } catch {
    return null;
  }
}

export async function undoRecord(rec: OpRecord, meta: MetaMap): Promise<MetaMap> {
  let nextMeta = meta;
  if (rec.action === 'delete') {
    for (const item of rec.affected) {
      const before = item.before as {
        parentId?: string;
        title?: string;
        url?: string;
        isFolder?: boolean;
      };
      if (!before || !before.parentId) continue;
      if (before.isFolder) {
        await createFolder(before.parentId, before.title ?? '未命名').catch(() => {});
      } else if (before.url) {
        await createBookmark(before.parentId, before.title ?? '', before.url).catch(() => {});
      }
    }
  } else if (rec.action === 'move') {
    for (const item of rec.affected) {
      if (!item.bookmarkId) continue;
      const before = item.before as { parentId: string };
      const after = item.after as { parentId: string } | null;
      const node = await currentBookmark(item.bookmarkId);
      if (!node || !after || node.parentId !== after.parentId) continue;
      await moveBookmark(item.bookmarkId, before.parentId).catch(() => {});
    }
  } else if (rec.action === 'update' || rec.action === 'rename') {
    for (const item of rec.affected) {
      if (!item.bookmarkId) continue;
      const before = item.before as { title?: string; url?: string };
      const after = item.after as { title?: string; url?: string } | null;
      const node = await currentBookmark(item.bookmarkId);
      if (!node || !after) continue;
      const unchanged = (after.title === undefined || node.title === after.title) && (after.url === undefined || node.url === after.url);
      if (!unchanged) continue;
      await updateBookmark(item.bookmarkId, before).catch(() => {});
    }
  } else if (rec.action === 'tag') {
    nextMeta = { ...nextMeta };
    for (const item of rec.affected) {
      const before = item.before as { urlKey: string; tags: string[] };
      const after = item.after as { urlKey: string; tags: string[] } | null;
      const entry = nextMeta[before.urlKey] ?? {};
      if (after && JSON.stringify(entry.tags ?? []) !== JSON.stringify(after.tags)) continue;
      nextMeta[before.urlKey] = { ...entry, tags: before.tags };
    }
  } else if (rec.action === 'import') {
    for (const item of rec.affected) {
      if (item.bookmarkId) {
        await removeBookmark(item.bookmarkId).catch(() => {});
      }
    }
  } else if (rec.action === 'restore') {
    // restore creates its own safety snapshot before running; nothing to reverse here
  }
  return nextMeta;
}
