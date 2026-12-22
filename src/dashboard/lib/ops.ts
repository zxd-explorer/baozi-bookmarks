import { t } from '../../core/i18n';
import type { AffectedItem, OpRecord } from '../../core/undo';
import { newOpId } from '../../core/undo';
import type { BookmarkIndex, CheckResult, FlatBookmark, MetaMap } from '../../core/types';
import { urlKey } from '../../core/url';
import { collectFolderTree, topmostFolders } from '../../core/folder';
import { createBookmark, createFolder, moveBookmark, removeBookmark, removeFolderTree, updateBookmark } from './chrome-bookmarks';

export async function deleteFolderTreesWithRecord(
  index: BookmarkIndex,
  ids: Iterable<string>,
): Promise<{ records: OpRecord[]; deleted: number; failed: number }> {
  const roots = topmostFolders(index, ids);
  const records: OpRecord[] = [];
  let deleted = 0;
  let failed = 0;
  for (const root of roots) {
    const tree = collectFolderTree(index, [root.id]);
    try {
      await removeFolderTree(root.id);
    } catch {
      failed++;
      continue;
    }
    deleted += tree.length;
    records.push({
      id: newOpId(),
      at: Date.now(),
      action: 'delete',
      summary: tree.length > 1 ? t('删除空文件夹「{v0}」及 {v1} 个子目录', { v0: root.title, v1: tree.length - 1 }) : t('删除空文件夹「{v0}」', { v0: root.title }),
      affected: tree.map((f) => ({
        folderId: f.id,
        before: { parentId: f.parentId, title: f.title, isFolder: true, folderPath: f.path },
        after: null,
      })),
    });
  }
  return { records, deleted, failed };
}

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
    summary: t('删除 {v0} 个书签', { v0: bookmarks.length }),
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
    summary: t('移动 {v0} 个书签到其他目录', { v0: bookmarks.length }),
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
    summary: t('修改「{v0}」', { v0: b.title }),
    affected: [{ bookmarkId: b.id, before, after: changes }],
  };
}

export interface UrlUpdateResult {
  updateRec: OpRecord;
  metaRec: OpRecord | null;
  meta: MetaMap;
}

/** 网址变化后清理旧 urlKey 的检查结果（跳转更新给新 key 写 ok；手动改地址清空），返回新 meta 与 meta op。 */
export function clearCheckForUrlChange(
  meta: MetaMap,
  oldKey: string,
  newUrl: string,
  verifiedOk: boolean,
): { meta: MetaMap; record: OpRecord | null } {
  const newKey = urlKey(newUrl) ?? oldKey;
  const prevOld = meta[oldKey]?.check ?? null;
  const prevNew = meta[newKey]?.check ?? null;
  const nextCheck: CheckResult | null = verifiedOk ? { status: 'ok', checkedAt: Date.now() } : null;
  const affected: AffectedItem[] = [];
  if (oldKey === newKey) {
    if (JSON.stringify(prevOld) !== JSON.stringify(nextCheck)) {
      affected.push({ before: { urlKey: oldKey, check: prevOld }, after: { urlKey: oldKey, check: nextCheck } });
    }
  } else {
    if (prevOld) affected.push({ before: { urlKey: oldKey, check: prevOld }, after: { urlKey: oldKey, check: null } });
    if (JSON.stringify(prevNew) !== JSON.stringify(nextCheck)) {
      affected.push({ before: { urlKey: newKey, check: prevNew }, after: { urlKey: newKey, check: nextCheck } });
    }
  }
  if (affected.length === 0) return { meta, record: null };
  const nextMeta = { ...meta };
  for (const item of affected) {
    const after = item.after as { urlKey: string; check: CheckResult | null };
    const entry = { ...(nextMeta[after.urlKey] ?? {}) };
    if (after.check) entry.check = after.check;
    else delete entry.check;
    if (Object.keys(entry).length === 0) delete nextMeta[after.urlKey];
    else nextMeta[after.urlKey] = entry;
  }
  return {
    meta: nextMeta,
    record: { id: newOpId(), at: Date.now(), action: 'meta', summary: t('清除已更新链接的检查结果'), affected },
  };
}

/** 更新书签网址（可同时改标题）并返回需要清理的检查结果 meta op。 */
export async function updateBookmarkUrlWithRecord(
  b: FlatBookmark,
  newUrl: string,
  opts: { meta: MetaMap; verifiedOk?: boolean; title?: string },
): Promise<UrlUpdateResult> {
  const changes: { title?: string; url?: string } = { url: newUrl };
  if (opts.title !== undefined) changes.title = opts.title;
  const updateRec = await updateBookmarkWithRecord(b, changes);
  if (newUrl === b.url) return { updateRec, metaRec: null, meta: opts.meta };
  const res = clearCheckForUrlChange(opts.meta, b.urlKey, newUrl, opts.verifiedOk ?? false);
  return { updateRec, metaRec: res.record, meta: res.meta };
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
      summary: t('给 {v0} 个书签打标签「{v1}」', { v0: affected.length, v1: tag }),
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

export interface UndoResult {
  meta: MetaMap;
  folderIdMap: Record<string, string>;
}

export async function undoRecord(rec: OpRecord, meta: MetaMap): Promise<UndoResult> {
  let nextMeta = meta;
  const folderIdMap: Record<string, string> = {};
  if (rec.action === 'delete') {
    for (const item of rec.affected) {
      const before = item.before as {
        parentId?: string;
        title?: string;
        url?: string;
        isFolder?: boolean;
      };
      if (!before || !before.parentId) continue;
      const mappedParent = folderIdMap[before.parentId] ?? before.parentId;
      if (before.isFolder) {
        const oldId = item.folderId ?? item.bookmarkId;
        const newId = await createFolder(mappedParent, before.title ?? t('未命名'));
        if (oldId) folderIdMap[oldId] = newId;
      } else if (before.url) {
        await createBookmark(mappedParent, before.title ?? '', before.url);
      }
    }
  } else if (rec.action === 'move') {
    for (const item of rec.affected) {
      if (!item.bookmarkId) continue;
      const before = item.before as { parentId: string };
      const after = item.after as { parentId: string } | null;
      const node = await currentBookmark(item.bookmarkId);
      if (!node || !after || node.parentId !== after.parentId) continue;
      await moveBookmark(item.bookmarkId, before.parentId);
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
      await updateBookmark(item.bookmarkId, before);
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
  } else if (rec.action === 'meta') {
    nextMeta = { ...nextMeta };
    for (const item of rec.affected) {
      const before = item.before as { urlKey?: string; check?: MetaMap[string]['check'] | null; ignored?: boolean } | null;
      const after = item.after as { urlKey?: string; check?: MetaMap[string]['check'] | null; ignored?: boolean } | null;
      if (!before?.urlKey || !after || before.urlKey !== after.urlKey) continue;
      const entry = nextMeta[before.urlKey] ?? {};
      if ('check' in after && JSON.stringify(entry.check ?? null) !== JSON.stringify(after.check ?? null)) continue;
      if ('ignored' in after && (entry.ignored ?? false) !== (after.ignored ?? false)) continue;
      const restored = { ...entry };
      if ('check' in before) {
        if (before.check === null || before.check === undefined) delete restored.check;
        else restored.check = before.check;
      }
      if ('ignored' in before) {
        if (before.ignored) restored.ignored = true;
        else delete restored.ignored;
      }
      nextMeta[before.urlKey] = restored;
    }
  } else if (rec.action === 'import') {
    for (const item of rec.affected) {
      if (item.bookmarkId) {
        await removeBookmark(item.bookmarkId).catch(() => {});
      }
    }
    const createdFolders = rec.affected.filter((item) => item.folderId);
    for (let i = createdFolders.length - 1; i >= 0; i--) {
      await removeFolderTree(createdFolders[i].folderId!).catch(() => {});
    }
  } else if (rec.action === 'create') {
    for (const item of rec.affected) {
      if (item.bookmarkId) await removeBookmark(item.bookmarkId).catch(() => {});
    }
  } else if (rec.action === 'restore') {
    // restore creates its own safety snapshot before running; nothing to reverse here
  }
  return { meta: nextMeta, folderIdMap };
}
