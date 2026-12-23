import { t, tn } from '../../core/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderMinus, GitMerge, Layers } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';
import { findEmptyFolders, findSingleBookmarkFolders } from '../../core/folder';
import { barRootFolder, barTopLevelCount, BAR_LIMIT } from '../../core/pollute';
import { planFlatten } from '../../core/flatten';
import { planFolderMerges } from '../../core/similar-folders';
import { moveBookmark, removeFolderTree } from '../lib/chrome-bookmarks';
import { deleteFolderTreesWithRecord, moveBookmarksWithRecord, tagBookmarksWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { undoAll } from '../lib/undo-many';
import { newOpId } from '../../core/undo';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { EmptyState } from '../components/EmptyState';
import { BatchProgress } from '../components/BatchProgress';
import { reportBatchFailures, runBatch } from '../lib/batch';
import { parseHash } from '../../core/hash';

export function Folders() {
  const focus = useUiStore((s) => s.focus);
  const setFocus = useUiStore((s) => s.setFocus);
  const setRoute = useUiStore((s) => s.setRoute);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const index = useAppStore((s) => s.index);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const undo = useAppStore((s) => s.undo);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const setMeta = useAppStore((s) => s.setMeta);

  const emptyFolders = useMemo(() => findEmptyFolders(index), [index]);
  const singleFolders = useMemo(() => findSingleBookmarkFolders(index), [index]);
  const flattenMoves = useMemo(() => planFlatten(index), [index]);
  const mergeGroups = useMemo(() => planFolderMerges(index), [index]);
  const barCount = barTopLevelCount(index);
  const polluted = barCount > BAR_LIMIT;
  const barRoot = barRootFolder(index);
  const [selectedEmpty, setSelectedEmpty] = useState<Set<string>>(new Set());
  const [batch, setBatch] = useState<{ label: string; done: number; total: number; controller: AbortController } | null>(null);
  useNavProgress('folders', batch ? { done: batch.done, total: batch.total } : null);
  const urlFocusDone = useRef(false);

  const deleteEmpty = (ids: string[]) => {
    if (ids.length === 0) return;
    const names = ids
      .map((id) => index.foldersById.get(id)?.path ?? id)
      .slice(0, 3)
      .join('、') + (ids.length > 3 ? t('等 {v0} 个', { v0: ids.length }) : '');
    askConfirm(t('删除空文件夹：{v0}？删除前会自动创建恢复点，可在「备份与恢复」里撤销。', { v0: names }), () => {
      void (async () => {
        await snapshotBeforeChange();
        const result = await deleteFolderTreesWithRecord(index, ids);
        for (const rec of result.records) {
          await pushOp(rec);
          await pushAudit({ at: Date.now(), action: 'delete', count: rec.affected.length, summary: rec.summary });
        }
        setSelectedEmpty(new Set());
        await reload();
        const failedText = result.failed > 0 ? t('，{v0} 个失败', { v0: result.failed }) : '';
        const opIds = result.records.map((r) => r.id);
        pushToast(t('已删除 {v0} 个空文件夹{v1}', { v0: result.deleted, v1: failedText }), opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined, t('已自动创建恢复点，可在「备份与恢复」还原'));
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
    askConfirm(t('把这条书签移到上级文件夹，并删掉空出来的文件夹？'), () => {
      void (async () => {
        await snapshotBeforeChange();
        const rec = await moveBookmarksWithRecord([bookmark], parentId);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: rec.summary });
        const result = await deleteFolderTreesWithRecord(index, [folderId]);
        const opIds = [rec.id];
        for (const delRec of result.records) {
          await pushOp(delRec);
          opIds.push(delRec.id);
          await pushAudit({ at: Date.now(), action: 'delete', count: 1, summary: delRec.summary });
        }
        await reload();
        pushToast(t('已合并到上级文件夹'), { label: t('撤销'), run: () => void undoAll(opIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
      })();
    }, true);
  };

  const mergeGroup = (group: (typeof mergeGroups)[number]) => {
    const keep = group.folders.find((f) => f.id === group.keepId);
    if (!keep) return;
    const toMerge = group.folders.filter((f) => f.id !== keep.id);
    const sample = index.bookmarks
      .filter((b) => group.folders.some((f) => f.id === b.folderId))
      .slice(0, 3)
      .map((b) => b.title || b.url);
    askConfirm(
      t('把「{v0}」合并到「{v1}」？执行前会自动创建恢复点。', { v0: group.folders.map((f) => f.title).join('、'), v1: keep.title }),
      () => {
        void (async () => {
          await snapshotBeforeChange('合并同义文件夹前');
          const controller = new AbortController();
          let moved = 0;
          setBatch({ label: t('正在合并同类文件夹'), done: 0, total: toMerge.length, controller });
          const res = await runBatch(toMerge, {
            concurrency: 1,
            signal: controller.signal,
            onProgress: (done, total) => setBatch({ label: t('正在合并同类文件夹'), done, total, controller }),
            worker: async (f) => {
              const ids: string[] = [];
              const bookmarks = index.bookmarks.filter((b) => b.folderId === f.id);
              if (bookmarks.length > 0) {
                const rec = await moveBookmarksWithRecord(bookmarks, keep.id);
                await pushOp(rec);
                ids.push(rec.id);
                moved += bookmarks.length;
              }
              const subs = index.folders.filter((s) => s.parentId === f.id);
              if (subs.length > 0) {
                const affected = [];
                for (const sub of subs) {
                  await moveBookmark(sub.id, keep.id);
                  affected.push({ bookmarkId: sub.id, parentId: f.id, before: { parentId: f.id }, after: { parentId: keep.id } });
                }
                const subRec = {
                  id: newOpId(),
                  at: Date.now(),
                  action: 'move' as const,
                  summary: t('移动 {v0} 个文件夹到「{v1}」', { v0: subs.length, v1: keep.title }),
                  affected,
                };
                await pushOp(subRec);
                ids.push(subRec.id);
              }
              try {
                await removeFolderTree(f.id);
                const rec = {
                  id: newOpId(),
                  at: Date.now(),
                  action: 'delete' as const,
                  summary: t('删除空文件夹「{v0}」', { v0: f.title }),
                  affected: [
                    {
                      folderId: f.id,
                      before: { parentId: f.parentId, title: f.title, isFolder: true, folderPath: f.path },
                      after: null,
                    },
                  ],
                };
                await pushOp(rec);
                ids.push(rec.id);
                await pushAudit({ at: Date.now(), action: 'delete', count: 1, summary: rec.summary });
              } catch {
                pushToast(t('删除文件夹「{v0}」失败', { v0: f.title }));
              }
              return ids;
            },
          });
          reportBatchFailures(res.failed, res.processed, pushToast);
          const opIds = res.results.flatMap((x) => x ?? []);
          await pushAudit({ at: Date.now(), action: 'merge-folders', count: moved, summary: t('合并同义文件夹 {v0} 个', { v0: group.folders.length }) });
          setBatch(null);
          await reload();
          if (res.cancelled) {
            pushToast(
              t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: toMerge.length }),
              opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
              t('已自动创建恢复点，可在「备份与恢复」还原'),
            );
          } else {
            pushToast(t('已合并 {v0} 个文件夹，移动 {v1} 条书签', { v0: group.folders.length, v1: moved }), { label: t('撤销'), run: () => void undoAll(opIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
          }
        })();
      },
      true,
      {
        bullets: [
          t('合并 {v0} 个同类文件夹到「{v1}」', { v0: group.folders.length, v1: keep.title }),
          t('书签与子文件夹会移动，空出来的目录会删除'),
          t('执行前自动创建恢复点，可撤销'),
        ],
        sample,
      },
    );
  };

  const archiveBar = () => {
    if (!barRoot) return;
    const other = index.folders.find((f) => f.depth === 0 && f.id !== barRoot.id);
    if (!other) {
      pushToast(t('找不到其他书签目录'));
      return;
    }
    const barBookmarks = index.bookmarks.filter((b) => b.folderId === barRoot.id);
    if (barBookmarks.length === 0) {
      pushToast(t('书签栏顶层没有散落书签'));
      return;
    }
    const roots = index.folders.filter((f) => f.depth === 0);
    let targetId = other.id;
    askConfirm(
      t('把书签栏顶层的 {v0} 条书签移到目标根目录？执行前会自动创建恢复点。', { v0: barBookmarks.length }),
      () => {
        const target = index.foldersById.get(targetId) ?? other;
        void (async () => {
          await snapshotBeforeChange('批量收起前');
          const rec = await moveBookmarksWithRecord(barBookmarks, target.id);
          await pushOp(rec);
          await pushAudit({ at: Date.now(), action: 'move', count: barBookmarks.length, summary: rec.summary });
          await reload();
          pushToast(tn(barBookmarks.length, '已收起 {v0} 条书签'), { label: t('撤销'), run: () => void undo(rec.id) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
        })();
      },
      false,
      {
        bullets: [
          t('移到所选根目录（默认「其他书签」）'),
          t('执行前自动创建恢复点，可撤销'),
        ],
        sample: barBookmarks.slice(0, 3).map((b) => b.title || b.url),
        select: {
          label: t('目标根目录'),
          value: other.id,
          options: roots.map((f) => ({ value: f.id, label: f.path || f.title })),
          onChange: (v) => {
            targetId = v;
          },
        },
      },
    );
  };

  const applyFlatten = () => {
    if (flattenMoves.length === 0) return;
    askConfirm(
      t('把 {v0} 条层级太深的书签移到最外层文件夹，并把原文件夹名记成标签？执行前会自动创建恢复点，可撤销。', { v0: flattenMoves.length }),
      () => {
        void (async () => {
          await snapshotBeforeChange();
          const controller = new AbortController();
          setBatch({ label: t('正在整理层级太深的书签'), done: 0, total: flattenMoves.length, controller });
          const res = await runBatch(flattenMoves, {
            concurrency: 1,
            signal: controller.signal,
            onProgress: (done, total) => setBatch({ label: t('正在整理层级太深的书签'), done, total, controller }),
            worker: async (mv) => {
              const ids: string[] = [];
              const moveRec = await moveBookmarksWithRecord([mv.bookmark], mv.toFolderId);
              await pushOp(moveRec);
              ids.push(moveRec.id);
              const currentMeta = useAppStore.getState().meta;
              const tagRes = await tagBookmarksWithRecord([mv.bookmark], currentMeta, mv.tag);
              if (tagRes.record.affected.length > 0) {
                await setMeta(tagRes.meta);
                await pushOp(tagRes.record);
                ids.push(tagRes.record.id);
              }
              return ids;
            },
          });
          reportBatchFailures(res.failed, res.processed, pushToast);
          const opIds = res.results.flatMap((x) => x ?? []);
          await reload();
          const affectedFolders = new Set<string>();
          for (const mv of flattenMoves.slice(0, res.processed)) {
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
            opIds.push(delRec.id);
            await pushAudit({ at: Date.now(), action: 'delete', count: delRec.affected.length, summary: delRec.summary });
          }
          if (result.deleted > 0) await reload();
          await pushAudit({ at: Date.now(), action: 'flatten', count: res.processed, summary: t('整理层级太深的书签 {v0} 条，清理 {v1} 个空文件夹', { v0: res.processed, v1: result.deleted }) });
          setBatch(null);
          if (res.cancelled) {
            pushToast(
              t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: flattenMoves.length }),
              opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
              t('已自动创建恢复点，可在「备份与恢复」还原'),
            );
          } else {
            pushToast(t('已把 {v0} 条书签移到最外层并记成标签，清理 {v1} 个空文件夹', { v0: flattenMoves.length, v1: result.deleted }), { label: t('撤销'), run: () => void undoAll(opIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
          }
        })();
      },
      true,
      {
        bullets: [
          t('共 {v0} 条深层书签会移到最外层文件夹', { v0: flattenMoves.length }),
          t('原文件夹名会记成标签，方便以后按标签找回'),
          t('执行前自动创建恢复点，可撤销'),
        ],
        sample: flattenMoves.slice(0, 3).map((mv) => mv.bookmark.title || mv.bookmark.url),
      },
    );
  };

  useEffect(() => {
    if (urlFocusDone.current) return;
    const focusParam = parseHash(typeof location !== 'undefined' ? location.hash : '').params.focus;
    if (!focusParam || index.folders.length === 0) return;
    urlFocusDone.current = true;
    setFocus({ kind: 'folder', id: focusParam, nonce: Date.now() });
    if (typeof history !== 'undefined') history.replaceState(null, '', '#/folders');
  }, [index, setFocus]);

  useEffect(() => {
    if (!focus || focus.kind !== 'folder') return;
    setHighlightId(focus.id);
    const el =
      focus.id === '__bar__'
        ? document.getElementById('folders-archive-bar')
        : focus.id === '__deep__'
          ? document.getElementById('folders-deep')
          : (document.querySelector(`[data-folder-id="${focus.id}"]`) ?? document.getElementById('folders-archive-bar'));
    requestAnimationFrame(() => el?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    setFocus(null);
  }, [focus, setFocus]);

  useEffect(() => {
    if (!highlightId) return;
    const timer = window.setTimeout(() => setHighlightId(null), 1400);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  return (
    <div className="page">
      <PageHeader title={t('文件夹')} subtitle={t('清理空文件夹、合并单条书签文件夹、整理过深目录')} />
      {batch && (
        <BatchProgress
          done={batch.done}
          total={batch.total}
          label={batch.label}
          onCancel={() => batch.controller.abort()}
        />
      )}
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        {polluted && (
          <div id="folders-archive-bar" className={`card card-sub ${highlightId === '__bar__' ? 'row-highlight' : ''}`}>
            <div className="card-body flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold" style={{ color: 'var(--accent-ink)' }}>
                  {t('书签栏顶层有 {v0} 条，超过建议的 {v1} 条', { v0: barCount, v1: BAR_LIMIT })}</div>
              </div>
              <button type="button" className="btn shrink-0" onClick={archiveBar}>
                {t('批量收起')}</button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Section
            title={tn(emptyFolders.length, '空文件夹 {v0} 个')}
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
                    {selectedEmpty.size === emptyFolders.length ? t('取消全选') : t('全选')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={selectedEmpty.size === 0}
                    onClick={() => deleteEmpty([...selectedEmpty])}
                  >
                    {selectedEmpty.size > 0 ? t('删除所选 {v0}', { v0: selectedEmpty.size }) : t('删除所选')}
                  </button>
                </>
              )
            }
          >
            {emptyFolders.length === 0 ? (
              <EmptyState icon={FolderMinus} title={t('没有空文件夹')} action={{ label: t('去总览'), onClick: () => setRoute('overview') }} />
            ) : (
              <div className="panel">
                {emptyFolders.map((f) => (
                  <div key={f.id} data-folder-id={f.id} className={`row ${highlightId === f.id ? 'row-highlight' : ''}`}>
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
                      {t('删除')}</button>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title={t('单条书签文件夹 {v0} 个', { v0: singleFolders.length })}>
            {singleFolders.length === 0 ? (
              <EmptyState icon={GitMerge} title={t('没有需要合并的文件夹')} action={{ label: t('去总览'), onClick: () => setRoute('overview') }} />
            ) : (
              <div className="panel">
                {singleFolders.map((f) => (
                  <div key={f.id} data-folder-id={f.id} className={`row ${highlightId === f.id ? 'row-highlight' : ''}`}>
                    <span className="truncate text-sm">{f.path}</span>
                    <button type="button" className="btn btn-sm" onClick={() => mergeSingle(f.id, f.parentId)}>
                      {t('合并到「')}{index.foldersById.get(f.parentId)?.title ?? t('上级')}」
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section
            id="folders-deep"
            className={`self-start ${highlightId === '__deep__' ? 'row-highlight' : ''}`}
            title={t('层级太深的书签 {v0} 条', { v0: flattenMoves.length })}
            action={
              flattenMoves.length > 0 && (
                <button type="button" className="btn btn-sm btn-danger" title={t('执行前会确认，可撤销')} onClick={applyFlatten}>
                  {t('移到最外层并记标签')}</button>
              )
            }
          >
            {flattenMoves.length === 0 ? (
              <EmptyState icon={Layers} title={t('没有藏在多层文件夹里的书签')} action={{ label: t('去总览'), onClick: () => setRoute('overview') }} />
            ) : (
              <div className="space-y-2">
                <div className="notice !border-[var(--warn)] text-xs">
                  {t('这些书签被放在两层以上的文件夹里（比如「书签栏 / 开发 / 前端」）。一键会把它们移到最外层文件夹，并把原文件夹名记成标签，以后还能按标签找到；执行前会自动创建恢复点，可撤销。')}</div>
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
                          <span className="block truncate text-xs text-[var(--text-3)]" title={`${mv.bookmark.folderPath} → ${target?.path ?? t('最外层')}${t('，将记标签：')}${mv.tag}`}>
                            {mv.bookmark.folderPath} → {target?.path ?? t('最外层')}{t('，将记标签：')}{mv.tag}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                  {flattenMoves.length > 50 && (
                    <div className="px-4 py-2 text-xs text-[var(--text-3)]">{t('其余 {v0} 条执行时一起处理', { v0: flattenMoves.length - 50 })}</div>
                  )}
                </div>
              </div>
            )}
          </Section>

          <Section className="self-start" title={t('同类文件夹合并 {v0} 组', { v0: mergeGroups.length })}>
            {mergeGroups.length === 0 ? (
              <EmptyState icon={Layers} title={t('没有可合并的同类文件夹')} action={{ label: t('去总览'), onClick: () => setRoute('overview') }} />
            ) : (
              <div className="panel">
                {mergeGroups.map((g) => (
                  <div key={`${g.parentId}-${g.canonical}`} className="row">
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{g.folders.map((f) => f.title).join(' / ')}</span>
                      <span className="block text-xs text-[var(--text-3)]">{t('合并到「{v0}」', { v0: g.folders.find((f) => f.id === g.keepId)?.title ?? '' })}</span>
                    </span>
                    <button type="button" className="btn btn-sm" onClick={() => mergeGroup(g)}>
                      {t('合并')}</button>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <div className="flex items-center justify-between gap-3 rounded-[var(--radius)] px-4 py-3 text-xs text-[var(--text-3)] lg:col-span-2" style={{ border: '1px dashed var(--border-strong)' }}>
            <span>{t('书签栏顶层 {v0} 条，建议不超过 {v1} 条', { v0: barCount, v1: BAR_LIMIT })}</span>
            <span className={`badge ${polluted ? 'badge-accent' : 'badge-ok'}`}>{polluted ? t('偏多') : t('清爽')}</span>
          </div>
        </div>
      </ThreeState>
    </div>
  );
}
