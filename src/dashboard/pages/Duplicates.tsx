import { localeTag, t, tn } from '../../core/i18n';
import { useEffect, useMemo, useState } from 'react';
import { Copy, Pencil, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';
import { groupDuplicates, pickKeep } from '../../core/dedupe';
import { keepReason } from '../../core/changes';
import { deleteBookmarksWithRecord, updateBookmarkUrlWithRecord, updateBookmarkWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { undoAll } from '../lib/undo-many';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { BatchProgress } from '../components/BatchProgress';
import { TabStrip } from '../components/TabStrip';
import { BookmarkSearchButton } from '../components/BookmarkSearchButton';
import { BookmarkEditedBox } from '../components/BookmarkEditedBox';
import { EditedBookmarksSection } from '../components/EditedBookmarksSection';
import { reportBatchFailures, runBatch } from '../lib/batch';
import { parseHttpUrl, urlKey } from '../../core/url';
import { nextEditedChanges } from '../../core/edited';
import type { FlatBookmark } from '../../core/types';

type KeepRule = 'visits' | 'earliest' | 'latest';

export function Duplicates() {
  const focus = useUiStore((s) => s.focus);
  const setFocus = useUiStore((s) => s.setFocus);
  const setRoute = useUiStore((s) => s.setRoute);
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const visits = useAppStore((s) => s.visits);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushOp = useAppStore((s) => s.pushOp);
  const updateMetaEntry = useAppStore((s) => s.updateMetaEntry);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const setMeta = useAppStore((s) => s.setMeta);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [keepRule, setKeepRule] = useState<KeepRule>('visits');
  const [keepChoice, setKeepChoice] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<{ id: string; title: string; url: string } | null>(null);
  const [batch, setBatch] = useState<{ label: string; done: number; total: number; controller: AbortController } | null>(null);
  useNavProgress('duplicates', batch ? { done: batch.done, total: batch.total } : null);

  const groups = useMemo(() => groupDuplicates(index, meta), [index, meta]);
  const listedIds = useMemo(() => new Set(groups.flatMap((g) => g.bookmarks.map((b) => b.id))), [groups]);

  useEffect(() => {
    if (!focus || focus.kind !== 'dup-group') return;
    setHighlightKey(focus.key);
    requestAnimationFrame(() => {
      document.getElementById(`dup-${encodeURIComponent(focus.key)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    setFocus(null);
  }, [focus, setFocus]);

  useEffect(() => {
    if (!highlightKey) return;
    const timer = window.setTimeout(() => setHighlightKey(null), 1400);
    return () => window.clearTimeout(timer);
  }, [highlightKey]);

  const defaultKeep = (group: FlatBookmark[]): FlatBookmark => {
    if (keepRule === 'visits') return pickKeep(group, visits);
    if (keepRule === 'latest') {
      return [...group].sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0))[0];
    }
    return [...group].sort((a, b) => (a.dateAdded ?? Number.MAX_SAFE_INTEGER) - (b.dateAdded ?? Number.MAX_SAFE_INTEGER))[0];
  };

  useEffect(() => {
    setKeepChoice((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const key of Object.keys(next)) {
        const group = groups.find((g) => g.key === key);
        if (!group || !group.bookmarks.some((b) => b.id === next[key])) {
          delete next[key];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [groups]);

  const resolveKeepId = (key: string, group: FlatBookmark[]): string => {
    const chosen = keepChoice[key];
    if (chosen && group.some((b) => b.id === chosen)) return chosen;
    return defaultKeep(group).id;
  };

  const applyLongestTitle = async (group: FlatBookmark[], keep: FlatBookmark): Promise<string | null> => {
    const longest = group.reduce((best, b) => ((b.title?.length ?? 0) > (best.title?.length ?? 0) ? b : best), keep);
    if (longest.id === keep.id) return null;
    const rename = await updateBookmarkWithRecord(keep, { title: longest.title });
    await pushOp(rename);
    await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: rename.summary });
    return rename.id;
  };

  const saveDuplicateEdit = (b: FlatBookmark) => {
    if (!editing) return;
    const title = editing.title.trim();
    const url = editing.url.trim();
    if (!parseHttpUrl(url)) {
      pushToast(t('网址无效，需要以 http:// 或 https:// 开头'));
      return;
    }
    if (title === b.title && url === b.url) {
      setEditing(null);
      return;
    }
    void (async () => {
      const opIds: string[] = [];
      const beforeMeta = useAppStore.getState().meta;
      if (url !== b.url) {
        const res = await updateBookmarkUrlWithRecord(b, url, {
          meta: useAppStore.getState().meta,
          verifiedOk: false,
          title: title !== b.title ? title : undefined,
        });
        await pushOp(res.updateRec);
        opIds.push(res.updateRec.id);
        if (res.metaRec) {
          await setMeta(res.meta);
          await pushOp(res.metaRec);
          opIds.push(res.metaRec.id);
        }
        await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: res.updateRec.summary });
      } else {
        const rec = await updateBookmarkWithRecord(b, { title });
        await pushOp(rec);
        opIds.push(rec.id);
        await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: rec.summary });
      }
      const editedKey = url !== b.url ? (urlKey(url) ?? b.urlKey) : b.urlKey;
      if (editedKey) {
        const prevChanges =
          (editedKey !== b.urlKey ? beforeMeta[editedKey]?.editedChanges : undefined) ?? beforeMeta[b.urlKey]?.editedChanges;
        await updateMetaEntry(editedKey, {
          editedAt: Date.now(),
          editedTitle: title,
          editedChanges: nextEditedChanges(prevChanges, { title: b.title, url: b.url }, { title, url }),
        });
      }
      setEditing(null);
      await reload();
      pushToast(t('已保存修改'), opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined);
    })();
  };

  const deleteOthers = (key: string, group: FlatBookmark[]) => {
    const keepId = resolveKeepId(key, group);
    const keep = group.find((b) => b.id === keepId) ?? group[0];
    const toDelete = group.filter((b) => b.id !== keepId);
    const names = toDelete.slice(0, 3).map((b) => `「${b.title || b.url}」`).join('、') + (toDelete.length > 3 ? t('等 {v0} 条', { v0: toDelete.length }) : '');
    askConfirm(
      t('保留「{v0}」，删除 {v1}？删除前会自动创建恢复点，删错了可到左侧「备份与恢复」点撤销。', { v0: keep.title || keep.url, v1: names }),
      () => {
        void (async () => {
          await snapshotBeforeChange('清理重复书签前');
          const controller = new AbortController();
          setBatch({ label: t('正在清理重复书签'), done: 0, total: toDelete.length, controller });
          const res = await runBatch(toDelete, {
            concurrency: 4,
            signal: controller.signal,
            onProgress: (done, total) => setBatch({ label: t('正在清理重复书签'), done, total, controller }),
            worker: async (b) => {
              const rec = await deleteBookmarksWithRecord([b]);
              await pushOp(rec);
              return rec.id;
            },
          });
          reportBatchFailures(res.failed, res.processed, pushToast);
          const undoIds = res.results.filter((x): x is string => typeof x === 'string');
          await pushAudit({ at: Date.now(), action: 'delete', count: res.processed, summary: t('清理重复：删除 {v0} 条', { v0: res.processed }) });
          if (!res.cancelled) {
            const renameId = await applyLongestTitle(group, keep);
            if (renameId) undoIds.push(renameId);
          }
          setBatch(null);
          await reload();
          if (res.cancelled) {
            pushToast(
              t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: toDelete.length }),
              undoIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(undoIds) } : undefined,
              t('已自动创建恢复点，可在「备份与恢复」还原'),
            );
          } else {
            pushToast(t('已删除 {v0} 条重复书签', { v0: res.processed }), { label: t('撤销'), run: () => void undoAll(undoIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
          }
        })();
      },
      true,
      {
        bullets: [
          t('保留「{v0}」', { v0: keep.title || keep.url }),
          t('删除同组其余 {v0} 条重复书签', { v0: toDelete.length }),
          t('执行前自动创建恢复点，可撤销'),
        ],
        sample: toDelete.slice(0, 3).map((b) => b.title || b.url),
      },
    );
  };

  const cleanAll = () => {
    const toDelete: FlatBookmark[] = [];
    const keeps: { group: FlatBookmark[]; keep: FlatBookmark }[] = [];
    for (const g of groups) {
      const keepId = resolveKeepId(g.key, g.bookmarks);
      const keep = g.bookmarks.find((b) => b.id === keepId) ?? g.bookmarks[0];
      keeps.push({ group: g.bookmarks, keep });
      for (const b of g.bookmarks) if (b.id !== keepId) toDelete.push(b);
    }
    if (toDelete.length === 0) {
      pushToast(t('没有可清理的重复书签'));
      return;
    }
    const names =
      toDelete.slice(0, 3).map((b) => `「${b.title || b.url}」`).join('、') +
      (toDelete.length > 3 ? t('等 {v0} 条', { v0: toDelete.length }) : '');
    askConfirm(
      t('每组保留 1 条推荐书签，删除其余 {v0} 条重复（{v1}）？执行前会自动创建恢复点，删错了可到左侧「备份与恢复」点撤销。', { v0: toDelete.length, v1: names }),
      () => {
        void (async () => {
          await snapshotBeforeChange('清理重复书签前');
          const controller = new AbortController();
          setBatch({ label: t('正在清理重复书签'), done: 0, total: toDelete.length, controller });
          const res = await runBatch(toDelete, {
            concurrency: 4,
            signal: controller.signal,
            onProgress: (done, total) => setBatch({ label: t('正在清理重复书签'), done, total, controller }),
            worker: async (b) => {
              const rec = await deleteBookmarksWithRecord([b]);
              await pushOp(rec);
              return rec.id;
            },
          });
          reportBatchFailures(res.failed, res.processed, pushToast);
          const undoIds = res.results.filter((x): x is string => typeof x === 'string');
          await pushAudit({ at: Date.now(), action: 'delete', count: res.processed, summary: t('一键清理重复书签：删除 {v0} 条', { v0: res.processed }) });
          if (!res.cancelled) {
            for (const { group, keep } of keeps) {
              const renameId = await applyLongestTitle(group, keep);
              if (renameId) undoIds.push(renameId);
            }
          }
          setBatch(null);
          await reload();
          if (res.cancelled) {
            pushToast(
              t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: toDelete.length }),
              undoIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(undoIds) } : undefined,
              t('已自动创建恢复点，可在「备份与恢复」还原'),
            );
          } else {
            pushToast(tn(res.processed, '已清理 {v0} 条重复书签'), { label: t('撤销'), run: () => void undoAll(undoIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
          }
        })();
      },
      true,
      {
        bullets: [
          t('每组保留 1 条，共删除 {v0} 条重复书签', { v0: toDelete.length }),
          t('保留项会改用同组最长标题'),
          t('执行前自动创建恢复点，可撤销'),
        ],
        sample: toDelete.slice(0, 3).map((b) => b.title || b.url),
      },
    );
  };

  return (
    <div className="page">
      <PageHeader title={t('重复书签')} subtitle={t('同一个网址只留一条')}>
        <TabStrip label={t('保留规则')}>
          {(
            [
              { id: 'visits' as const, label: t('保留访问最多') },
              { id: 'earliest' as const, label: t('保留最早添加') },
              { id: 'latest' as const, label: t('保留最新添加') },
            ]
          ).map((r) => (
            <button key={r.id} type="button" role="tab" aria-selected={keepRule === r.id} onClick={() => setKeepRule(r.id)}>
              {r.label}
            </button>
          ))}
        </TabStrip>
        {groups.length > 0 && (
          <button type="button" className="btn btn-sm btn-danger" onClick={cleanAll}>
            <Trash2 size={13} aria-hidden />
            {t('一键清理全部重复（{v0} 条）', { v0: groups.reduce((n, g) => n + g.bookmarks.length - 1, 0) })}</button>
        )}
      </PageHeader>
      {batch && (
        <BatchProgress
          done={batch.done}
          total={batch.total}
          label={batch.label}
          onCancel={() => batch.controller.abort()}
        />
      )}
      <ThreeState loading={loading} error={error} empty={groups.length === 0} emptyText={t('没有重复书签，很干净')} onRetry={() => void reload()}>
        {groups.length === 0 ? (
          <EmptyState icon={Copy} title={t('没有重复书签')} action={{ label: t('去总览'), onClick: () => setRoute('overview') }} />
        ) : (
          groups.map((g) => {
            const keepId = resolveKeepId(g.key, g.bookmarks);
            const reason = keepReason(
              g.bookmarks.map((b) => b.url),
              g.bookmarks.map((b) => b.dateAdded),
              g.bookmarks.map((b) => visits[b.id]),
            );
            return (
              <section key={g.key} id={`dup-${encodeURIComponent(g.key)}`} className={`card ${highlightKey === g.key ? 'row-highlight' : ''}`}>
                <div className="card-head dup-card-head">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-sm font-semibold">{g.bookmarks[0].title || g.key}</h2>
                      <span className="badge badge-accent max-w-full whitespace-normal break-words !px-2.5 !py-1 text-xs font-semibold">
                        {t('优化建议：')}{reason}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-3)]" title={g.bookmarks[0].url}>
                      {g.bookmarks[0].url}
                    </p>
                  </div>
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteOthers(g.key, g.bookmarks)}>
                    <Trash2 size={13} aria-hidden />
                    {t('保留此条，删除其余 {v0} 条', { v0: g.bookmarks.length - 1 })}</button>
                </div>
                <div className="card-body space-y-1">
                  {g.bookmarks.map((b) => {
                    const isEditing = editing?.id === b.id;
                    return (
                      <div
                        key={b.id}
                        data-selected={keepId === b.id}
                        className="pick-row flex items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--sub)]"
                      >
                        <input
                          type="radio"
                          name={g.key}
                          checked={keepId === b.id}
                          onChange={() => setKeepChoice({ ...keepChoice, [g.key]: b.id })}
                          className="mt-1 accent-[var(--accent)]"
                          aria-label={t('保留「{v0}」', { v0: b.title || b.url })}
                        />
                        <span className="min-w-0 flex-1">
                          {isEditing ? (
                            <div className="flex flex-col gap-2">
                              <input
                                className="input text-sm"
                                value={editing.title}
                                placeholder={t('标题')}
                                aria-label={t('标题')}
                                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                              />
                              <input
                                className="input text-sm"
                                value={editing.url}
                                placeholder={t('网址')}
                                aria-label={t('网址')}
                                onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                              />
                              <div className="flex flex-wrap gap-2">
                                <button type="button" className="btn btn-sm btn-primary" onClick={() => saveDuplicateEdit(b)}>
                                  {t('保存')}</button>
                                <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>
                                  {t('取消')}</button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <span className="flex min-w-0 flex-wrap items-center gap-2">
                                <a
                                  href={b.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-w-0 flex-1 basis-32 truncate text-sm hover:text-[var(--accent-ink)] hover:underline"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {b.title || b.url}
                                </a>
                                {b.id === keepId && <span className="badge badge-ok">{t('推荐保留')}</span>}
                                <button
                                  type="button"
                                  className="icon-btn ml-auto !h-7 !w-7 shrink-0"
                                  title={t('编辑')}
                                  aria-label={t('编辑')}
                                  onClick={() => setEditing({ id: b.id, title: b.title, url: b.url })}
                                >
                                  <Pencil size={13} aria-hidden />
                                </button>
                                <BookmarkSearchButton
                                  title={b.title}
                                  url={b.url}
                                  edited={
                                    !!meta[b.urlKey]?.editedAt &&
                                    (!meta[b.urlKey]?.editedTitle || meta[b.urlKey]?.editedTitle === b.title)
                                  }
                                />
                              </span>
                              <span className="meta-wrap text-xs text-[var(--text-3)]">
                                <span className="break-all">{b.url}</span>
                                <span>{b.folderPath}</span>
                                <span>{visits[b.id] ? t('访问 {v0} 次', { v0: visits[b.id] }) : b.dateAdded ? t('添加于 {v0}', { v0: new Date(b.dateAdded).toLocaleDateString(localeTag()) }) : t('无访问记录')}</span>
                              </span>
                              <div>
                                <BookmarkEditedBox
                                  changes={meta[b.urlKey]?.editedChanges}
                                  title={b.title}
                                  url={b.url}
                                  tags={meta[b.urlKey]?.tags}
                                  note={meta[b.urlKey]?.note}
                                  alias={meta[b.urlKey]?.alias}
                                />
                              </div>
                            </>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })
        )}
      </ThreeState>
      <EditedBookmarksSection bookmarks={index.bookmarks.filter((b) => !listedIds.has(b.id))} />
    </div>
  );
}
