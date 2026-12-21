import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { groupTimeline } from '../../core/timeline';
import { computeHabits } from '../../core/habits';
import { findDormant, findStaleBookmarks } from '../../core/dormant';
import { requestHistoryPermission } from '../lib/permissions';
import { collectVisits, mapVisitsToBookmarks } from '../lib/history';
import { deleteBookmarksWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { ProgressBar } from '../components/Progress';

export function Timeline() {
  const index = useAppStore((s) => s.index);
  const visits = useAppStore((s) => s.visits);
  const lastVisit = useAppStore((s) => s.lastVisit);
  const setVisits = useAppStore((s) => s.setVisits);
  const historyLoaded = useAppStore((s) => s.historyLoaded);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [tab, setTab] = useState<'timeline' | 'habits' | 'dormant'>('timeline');
  const [dormantBucket, setDormantBucket] = useState('never');
  const [hasHistory, setHasHistory] = useState<boolean | null>(null);
  const [historyProgress, setHistoryProgress] = useState<{ done: number; total: number } | null>(null);

  const groups = useMemo(() => groupTimeline(index), [index]);
  const habits = useMemo(() => computeHabits(index, visits), [index, visits]);
  const dormant = useMemo(() => findDormant(index, visits), [index, visits]);
  const dormantBuckets = useMemo(() => {
    const now = Date.now();
    return [
      { key: 'never', label: '从没打开过', items: dormant.neverVisited },
      { key: '1m', label: '1 个月没打开', items: findStaleBookmarks(index, lastVisit, now, 30) },
      { key: '3m', label: '3 个月没打开', items: findStaleBookmarks(index, lastVisit, now, 90) },
      { key: '6m', label: '半年没打开', items: findStaleBookmarks(index, lastVisit, now, 180) },
      { key: '1y', label: '1 年没打开', items: findStaleBookmarks(index, lastVisit, now, 365) },
      { key: '3y', label: '3 年没打开', items: findStaleBookmarks(index, lastVisit, now, 1095) },
    ];
  }, [index, lastVisit, dormant]);
  const currentBucket = dormantBuckets.find((b) => b.key === dormantBucket) ?? dormantBuckets[0];

  const loadHistory = async () => {
    const ok = await requestHistoryPermission();
    setHasHistory(ok);
    if (!ok) {
      pushToast('没拿到历史记录权限，看不到访问次数');
      return;
    }
    const urls = index.bookmarks.map((b) => b.url);
    setHistoryProgress({ done: 0, total: Math.max(1, new Set(urls).size) });
    try {
      const raw = await collectVisits(urls, (done, total) => setHistoryProgress({ done, total }));
      const mapped = mapVisitsToBookmarks(index.bookmarks, raw.visits, raw.lastVisit);
      setVisits(mapped.visits, mapped.lastVisit);
      pushToast('已读取访问记录');
    } finally {
      setHistoryProgress(null);
    }
  };

  const deleteDormant = (ids: string[]) => {
    const targets = index.bookmarks.filter((b) => ids.includes(b.id));
    if (targets.length === 0) return;
    askConfirm(`删除 ${targets.length} 条很久没打开的书签？删除后可以在「恢复与撤销」里撤销。`, () => {
      void (async () => {
        await snapshotBeforeChange();
        const rec = await deleteBookmarksWithRecord(targets);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: targets.length, summary: `删除很久没打开的书签：${rec.summary}` });
        await reload();
        pushToast(`已删除 ${targets.length} 条`);
      })();
    }, true);
  };

  return (
    <div className="page">
      <PageHeader title="时间线" subtitle="回顾收藏记录，找出很久没打开的书签">
        <div className="tab-strip" role="tablist" aria-label="视图切换">
          {(['timeline', 'habits', 'dormant'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {t === 'timeline' ? '收藏时间线' : t === 'habits' ? '我的收藏习惯' : '很久没打开'}
            </button>
          ))}
        </div>
      </PageHeader>

      {historyProgress && (
        <div className="card">
          <div className="card-body">
            <div className="mb-2 flex justify-between text-xs text-[var(--text-3)]">
              <span>正在读取访问记录 {historyProgress.done} / {historyProgress.total}</span>
              <span>{Math.round((historyProgress.done / historyProgress.total) * 100)}%</span>
            </div>
            <ProgressBar percent={Math.round((historyProgress.done / historyProgress.total) * 100)} />
          </div>
        </div>
      )}
      <ThreeState loading={loading} error={error} empty={index.bookmarks.length === 0} emptyText="还没有书签" onRetry={() => void reload()}>
        {tab === 'timeline' && groups.length > 0 && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {groups.map((g) => (
              <Section key={g.key} title={g.label}>
                <div className="space-y-1">
                  {g.bookmarks.slice(0, 20).map((b) => (
                    <div key={b.id} className="flex items-start gap-3 text-sm">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: 'var(--accent)' }} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <a
                          href={b.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block truncate font-medium hover:text-[var(--accent-ink)] hover:underline"
                        >
                          {b.title || b.url}
                        </a>
                        <div className="truncate text-xs text-[var(--text-3)]" title={b.url}>
                          {b.url}
                        </div>
                      </div>
                      <span className="max-w-[35%] shrink-0 truncate text-xs text-[var(--text-3)]" title={b.folderPath}>
                        {b.folderPath}
                      </span>
                    </div>
                  ))}
                  {g.bookmarks.length > 20 && <div className="text-xs text-[var(--text-3)]">其余 {g.bookmarks.length - 20} 条未显示</div>}
                </div>
              </Section>
            ))}
          </div>
        )}

        {tab === 'habits' && (
          <>
            <div className="flex justify-end">
              <button type="button" className="btn btn-sm" onClick={() => void loadHistory()}>
                {hasHistory ? '重新读取' : '读取访问记录'}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="stat-tile">
                <div className="label">收藏后没打开过</div>
                <div className="value">{historyLoaded ? habits.neverVisited : '—'}</div>
              </div>
              <div className="stat-tile">
                <div className="label">打开过的比例</div>
                <div className="value">{historyLoaded ? `${habits.readRatio}%` : '—'}</div>
              </div>
              <div className="stat-tile">
                <div className="label">收藏最多的网站</div>
                <div className="mt-1 truncate text-lg font-bold">{habits.topDomains[0]?.domain ?? '—'}</div>
              </div>
            </div>
            <Section title="每月新增书签">
              <div className="flex flex-wrap items-end gap-2">
                {habits.byMonth.slice(-24).map((m) => (
                  <div key={m.month} className="flex flex-col items-center">
                    <div
                      className="w-5 rounded-t"
                      style={{ height: Math.max(4, Math.min(84, m.count * 2)), background: 'var(--amber)' }}
                    />
                    <div className="mt-1 text-xs text-[var(--text-3)]">{m.month.slice(2)}</div>
                  </div>
                ))}
              </div>
            </Section>
            <Section title="收藏最多的 10 个网站">
              <div className="panel">
                {habits.topDomains.map((d) => (
                  <div key={d.domain} className="row !py-2">
                    <span className="truncate text-sm">{d.domain}</span>
                    <span className="text-sm tabular-nums text-[var(--text-3)]">{d.count}</span>
                  </div>
                ))}
              </div>
            </Section>
          </>
        )}

        {tab === 'dormant' && (
          <>
            <div className="flex justify-end">
              <button type="button" className="btn btn-sm" onClick={() => void loadHistory()}>
                {hasHistory || historyLoaded ? '重新读取访问记录' : '读取访问记录'}
              </button>
            </div>
            {!historyLoaded ? (
              <div className="empty-state">还没有读取访问记录</div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {dormantBuckets.map((b) => {
                    const active = b.key === currentBucket.key;
                    return (
                      <button
                        key={b.key}
                        type="button"
                        className="stat-tile !p-4 text-left"
                        style={active ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 2px var(--accent-soft)' } : undefined}
                        aria-pressed={active}
                        onClick={() => setDormantBucket(b.key)}
                      >
                        <div className="label">{b.label}</div>
                        <div className="value !text-2xl">{b.items.length}</div>
                      </button>
                    );
                  })}
                </div>
                <Section
                  title={`${currentBucket.label} ${currentBucket.items.length} 条`}
                  action={
                    currentBucket.items.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => deleteDormant(currentBucket.items.map((b) => b.id))}
                      >
                        删除这 {currentBucket.items.length} 条
                      </button>
                    )
                  }
                >
                  {currentBucket.items.length === 0 ? (
                    <p className="text-sm text-[var(--text-3)]">这个范围里没有书签</p>
                  ) : (
                    <>
                      <div className="panel">
                        {currentBucket.items.slice(0, 100).map((b) => (
                          <div key={b.id} className="row !py-2">
                            <div className="min-w-0 flex-1">
                              <a
                                href={b.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block truncate text-sm hover:text-[var(--accent-ink)] hover:underline"
                              >
                                {b.title || b.url}
                              </a>
                              <div className="truncate text-xs text-[var(--text-3)]" title={b.url}>
                                {b.url}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="hidden max-w-40 truncate text-xs text-[var(--text-3)] sm:inline" title={b.folderPath}>
                                {b.folderPath}
                              </span>
                              <button
                                type="button"
                                className="icon-btn !h-7 !w-7 hover:!text-[var(--danger)]"
                                title="删除这条书签"
                                aria-label={`删除 ${b.title || b.url}`}
                                onClick={() => deleteDormant([b.id])}
                              >
                                <Trash2 size={13} role="presentation" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                      {currentBucket.items.length > 100 && (
                        <p className="mt-2 text-xs text-[var(--text-3)]">
                          仅显示前 100 条，共 {currentBucket.items.length} 条；删除按钮会处理全部。
                        </p>
                      )}
                    </>
                  )}
                </Section>
              </>
            )}
          </>
        )}
      </ThreeState>
    </div>
  );
}
