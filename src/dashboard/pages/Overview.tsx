import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, Award, Bookmark, CircleAlert, Copy, FolderMinus, FolderTree, Inbox, Link2, Play, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { computeOverviewData } from '../../core/overview';
import { barTopLevelCount, BAR_LIMIT } from '../../core/pollute';
import { ThreeState } from '../components/ThreeState';
import { createBookmark, createFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { PageHeader } from '../components/PageHeader';
import { groupDuplicates, pickKeep } from '../../core/dedupe';
import { findEmptyFolders } from '../../core/folder';
import { deleteBookmarksWithRecord, deleteFolderTreesWithRecord, updateBookmarkWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';

export function Overview() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const loaded = useAppStore((s) => s.loaded);
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const setRoute = useUiStore((s) => s.setRoute);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const visits = useAppStore((s) => s.visits);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const [demoBusy, setDemoBusy] = useState(false);
  const [celebrate, setCelebrate] = useState(false);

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
    { key: 'broken', label: '失效链接', hint: '打不开的网址', count: data.broken, icon: CircleAlert, route: 'scan' as const },
    { key: 'dup', label: '重复书签', hint: '同一个网址存了多次', count: data.dup, icon: Copy, route: 'duplicates' as const },
    { key: 'empty', label: '空文件夹', hint: '里面没有书签', count: data.empty, icon: FolderMinus, route: 'folders' as const },
    { key: 'unclassified', label: '未归类', hint: '没进子文件夹也没标签', count: data.ov.unclassified, icon: Inbox, route: 'tags' as const },
    { key: 'redirected', label: '网址已搬家', hint: '可换成新地址', count: data.redirected, icon: Link2, route: 'scan' as const },
    { key: 'needsReview', label: '待确认', hint: '可能需要登录或 VPN', count: data.needsReview, icon: ShieldQuestion, route: 'scan' as const },
  ];

  const totalPending = data.broken + data.dup + data.empty + data.ov.unclassified + data.redirected + data.needsReview;
  const allSteps = [
    { label: '扫描失效链接', done: data.unscanned === 0, count: data.unscanned, route: 'scan' as const },
    { label: '清理重复与空文件夹', done: data.dup === 0 && data.empty === 0, count: data.dup + data.empty, route: 'folders' as const },
    { label: '给书签打标签', done: data.ov.unclassified === 0, count: data.ov.unclassified, route: 'tags' as const },
  ];
  const pendingSteps = allSteps.filter((s) => !s.done);
  const scoreColor = data.ov.score >= 80 ? 'var(--ok)' : data.ov.score >= 50 ? 'var(--warn)' : 'var(--danger)';
  const scoreLabel = data.ov.score >= 80 ? '良好' : data.ov.score >= 50 ? '一般' : '较差';
  const scannedPct = data.ov.bookmarkCount > 0 ? Math.round(((data.ov.bookmarkCount - data.unscanned) / data.ov.bookmarkCount) * 100) : 0;

  const safeClean = () => {
    const dupToDelete = groupDuplicates(index).flatMap((g) => {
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
      pushToast('没有可安全清理的项目');
      return;
    }
    askConfirm(
      `安全清理：删除 ${dupToDelete.length} 条重复书签、${empty.length} 个空文件夹，更新 ${redirected.length} 条搬家网址（疑似失效不动）。执行前自动创建恢复点。`,
      () => {
        void (async () => {
          await snapshotBeforeChange('安全清理前');
          let deleted = 0;
          let updated = 0;
          let folders = 0;
          if (dupToDelete.length > 0) {
            const rec = await deleteBookmarksWithRecord(dupToDelete);
            await pushOp(rec);
            deleted = dupToDelete.length;
          }
          for (const b of redirected) {
            const finalUrl = meta[b.urlKey]?.check?.finalUrl;
            if (!finalUrl) continue;
            const rec = await updateBookmarkWithRecord(b, { url: finalUrl });
            await pushOp(rec);
            updated++;
          }
          if (empty.length > 0) {
            const res = await deleteFolderTreesWithRecord(index, empty.map((f) => f.id));
            for (const r of res.records) await pushOp(r);
            folders = res.deleted;
          }
          await pushAudit({ at: Date.now(), action: 'safe-clean', count: deleted + updated + folders, summary: `安全清理：删 ${deleted} 条重复、${folders} 个空文件夹、更新 ${updated} 条网址` });
          await reload();
          pushToast(`安全清理完成：删 ${deleted} 条重复、${folders} 个空文件夹、更新 ${updated} 条网址`);
        })();
      },
      true,
    );
  };
  const noBookmarks = data.ov.bookmarkCount === 0;

  useEffect(() => {
    if (!loaded || noBookmarks || data.ov.score !== 100 || settings.ui.perfect100) return;
    void setSettings({ ...settings, ui: { ...settings.ui, perfect100: true } });
    setCelebrate(true);
    pushToast('整理度 100 分，解锁「完美出笼」成就');
    const timer = window.setTimeout(() => setCelebrate(false), 1800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, noBookmarks, data.ov.score, settings.ui.perfect100]);

  return (
    <div className="page">
      <PageHeader
        title="书签总览"
        subtitle={
          data.ov.bookmarkCount === 0
            ? '还没有读取到书签，先导入书签备份吧。'
            : totalPending === 0
              ? '本地整理，状态良好。'
              : `本地整理，还有 ${totalPending} 项待处理。`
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
                  askConfirm('在书签栏下新建「包子示例」文件夹并放入 8 条示例书签？可随时删除。', () => {
                    void (async () => {
                      setDemoBusy(true);
                      try {
                        const barId = await firstRootFolderId();
                        const folderId = await createFolder(barId, '包子示例');
                        const samples: [string, string][] = [
                          ['GitHub', 'https://github.com/'],
                          ['GitHub 重复', 'https://www.github.com/'],
                          ['MDN Web Docs', 'https://developer.mozilla.org/zh-CN/'],
                          ['React 文档', 'https://react.dev/'],
                          ['Vite 文档', 'https://vite.dev/'],
                          ['Rust 官网', 'https://www.rust-lang.org/'],
                          ['示例失效页', 'https://example.com/not-found'],
                          ['旧博客', 'https://example.org/blog/?utm_source=test'],
                        ];
                        for (const [title, url] of samples) await createBookmark(folderId, title, url);
                        await reload();
                        pushToast('已加载示例数据，可以开始体验扫描与整理');
                      } finally {
                        setDemoBusy(false);
                      }
                    })();
                  });
                }}
              >
                加载示例数据
              </button>
            )}
            <button type="button" className="btn" onClick={() => setRoute('transfer')}>
              导入书签备份
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setRoute('guide')}>
              先看看使用指南
            </button>
          </>
        )}
        {data.ov.bookmarkCount > 0 && data.dup + data.empty + data.redirected > 0 && (
          <button type="button" className="btn" onClick={safeClean}>
            安全清理
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => setRoute('scan')}>
          <Play size={14} strokeWidth={1.75} aria-hidden />
          开始扫描
        </button>
      </PageHeader>

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        {data.ov.bookmarkCount > 0 && pendingSteps.length > 0 && (
          <div className="card">
            <div className="card-body">
              <div className="mini-steps">
                {pendingSteps.map((s, i) => (
                  <span key={s.label} className="flex items-center gap-2">
                    <button type="button" className="mini-step" onClick={() => setRoute(s.route)}>
                      <span className="tabular-nums">{i + 1}</span>
                      {s.label}
                      {s.count > 0 && <span className="tabular-nums text-[var(--text-3)]">{s.count}</span>}
                    </button>
                    {i < pendingSteps.length - 1 && (
                      <ArrowRight size={14} strokeWidth={1.75} className="text-[var(--text-3)]" aria-hidden />
                    )}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="stat-tile">
            <Activity size={46} strokeWidth={1.25} className="watermark" aria-hidden />
            <div className="label flex flex-wrap items-center gap-2">
              <span>整理度</span>
              {settings.ui.perfect100 && (
                <span className="badge badge-ok" title="整理度达到 100 分解锁">
                  <Award size={12} aria-hidden />
                  完美出笼
                </span>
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
            <div className="footer meta-sep text-xs text-[var(--text-3)]">
              <span>失效 {data.broken}</span>
              <span>重复 {data.dup}</span>
              <span>空文件夹 {data.empty}</span>
              <span>未归类 {data.ov.unclassified}</span>
            </div>
          </div>
          <div className="stat-tile">
            <Bookmark size={46} strokeWidth={1.25} className="watermark" aria-hidden />
            <div className="label">书签总数</div>
            <div className="value">{data.ov.bookmarkCount}</div>
            <div className="footer text-xs text-[var(--text-3)]">{data.ov.folderCount} 个文件夹</div>
          </div>
          <div className="stat-tile">
            <FolderTree size={46} strokeWidth={1.25} className="watermark" aria-hidden />
            <div className="label">书签栏顶层</div>
            <div className="value">{data.barCount}</div>
            <div className="footer text-xs text-[var(--text-3)]">
              <span>{data.barCount} 条</span>
              <span className={`badge ${data.polluted ? 'badge-accent' : 'badge-ok'}`}>
                {data.polluted ? `偏多（建议不超过 ${BAR_LIMIT} 条）` : '清爽'}
              </span>
            </div>
          </div>
        </div>

        <section className="card">
          <div className="card-head">
            <h2 className="text-[15px] font-semibold">需要处理</h2>
          </div>
          <div className="card-body">
            {totalPending === 0 ? (
              <div className="health-banner">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldCheck size={18} strokeWidth={1.75} aria-hidden />
                  当前没有需要处理的书签
                </span>
                <span className="meta-sep text-xs">
                  <span>失效 0</span>
                  <span>重复 0</span>
                  <span>空文件夹 0</span>
                  <span>未归类 0</span>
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
                          <span className="badge">0 项</span>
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
                  <span className="text-sm font-semibold text-[var(--text)]">扣分明细</span>
                  <span>共扣 {100 - data.ov.score} 分</span>
                </summary>
                <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: '失效链接', count: data.broken, unit: '条', weight: 3 },
                    { label: '重复书签', count: data.dup, unit: '条', weight: 2 },
                    { label: '空文件夹', count: data.empty, unit: '个', weight: 1 },
                    { label: '未归类', count: data.ov.unclassified, unit: '条', weight: 1 },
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
                  已扫描 {data.ov.bookmarkCount - data.unscanned}/{data.ov.bookmarkCount} 条，还有 {data.unscanned} 条没扫描
                </span>
                <span>去扫描 →</span>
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
