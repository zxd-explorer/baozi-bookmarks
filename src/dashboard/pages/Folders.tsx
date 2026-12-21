import { useMemo, useState } from 'react';
import { FolderMinus, GitMerge, Layers } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { findEmptyFolders, findSingleBookmarkFolders } from '../../core/folder';
import { barRootFolder, barTopLevelCount, BAR_LIMIT } from '../../core/pollute';
import { planFlatten } from '../../core/flatten';
import { planFolderMerges } from '../../core/similar-folders';
import { moveBookmark, removeFolderTree } from '../lib/chrome-bookmarks';
import { deleteFolderTreesWithRecord, moveBookmarksWithRecord, tagBookmarksWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { newOpId } from '../../core/undo';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { EmptyState } from '../components/EmptyState';

export function Folders() {
  const index = useAppStore((s) => s.index);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const undo = useAppStore((s) => s.undo);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const meta = useAppStore((s) => s.meta);
  const setMeta = useAppStore((s) => s.setMeta);

  const emptyFolders = useMemo(() => findEmptyFolders(index), [index]);
  const singleFolders = useMemo(() => findSingleBookmarkFolders(index), [index]);
  const flattenMoves = useMemo(() => planFlatten(index), [index]);
  const mergeGroups = useMemo(() => planFolderMerges(index), [index]);
  const barCount = barTopLevelCount(index);
  const polluted = barCount > BAR_LIMIT;
  const barRoot = barRootFolder(index);
  const [selectedEmpty, setSelectedEmpty] = useState<Set<string>>(new Set());

  const deleteEmpty = (ids: string[]) => {
    if (ids.length === 0) return;
    const names = ids
      .map((id) => index.foldersById.get(id)?.path ?? id)
      .slice(0, 3)
      .join('、') + (ids.length > 3 ? ` 等 ${ids.length} 个` : '');
    askConfirm(`删除空文件夹：${names}？删除前会自动创建恢复点，可在「恢复与撤销」里撤销。`, () => {
      void (async () => {
        await snapshotBeforeChange();
        const result = await deleteFolderTreesWithRecord(index, ids);
        for (const rec of result.records) {
          await pushOp(rec);
          await pushAudit({ at: Date.now(), action: 'delete', count: rec.affected.length, summary: rec.summary });
        }
        setSelectedEmpty(new Set());
        await reload();
        const failedText = result.failed > 0 ? `，${result.failed} 个失败` : '';
        const lastRec = result.records[result.records.length - 1];
        pushToast(`已删除 ${result.deleted} 个空文件夹${failedText}`, lastRec ? { label: '撤销', run: () => void undo(lastRec.id) } : undefined);
      })();
    }, true);
  };

  const toggleEmpty = (id: string) => {
    const next = new Set(selectedEmpty);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedEmpty(next);
  };

  const mergeSingle = (folderId: string, parentId: string) => {
    const bookmark = index.bookmarks.find((b) => b.folderId === folderId);
    const folder = index.foldersById.get(folderId);
    if (!bookmark || !folder) return;
    askConfirm('把这条书签移到上级文件夹，并删掉空出来的文件夹？', () => {
      void (async () => {
        await snapshotBeforeChange();
        const rec = await moveBookmarksWithRecord([bookmark], parentId);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: rec.summary });
        const result = await deleteFolderTreesWithRecord(index, [folderId]);
        for (const delRec of result.records) {
          await pushOp(delRec);
          await pushAudit({ at: Date.now(), action: 'delete', count: 1, summary: delRec.summary });
        }
        await reload();
        pushToast('已合并到上级文件夹');
      })();
    }, true);
  };

  const mergeGroup = (group: (typeof mergeGroups)[number]) => {
    const keep = group.folders.find((f) => f.id === group.keepId);
    if (!keep) return;
    askConfirm(`把「${group.folders.map((f) => f.title).join('、')}」合并到「${keep.title}」？执行前会自动创建恢复点。`, () => {
      void (async () => {
        await snapshotBeforeChange('合并同义文件夹前');
        let moved = 0;
        for (const f of group.folders) {
          if (f.id === keep.id) continue;
          const bookmarks = index.bookmarks.filter((b) => b.folderId === f.id);
          if (bookmarks.length > 0) {
            const rec = await moveBookmarksWithRecord(bookmarks, keep.id);
            await pushOp(rec);
            moved += bookmarks.length;
          }
          const subs = index.folders.filter((s) => s.parentId === f.id);
          if (subs.length > 0) {
            const affected = [];
            for (const sub of subs) {
              await moveBookmark(sub.id, keep.id);
              affected.push({ bookmarkId: sub.id, parentId: f.id, before: { parentId: f.id }, after: { parentId: keep.id } });
            }
            await pushOp({
              id: newOpId(),
              at: Date.now(),
              action: 'move',
              summary: `移动 ${subs.length} 个文件夹到「${keep.title}」`,
              affected,
            });
          }
          try {
            await removeFolderTree(f.id);
            const rec = {
              id: newOpId(),
              at: Date.now(),
              action: 'delete' as const,
              summary: `删除空文件夹「${f.title}」`,
              affected: [
                {
                  folderId: f.id,
                  before: { parentId: f.parentId, title: f.title, isFolder: true, folderPath: f.path },
                  after: null,
                },
              ],
            };
            await pushOp(rec);
            await pushAudit({ at: Date.now(), action: 'delete', count: 1, summary: rec.summary });
          } catch {
            pushToast(`删除文件夹「${f.title}」失败`);
          }
        }
        await pushAudit({ at: Date.now(), action: 'merge-folders', count: moved, summary: `合并同义文件夹 ${group.folders.length} 个` });
        await reload();
        pushToast(`已合并 ${group.folders.length} 个文件夹，移动 ${moved} 条书签`);
      })();
    }, true);
  };

  const archiveBar = () => {
    if (!barRoot) return;
    const other = index.folders.find((f) => f.depth === 0 && f.id !== barRoot.id);
    if (!other) {
      pushToast('找不到其他书签目录');
      return;
    }
    const barBookmarks = index.bookmarks.filter((b) => b.folderId === barRoot.id);
    if (barBookmarks.length === 0) {
      pushToast('书签栏顶层没有散落书签');
      return;
    }
    askConfirm(`把书签栏顶层的 ${barBookmarks.length} 条书签移到「${other.title}」？`, () => {
      void (async () => {
        const rec = await moveBookmarksWithRecord(barBookmarks, other.id);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'move', count: barBookmarks.length, summary: rec.summary });
        await reload();
        pushToast(`已收起 ${barBookmarks.length} 条书签`);
      })();
    });
  };

  const applyFlatten = () => {
    if (flattenMoves.length === 0) return;
    askConfirm(`把 ${flattenMoves.length} 条层级太深的书签移到最外层文件夹，并把原文件夹名记成标签？执行前会自动创建恢复点，可撤销。`, () => {
      void (async () => {
        await snapshotBeforeChange();
        let nextMeta = { ...meta };
        const byTarget = new Map<string, typeof flattenMoves>();
        for (const mv of flattenMoves) {
          const list = byTarget.get(mv.toFolderId) ?? [];
          list.push(mv);
          byTarget.set(mv.toFolderId, list);
        }
        for (const [toFolderId, moves] of byTarget) {
          const rec = await moveBookmarksWithRecord(moves.map((m) => m.bookmark), toFolderId);
          await pushOp(rec);
          for (const mv of moves) {
            const res = await tagBookmarksWithRecord([mv.bookmark], nextMeta, mv.tag);
            nextMeta = res.meta;
            await pushOp(res.record);
          }
        }
        await setMeta(nextMeta);
        await reload();
        const affectedFolders = new Set<string>();
        for (const mv of flattenMoves) {
          let fid: string | undefined = mv.bookmark.folderId;
          while (fid) {
            affectedFolders.add(fid);
            const f = index.foldersById.get(fid);
            fid = f && f.depth > 1 ? f.parentId : undefined;
          }
        }
        const after = useAppStore.getState().index;
        const emptied = findEmptyFolders(after).filter((f) => affectedFolders.has(f.id));
        const result = await deleteFolderTreesWithRecord(after, emptied.map((f) => f.id));
        for (const delRec of result.records) {
          await pushOp(delRec);
          await pushAudit({ at: Date.now(), action: 'delete', count: delRec.affected.length, summary: delRec.summary });
        }
        if (result.deleted > 0) await reload();
        await pushAudit({ at: Date.now(), action: 'flatten', count: flattenMoves.length, summary: `整理层级太深的书签 ${flattenMoves.length} 条，清理 ${result.deleted} 个空文件夹` });
        pushToast(`已把 ${flattenMoves.length} 条书签移到最外层并记成标签，清理 ${result.deleted} 个空文件夹`);
      })();
    }, true);
  };

  return (
    <div className="page">
      <PageHeader title="文件夹" subtitle="清理空文件夹、合并单条书签文件夹、整理过深目录" />
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        {polluted && (
          <div className="card card-sub">
            <div className="card-body flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold" style={{ color: 'var(--accent-ink)' }}>
                  书签栏顶层有 {barCount} 条，超过建议的 {BAR_LIMIT} 条
                </div>
              </div>
              <button type="button" className="btn shrink-0" onClick={archiveBar}>
                批量收起
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Section
            title={`空文件夹 ${emptyFolders.length} 个`}
            action={
              emptyFolders.length > 0 && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      setSelectedEmpty(
                        selectedEmpty.size === emptyFolders.length ? new Set() : new Set(emptyFolders.map((f) => f.id)),
                      )
                    }
                  >
                    {selectedEmpty.size === emptyFolders.length ? '取消全选' : '全选'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={selectedEmpty.size === 0}
                    onClick={() => deleteEmpty([...selectedEmpty])}
                  >
                    删除所选 {selectedEmpty.size > 0 ? selectedEmpty.size : ''}
                  </button>
                </>
              )
            }
          >
            {emptyFolders.length === 0 ? (
              <EmptyState icon={FolderMinus} title="没有空文件夹" />
            ) : (
              <div className="panel">
                {emptyFolders.map((f) => (
                  <div key={f.id} className="row">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="accent-[var(--accent)]"
                        checked={selectedEmpty.has(f.id)}
                        onChange={() => toggleEmpty(f.id)}
                      />
                      <span className="truncate text-sm">{f.path}</span>
                    </label>
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteEmpty([f.id])}>
                      删除
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title={`单条书签文件夹 ${singleFolders.length} 个`}>
            {singleFolders.length === 0 ? (
              <EmptyState icon={GitMerge} title="没有需要合并的文件夹" />
            ) : (
              <div className="panel">
                {singleFolders.map((f) => (
                  <div key={f.id} className="row">
                    <span className="truncate text-sm">{f.path}</span>
                    <button type="button" className="btn btn-sm" onClick={() => mergeSingle(f.id, f.parentId)}>
                      合并到「{index.foldersById.get(f.parentId)?.title ?? '上级'}」
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section
            title={`层级太深的书签 ${flattenMoves.length} 条`}
            action={
              flattenMoves.length > 0 && (
                <button type="button" className="btn btn-sm btn-danger" title="执行前会确认，可撤销" onClick={applyFlatten}>
                  移到最外层并记标签
                </button>
              )
            }
          >
            {flattenMoves.length === 0 ? (
              <EmptyState icon={Layers} title="没有藏在多层文件夹里的书签" />
            ) : (
              <div className="space-y-2">
                <div className="notice !border-[var(--warn)] text-xs">
                  这些书签被放在两层以上的文件夹里（比如「书签栏 / 开发 / 前端」）。一键会把它们移到最外层文件夹，并把原文件夹名记成标签，以后还能按标签找到；执行前会自动创建恢复点，可撤销。
                </div>
                <div className="panel">
                  {flattenMoves.slice(0, 50).map((mv) => {
                    const target = index.foldersById.get(mv.toFolderId);
                    return (
                      <div key={mv.bookmark.id} className="row">
                        <span className="min-w-0">
                          <a
                            href={mv.bookmark.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block truncate text-sm hover:text-[var(--accent-ink)] hover:underline"
                          >
                            {mv.bookmark.title || mv.bookmark.url}
                          </a>
                          <span className="block truncate text-xs text-[var(--text-3)]" title={mv.bookmark.url}>
                            {mv.bookmark.url}
                          </span>
                          <span className="block truncate text-xs text-[var(--text-3)]">
                            {mv.bookmark.folderPath} → {target?.path ?? '最外层'}，将记标签：{mv.tag}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                  {flattenMoves.length > 50 && (
                    <div className="px-4 py-2 text-xs text-[var(--text-3)]">其余 {flattenMoves.length - 50} 条执行时一起处理</div>
                  )}
                </div>
              </div>
            )}
          </Section>

          <Section title={`同类文件夹合并 ${mergeGroups.length} 组`}>
            {mergeGroups.length === 0 ? (
              <EmptyState icon={Layers} title="没有可合并的同类文件夹" />
            ) : (
              <div className="panel">
                {mergeGroups.map((g) => (
                  <div key={`${g.parentId}-${g.canonical}`} className="row">
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{g.folders.map((f) => f.title).join(' / ')}</span>
                      <span className="block text-xs text-[var(--text-3)]">合并到「{g.folders.find((f) => f.id === g.keepId)?.title}」</span>
                    </span>
                    <button type="button" className="btn btn-sm" onClick={() => mergeGroup(g)}>
                      合并
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <div className="flex items-center justify-between gap-3 rounded-[var(--radius)] px-4 py-3 text-xs text-[var(--text-3)] lg:col-span-2" style={{ border: '1px dashed var(--border-strong)' }}>
            <span>书签栏顶层 {barCount} 条，建议不超过 {BAR_LIMIT} 条</span>
            <span className={`badge ${polluted ? 'badge-accent' : 'badge-ok'}`}>{polluted ? '偏多' : '清爽'}</span>
          </div>
        </div>
      </ThreeState>
    </div>
  );
}
