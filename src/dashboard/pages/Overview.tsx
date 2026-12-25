import { getLang, t, tn } from '../../core/i18n';
import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, Award, Bookmark, CircleAlert, Copy, FolderMinus, FolderTree, Inbox, Link2, Play, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { computeOverviewData } from '../../core/overview';
import { barRootFolder, barTopLevelCount, BAR_LIMIT } from '../../core/pollute';
import { ThreeState } from '../components/ThreeState';
import { createBookmark, createFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { PageHeader } from '../components/PageHeader';
import { groupDuplicates, pickKeep } from '../../core/dedupe';
import { findEmptyFolders, findSingleBookmarkFolders } from '../../core/folder';
import { deleteBookmarksWithRecord, deleteFolderTreesWithRecord, moveBookmarksWithRecord, updateBookmarkUrlWithRecord, updateBookmarkWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { pickNextStep } from '../../core/next-step';
import { startFullScan } from '../lib/scan-start';
import { undoAll } from '../lib/undo-many';
import { downloadText } from '../lib/download';
import { buildMarkdownReport } from '../../core/report';
import { buildCleanupSteps } from '../../core/tasks';
import { buildRunSummary } from '../../core/run-summary';
import { reportBatchFailures, runBatch } from '../lib/batch';
import { BatchProgress } from '../components/BatchProgress';
import type { OpRecord } from '../../core/undo';
import type { FlatBookmark } from '../../core/types';
import type { FocusTarget } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';

export function Overview() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const loaded = useAppStore((s) => s.loaded);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setRoute = useUiStore((s) => s.setRoute);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const setFocus = useUiStore((s) => s.setFocus);
  const lastRun = useUiStore((s) => s.lastRun);
  const setLastRun = useUiStore((s) => s.setLastRun);
  const visits = useAppStore((s) => s.visits);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const setMeta = useAppStore((s) => s.setMeta);
  const undo = useAppStore((s) => s.undo);
  const [demoBusy, setDemoBusy] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [batch, setBatch] = useState<{ label: string; done: number; total: number; controller: AbortController } | null>(null);
  useNavProgress('overview', batch ? { done: batch.done, total: batch.total } : null);

  const data = useMemo(() => {
    const ov = computeOverviewData(index, meta);
    const barCount = barTopLevelCount(index);
    return {
      ov,
      broken: ov.broken,
      dup: ov.dup,
      empty: ov.emptyFolders,
      barCount,
      polluted: barCount > BAR_LIMIT,
      redirected: ov.redirected,
      needsReview: ov.needsReview,
      unscanned: ov.unscanned,
    };
  }, [index, meta]);

  const items = [
    { key: 'broken', label: t('失效链接'), hint: t('打不开的网址'), count: data.broken, icon: CircleAlert, route: 'scan' as const },
    { key: 'dup', label: t('重复书签'), hint: t('同一个网址存了多次'), count: data.dup, icon: Copy, route: 'duplicates' as const },
    { key: 'empty', label: t('空文件夹'), hint: t('里面没有书签'), count: data.empty, icon: FolderMinus, route: 'folders' as const },
    { key: 'unclassified', label: t('未归类'), hint: t('没进子文件夹也没标签'), count: data.ov.unclassified, icon: Inbox, route: 'tags' as const },
    { key: 'redirected', label: t('网址已搬家'), hint: t('可换成新地址'), count: data.redirected, icon: Link2, route: 'scan' as const },
    { key: 'needsReview', label: t('待确认'), hint: t('可能需要登录或 VPN'), count: data.needsReview, icon: ShieldQuestion, route: 'scan' as const },
  ];

  const totalPending = data.broken + data.dup + data.empty + data.ov.unclassified + data.redirected + data.needsReview;
  const steps = useMemo(() => buildCleanupSteps(index, meta), [index, meta, getLang()]);
  const scoreColor = data.ov.score >= 80 ? 'var(--ok)' : data.ov.score >= 50 ? 'var(--warn)' : 'var(--danger)';
  const scoreLabel = data.ov.score >= 80 ? t('良好') : data.ov.score >= 50 ? t('一般') : t('较差');
  const scannedPct = data.ov.bookmarkCount > 0 ? Math.round(((data.ov.bookmarkCount - data.unscanned) / data.ov.bookmarkCount) * 100) : 0;

  const safeClean = () => {
    const dupGroups = groupDuplicates(index, meta);
    const dupToDelete = dupGroups.flatMap((g) => {
      const keep = pickKeep(g.bookmarks, visits);
      return g.bookmarks.filter((b) => b.id !== keep.id);
    });
    const empty = findEmptyFolders(index);
    const redirected = index.bookmarks.filter((b) => {
      if (meta[b.urlKey]?.ignored) return false;
      const c = meta[b.urlKey]?.check;
      return c?.status === 'redirected' && !!c.finalUrl;
    });
    if (dupToDelete.length + empty.length + redirected.length === 0) {
      pushToast(t('没有可安全清理的项目'));
      return;
    }
    const before = computeOverviewData(index, meta);
    askConfirm(
      t('安全清理：删除 {v0} 条重复书签、{v1} 个空文件夹，更新 {v2} 条搬家网址（疑似失效不动）。执行前自动创建恢复点。', { v0: dupToDelete.length, v1: empty.length, v2: redirected.length }),
      () => {
        void (async () => {
          await snapshotBeforeChange('安全清理前');
          const tasks: (
            | { kind: 'delete'; bookmark: FlatBookmark }
            | { kind: 'update'; bookmark: FlatBookmark; finalUrl: string }
          )[] = [
            ...dupToDelete.map((b) => ({ kind: 'delete' as const, bookmark: b })),
            ...redirected.map((b) => ({ kind: 'update' as const, bookmark: b, finalUrl: meta[b.urlKey]?.check?.finalUrl ?? '' })),
          ];
          const controller = new AbortController();
          const totalTasks = tasks.length;
          const totalProgress = totalTasks + empty.length;
          const opRecords: OpRecord[] = [];
          const opIds: string[] = [];
          let deleted = 0;
          let updated = 0;
          let folders = 0;
          setBatch({ label: t('正在安全清理'), done: 0, total: Math.max(1, totalProgress), controller });
          if (tasks.length > 0) {
            const res = await runBatch(tasks, {
              concurrency: 1,
              signal: controller.signal,
              onProgress: (done, total) => setBatch({ label: t('正在安全清理'), done, total: total + empty.length, controller }),
              worker: async (task) => {
                const ids: string[] = [];
                if (task.kind === 'delete') {
                  const rec = await deleteBookmarksWithRecord([task.bookmark]);
                  await pushOp(rec);
                  opRecords.push(rec);
                  ids.push(rec.id);
                  deleted++;
                } else if (task.finalUrl) {
                  const currentMeta = useAppStore.getState().meta;
                  const res = await updateBookmarkUrlWithRecord(task.bookmark, task.finalUrl, { meta: currentMeta, verifiedOk: false });
                  await pushOp(res.updateRec);
                  opRecords.push(res.updateRec);
                  ids.push(res.updateRec.id);
                  if (res.metaRec) {
                    await setMeta(res.meta);
                    await pushOp(res.metaRec);
                    opRecords.push(res.metaRec);
                    ids.push(res.metaRec.id);
                  }
                  updated++;
                }
                return ids;
              },
            });
            reportBatchFailures(res.failed, res.processed, pushToast);
            opIds.push(...res.results.flatMap((x) => x ?? []));
            if (res.cancelled) {
              setBatch(null);
              await reload();
              const after = computeOverviewData(useAppStore.getState().index, useAppStore.getState().meta);
              setLastRun(buildRunSummary(before, after, opRecords));
              await pushAudit({ at: Date.now(), action: 'safe-clean', count: deleted + updated, summary: t('安全清理（已取消，完成 {v0}/{v1}）', { v0: res.processed, v1: totalTasks }) });
              pushToast(
                t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: totalTasks }),
                opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
                t('已自动创建恢复点，可在「备份与恢复」还原'),
              );
              return;
            }
          }
          if (empty.length > 0) {
            setBatch({ label: t('正在清理空文件夹'), done: 0, total: empty.length, controller });
            const res = await deleteFolderTreesWithRecord(index, empty.map((f) => f.id));
            for (const r of res.records) {
              await pushOp(r);
              opRecords.push(r);
              opIds.push(r.id);
            }
            folders = res.deleted;
          }
          await pushAudit({ at: Date.now(), action: 'safe-clean', count: deleted + updated + folders, summary: t('安全清理：删 {v0} 条重复、{v1} 个空文件夹、更新 {v2} 条网址', { v0: deleted, v1: folders, v2: updated }) });
          setBatch(null);
          await reload();
          const after = computeOverviewData(useAppStore.getState().index, useAppStore.getState().meta);
          setLastRun(buildRunSummary(before, after, opRecords));
          pushToast(t('安全清理完成：删 {v0} 条重复、{v1} 个空文件夹、更新 {v2} 条网址', { v0: deleted, v1: folders, v2: updated }), opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined, t('已自动创建恢复点，可在「备份与恢复」还原'));
        })();
      },
      true,
      {
        bullets: [
          t('删除 {v0} 条重复书签', { v0: dupToDelete.length }),
          t('删除 {v0} 个空文件夹', { v0: empty.length }),
          t('更新 {v0} 条搬家网址（疑似失效不动）', { v0: redirected.length }),
          t('执行前自动创建恢复点，可撤销'),
        ],
        sample: [...dupToDelete, ...redirected].slice(0, 3).map((b) => b.title || b.url),
      },
    );
  };

  const cleanDuplicatesInline = () => {
    const groups = groupDuplicates(index, meta);
    const toDelete = groups.flatMap((g) => {
      const keep = pickKeep(g.bookmarks, visits);
      return g.bookmarks.filter((b) => b.id !== keep.id);
    });
    if (toDelete.length === 0) {
      pushToast(t('没有可清理的重复书签'));
      return;
    }
    askConfirm(
      t('清理 {v0} 条重复书签？执行前会自动创建恢复点。', { v0: toDelete.length }),
      () => {
        void (async () => {
          await snapshotBeforeChange('清理重复书签前');
          const controller = new AbortController();
          const opIds: string[] = [];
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
          opIds.push(...res.results.filter((x): x is string => typeof x === 'string'));
          if (!res.cancelled) {
            for (const g of groups) {
              const keep = pickKeep(g.bookmarks, visits);
              const longest = g.bookmarks.reduce((best, b) => ((b.title?.length ?? 0) > (best.title?.length ?? 0) ? b : best), keep);
              if (longest.id !== keep.id) {
                const rec = await updateBookmarkWithRecord(keep, { title: longest.title });
                await pushOp(rec);
                opIds.push(rec.id);
              }
            }
          }
          await pushAudit({ at: Date.now(), action: 'delete', count: res.processed, summary: t('清理重复：删除 {v0} 条', { v0: res.processed }) });
          setBatch(null);
          await reload();
          pushToast(
            res.cancelled
              ? t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: toDelete.length })
              : tn(res.processed, '已清理 {v0} 条重复书签'),
            opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
            t('已自动创建恢复点，可在「备份与恢复」还原'),
          );
        })();
      },
      true,
      {
        bullets: [t('删除 {v0} 条重复书签，每组保留 1 条', { v0: toDelete.length }), t('执行前自动创建恢复点，可撤销')],
        sample: toDelete.slice(0, 3).map((b) => b.title || b.url),
      },
    );
  };

  const cleanFoldersInline = () => {
    const empty = findEmptyFolders(index);
    const singles = findSingleBookmarkFolders(index);
    if (empty.length + singles.length === 0) {
      pushToast(t('没有需要整理的文件夹'));
      return;
    }
    askConfirm(
      t('清理 {v0} 个空文件夹、合并 {v1} 个单条书签文件夹？执行前会自动创建恢复点。', { v0: empty.length, v1: singles.length }),
      () => {
        void (async () => {
          await snapshotBeforeChange('清理文件夹前');
          const controller = new AbortController();
          const opIds: string[] = [];
          const total = singles.length + empty.length;
          setBatch({ label: t('正在清理文件夹'), done: 0, total: Math.max(1, total), controller });
          let moved = 0;
          if (singles.length > 0) {
            const res = await runBatch(singles, {
              concurrency: 1,
              signal: controller.signal,
              onProgress: (done) => setBatch({ label: t('正在合并单条文件夹'), done, total: Math.max(1, total), controller }),
              worker: async (f) => {
                const bm = index.bookmarks.find((b) => b.folderId === f.id);
                if (!bm) return null;
                const rec = await moveBookmarksWithRecord([bm], f.parentId);
                await pushOp(rec);
                moved++;
                return rec.id;
              },
            });
            reportBatchFailures(res.failed, res.processed, pushToast);
            opIds.push(...res.results.filter((x): x is string => typeof x === 'string'));
            if (res.cancelled) {
              setBatch(null);
              await reload();
              pushToast(
                t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: total }),
                opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
                t('已自动创建恢复点，可在「备份与恢复」还原'),
              );
              return;
            }
            await reload();
          }
          const afterIndex = useAppStore.getState().index;
          const ids = new Set([...empty.map((f) => f.id), ...singles.map((f) => f.id)]);
          const toDelete = findEmptyFolders(afterIndex).filter((f) => ids.has(f.id));
          let deleted = 0;
          if (toDelete.length > 0) {
            setBatch({ label: t('正在删除空文件夹'), done: singles.length, total: total, controller });
            const res = await deleteFolderTreesWithRecord(afterIndex, toDelete.map((f) => f.id));
            for (const rec of res.records) {
              await pushOp(rec);
              opIds.push(rec.id);
            }
            deleted = res.deleted;
          }
          await pushAudit({ at: Date.now(), action: 'merge-folders', count: moved + deleted, summary: t('整理文件夹：移动 {v0} 条书签、清理 {v1} 个空文件夹', { v0: moved, v1: deleted }) });
          setBatch(null);
          await reload();
          pushToast(
            t('已移动 {v0} 条书签，清理 {v1} 个空文件夹', { v0: moved, v1: deleted }),
            opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
            t('已自动创建恢复点，可在「备份与恢复」还原'),
          );
        })();
      },
      true,
      {
        bullets: [t('删除 {v0} 个空文件夹', { v0: empty.length }), t('合并 {v0} 个单条书签文件夹', { v0: singles.length }), t('执行前自动创建恢复点，可撤销')],
        sample: [...empty, ...singles].slice(0, 3).map((f) => f.path),
      },
    );
  };

  const cleanBarInline = () => {
    const barRoot = barRootFolder(index);
    if (!barRoot) return;
    const other = index.folders.find((f) => f.depth === 0 && f.id !== barRoot.id);
    if (!other) {
      pushToast(t('找不到其他书签目录'));
      return;
    }
    const list = index.bookmarks.filter((b) => b.folderId === barRoot.id);
    if (list.length === 0) {
      pushToast(t('书签栏顶层没有散落书签'));
      return;
    }
    askConfirm(
      t('把书签栏顶层的 {v0} 条书签移到「{v1}」？执行前会自动创建恢复点。', { v0: list.length, v1: other.title }),
      () => {
        void (async () => {
          await snapshotBeforeChange('批量收起前');
          const rec = await moveBookmarksWithRecord(list, other.id);
          await pushOp(rec);
          await pushAudit({ at: Date.now(), action: 'move', count: list.length, summary: rec.summary });
          await reload();
          pushToast(tn(list.length, '已收起 {v0} 条书签'), { label: t('撤销'), run: () => void undo(rec.id) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
        })();
      },
      false,
      {
        bullets: [t('移到「{v0}」', { v0: other.title }), t('执行前自动创建恢复点，可撤销')],
        sample: list.slice(0, 3).map((b) => b.title || b.url),
      },
    );
  };

  const noBookmarks = data.ov.bookmarkCount === 0;
  const nextStep = useMemo(() => (noBookmarks ? null : pickNextStep(index, meta)), [noBookmarks, index, meta, getLang()]);
  const runNextStep = () => {
    if (!nextStep) return;
    if (nextStep.action === 'scan') {
      void startFullScan();
      return;
    }
    if (nextStep.focus) {
      const f: FocusTarget = { ...nextStep.focus, nonce: Date.now() } as FocusTarget;
      setFocus(f);
    }
    setRoute(nextStep.route);
  };
  const nextActionLabel = nextStep?.action === 'scan' ? t('开始扫描') : nextStep?.action === 'archive-bar' ? t('批量收起') : t('去处理');

  const focusStep = (step: (typeof steps)[number]) => {
    if (step.id === 'bar') {
      setFocus({ kind: 'folder', id: '__bar__', nonce: Date.now() });
    } else if (step.id === 'duplicates') {
      const g = groupDuplicates(index, meta)[0];
      if (g) setFocus({ kind: 'dup-group', key: g.key, nonce: Date.now() });
    } else if (step.id === 'folders') {
      const f = findEmptyFolders(index)[0] ?? findSingleBookmarkFolders(index)[0];
      if (f) setFocus({ kind: 'folder', id: f.id, nonce: Date.now() });
    } else if (step.id === 'deep') {
      setFocus({ kind: 'folder', id: '__deep__', nonce: Date.now() });
    } else if (step.id === 'tags') {
      setFocus({ kind: 'tag', id: '__all__', nonce: Date.now() });
    } else if (step.id === 'scan') {
      const group = data.broken > 0 ? 'dead' : data.redirected > 0 ? 'redirected' : data.needsReview > 0 ? 'needs-review' : null;
      if (group) setFocus({ kind: 'scan-group', group, nonce: Date.now() });
    }
  };

  const runStep = (step: (typeof steps)[number]) => {
    if (step.canRunInline) {
      if (step.id === 'duplicates') cleanDuplicatesInline();
      else if (step.id === 'folders') cleanFoldersInline();
      else if (step.id === 'bar') cleanBarInline();
      return;
    }
    focusStep(step);
    setRoute(step.route);
  };

  useEffect(() => {
    if (!loaded || noBookmarks || data.ov.score !== 100 || settings.ui.perfect100) return;
    void updateSettings((cur) => ({ ...cur, ui: { ...cur.ui, perfect100: true } }));
    setCelebrate(true);
    pushToast(t('整理度 100 分，解锁「完美出笼」成就'));
    const timer = window.setTimeout(() => setCelebrate(false), 1800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, noBookmarks, data.ov.score, settings.ui.perfect100]);

  return (
    <div className="page">
      <PageHeader
        title={t('书签总览')}
        subtitle={
          data.ov.bookmarkCount === 0
            ? t('还没有读取到书签，先导入书签备份吧。')
            : totalPending === 0
              ? t('本地整理，状态良好。')
              : tn(totalPending, '本地整理，还有 {v0} 项待处理。')
        }
      >
        {data.ov.bookmarkCount === 0 && (
          <>
            {import.meta.env.DEV && (
              <button
                type="button"
                className="btn"
                disabled={demoBusy}
                onClick={() => {
                  askConfirm(t('在书签栏下新建「包子示例」文件夹并放入 8 条示例书签？可随时删除。'), () => {
                    void (async () => {
                      setDemoBusy(true);
                      try {
                        const barId = await firstRootFolderId();
                        const folderId = await createFolder(barId, t('包子示例'));
                        const samples: [string, string][] = [
                          ['GitHub', 'https://github.com/'],
                          [t('GitHub 重复'), 'https://www.github.com/'],
                          ['MDN Web Docs', 'https://developer.mozilla.org/zh-CN/'],
                          [t('React 文档'), 'https://react.dev/'],
                          [t('Vite 文档'), 'https://vite.dev/'],
                          [t('Rust 官网'), 'https://www.rust-lang.org/'],
                          [t('示例失效页'), 'https://example.com/not-found'],
                          [t('旧博客'), 'https://example.org/blog/?utm_source=test'],
                        ];
                        for (const [title, url] of samples) await createBookmark(folderId, title, url);
                        await reload();
                        pushToast(t('已加载示例数据，可以开始体验扫描与整理'));
                      } finally {
                        setDemoBusy(false);
                      }
                    })();
                  });
                }}
              >
                {t('加载示例数据')}</button>
            )}
            <button type="button" className="btn" onClick={() => setRoute('transfer')}>
              {t('导入书签备份')}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setRoute('guide')}>
              {t('先看看使用指南')}</button>
          </>
        )}
        {data.ov.bookmarkCount > 0 && data.dup + data.empty + data.redirected > 0 && (
          <button type="button" className="btn" onClick={safeClean}>
            {t('安全清理')}</button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => void startFullScan()}>
          <Play size={14} strokeWidth={1.75} aria-hidden />
          {t('开始扫描')}</button>
      </PageHeader>

      {batch && (
        <BatchProgress
          done={batch.done}
          total={batch.total}
          label={batch.label}
          onCancel={() => batch.controller.abort()}
        />
      )}

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        {!noBookmarks && (
          <section className="card">
            <div className="card-body flex flex-wrap items-center gap-3">
              {nextStep ? (
                <>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-[var(--text-3)]">{t('下一步')}</div>
                    <div className="text-sm font-semibold">
                      {nextStep.label}（{tn(nextStep.count, '{v0} 条')}）</div>
                    <div className="text-xs text-[var(--text-3)]">{nextStep.reason}</div>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm shrink-0" onClick={runNextStep}>
                    {nextActionLabel}</button>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 text-sm">{t('已整理干净，没有待处理项')}</span>
                  <button
                    type="button"
                    className="btn btn-sm shrink-0"
                    onClick={() => downloadText(t('包子书签报告.md'), buildMarkdownReport({ index, meta }), 'text/markdown')}
                  >
                    {t('导出整理报告')}</button>
                </>
              )}
            </div>
          </section>
        )}

        {lastRun && (
          <section className="card">
            <div className="card-body flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs text-[var(--text-3)]">{t('本次整理')}</div>
                <div className="text-sm font-semibold">
                  {t('本次：清理 {v0} 条 / 整理度 {v1}（更新 {v2} 条 · 空文件夹 -{v3} · {v4} → {v5}）', {
                    v0: lastRun.deleted,
                    v1: `${lastRun.scoreAfter - lastRun.scoreBefore >= 0 ? '+' : ''}${lastRun.scoreAfter - lastRun.scoreBefore}`,
                    v2: lastRun.updated,
                    v3: lastRun.folders,
                    v4: lastRun.scoreBefore,
                    v5: lastRun.scoreAfter,
                  })}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm shrink-0"
                onClick={() => downloadText(t('包子书签报告.md'), buildMarkdownReport({ index, meta }), 'text/markdown')}
              >
                {t('导出报告')}</button>
              <button
                type="button"
                className="icon-btn shrink-0"
                aria-label={t('关闭摘要')}
                title={t('关闭摘要')}
                onClick={() => setLastRun(null)}
              >
                ×
              </button>
            </div>
          </section>
        )}

        {data.ov.bookmarkCount > 0 && (
          <section className="card">
            <div className="card-head">
              <h2 className="text-[15px] font-semibold">{t('整理向导')}</h2>
              <span className="text-xs text-[var(--text-3)]">{t('按顺序完成，0 条即完成')}</span>
            </div>
            <div className="card-body">
              <div className="flex flex-col gap-1.5">
                {steps.map((s, i) => (
                  <div
                    key={s.id}
                    className={`panel flex flex-wrap items-center gap-2 px-3 py-2 ${s.done ? 'opacity-70' : ''}`}
                  >
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums"
                      style={{ background: s.done ? 'var(--ok)' : 'var(--accent-soft)', color: s.done ? '#fff' : 'var(--accent-ink)' }}
                    >
                      {s.done ? '✓' : i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        <span>{s.title}</span>
                        {s.done ? (
                          <span className="badge badge-ok">{t('已完成')}</span>
                        ) : (
                          <span className="badge">{tn(s.count, '{v0} 条')}</span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-3)]">{s.reason}</div>
                    </div>
                    {!s.done && (
                      <button
                        type="button"
                        className={`btn btn-sm shrink-0 ${s.canRunInline ? 'btn-primary' : ''}`}
                        disabled={!!batch}
                        onClick={() => runStep(s)}
                      >
                        {s.canRunInline ? t('立即处理') : t('去处理')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="stat-tile">
            <Activity size={46} strokeWidth={1.25} className="watermark" aria-hidden />
            <div className="label flex flex-wrap items-center gap-2">
              <span>{t('整理度')}</span>
              {settings.ui.perfect100 && (
                <span className="badge badge-ok" title={t('整理度达到 100 分解锁')}>
                  <Award size={12} aria-hidden />
                  {t('完美出笼')}</span>
              )}
            </div>
            <div
              className="value"
              style={{
                color: !noBookmarks && data.ov.score === 100 ? 'var(--ok)' : undefined,
                transform: celebrate ? 'scale(1.06)' : undefined,
                transition: 'transform 0.4s ease',
              }}
            >
              {noBookmarks ? '--' : data.ov.score}
              {!noBookmarks && <span className="ml-1.5 text-sm font-normal text-[var(--text-3)]">/ 100 · {scoreLabel}</span>}
            </div>
            <div className="progress mt-4">
              <span style={{ width: `${noBookmarks ? 0 : data.ov.score}%`, background: scoreColor }} />
            </div>
            <div className="footer text-xs text-[var(--text-3)]">
              <span>{t('失效 {v0}', { v0: data.broken })}</span>
              <span>{t('重复 {v0}', { v0: data.dup })}</span>
              <span>{t('空文件夹 {v0}', { v0: data.empty })}</span>
              <span>{t('未归类 {v0}', { v0: data.ov.unclassified })}</span>
            </div>
          </div>
          <div className="stat-tile">
            <Bookmark size={46} strokeWidth={1.25} className="watermark" aria-hidden />
            <div className="label">{t('书签总数')}</div>
            <div className="value">{data.ov.bookmarkCount}</div>
            <div className="footer text-xs text-[var(--text-3)]">{t('{v0} 个文件夹', { v0: data.ov.folderCount })}</div>
          </div>
          <div className="stat-tile">
            <FolderTree size={46} strokeWidth={1.25} className="watermark" aria-hidden />
            <div className="label">{t('书签栏顶层')}</div>
            <div className="value">{data.barCount}</div>
            <div className="footer text-xs text-[var(--text-3)]">
              <span>{tn(data.barCount, '{v0} 条')}</span>
              <span className={`badge ${data.polluted ? 'badge-accent' : 'badge-ok'}`}>
                {data.polluted ? t('偏多（建议不超过 {v0} 条）', { v0: BAR_LIMIT }) : t('清爽')}
              </span>
            </div>
          </div>
        </div>

        <section className="card">
          <div className="card-head">
            <h2 className="text-[15px] font-semibold">{t('需要处理')}</h2>
          </div>
          <div className="card-body">
            {totalPending === 0 ? (
              <div className="health-banner">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldCheck size={18} strokeWidth={1.75} aria-hidden />
                  {t('当前没有需要处理的书签')}</span>
                <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  <span>{t('失效 0')}</span>
                  <span>{t('重复 0')}</span>
                  <span>{t('空文件夹 0')}</span>
                  <span>{t('未归类 0')}</span>
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {items.map((it, i) => {
                  const Icon = it.icon;
                  const done = it.count === 0;
                  const spanLast = items.length % 2 === 1 && i === items.length - 1;
                  return (
                    <button
                      key={it.key}
                      type="button"
                      onClick={() => setRoute(it.route)}
                      className={`todo-item group ${spanLast ? 'sm:col-span-2' : ''}`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
                          style={{
                            background: done ? 'var(--card)' : 'var(--accent-soft)',
                            color: done ? 'var(--text-3)' : 'var(--accent-ink)',
                          }}
                        >
                          <Icon size={17} strokeWidth={1.75} aria-hidden />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">{it.label}</span>
                          <span className="block text-xs text-[var(--text-3)]">{it.hint}</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {done ? (
                          <span className="badge">{t('0 项')}</span>
                        ) : (
                          <>
                            <span className="text-sm font-bold tabular-nums" style={{ color: 'var(--accent-ink)' }}>
                              {it.count}
                            </span>
                            <ArrowRight
                              size={14}
                              strokeWidth={1.75}
                              className="text-[var(--text-3)] opacity-0 transition-opacity group-hover:opacity-100"
                              aria-hidden
                            />
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {!noBookmarks && (
          <section className="card">
            <div className="card-body !py-3">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-3)]">
                  <span className="text-sm font-semibold text-[var(--text)]">{t('扣分明细')}</span>
                  <span>{t('共扣 {v0} 分', { v0: 100 - data.ov.score })}</span>
                </summary>
                <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: t('失效链接'), count: data.broken, unit: t('条'), weight: 3 },
                    { label: t('重复书签'), count: data.dup, unit: t('条'), weight: 2 },
                    { label: t('空文件夹'), count: data.empty, unit: t('个'), weight: 1 },
                    { label: t('未归类'), count: data.ov.unclassified, unit: t('条'), weight: 1 },
                  ].map((it) => (
                    <div key={it.label} className="panel flex items-center justify-between px-3 py-2">
                      <span className="text-[var(--text-2)]">{it.label}</span>
                      <span className="tabular-nums text-[var(--text-3)]">
                        {it.count} {it.unit} × {it.weight} = <b className="text-[var(--text)]">-{it.count * it.weight}</b>
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          </section>
        )}

        {data.unscanned > 0 && (
          <button type="button" onClick={() => setRoute('scan')} className="card text-left transition-colors hover:bg-[var(--sub)]">
            <div className="card-body">
              <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-3)]">
                <span className="flex items-center gap-2">
                  <Play size={13} strokeWidth={1.75} aria-hidden />
                  {t('已扫描 {v0}/{v1} 条，还有 {v2} 条没扫描', { v0: data.ov.bookmarkCount - data.unscanned, v1: data.ov.bookmarkCount, v2: data.unscanned })}</span>
                <span>{t('去扫描 →')}</span>
              </div>
              <div className="progress">
                <span style={{ width: `${scannedPct}%` }} />
              </div>
            </div>
          </button>
        )}

      </ThreeState>
    </div>
  );
}
