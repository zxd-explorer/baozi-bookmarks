import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { groupTimeline } from '../../core/timeline';
import { computeHabits } from '../../core/habits';
import { findDormant, findStaleBookmarks } from '../../core/dormant';
import { requestHistoryPermission, hasHistoryPermission } from '../lib/permissions';
import { collectVisits, mapVisitsToBookmarks } from '../lib/history';
import { deleteBookmarksWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { BarChart } from '../components/BarChart';
import { ProgressBar } from '../components/Progress';

export function Timeline() {
  const index = useAppStore((s) => s.index);
  const visits = useAppStore((s) => s.visits);
  const lastVisit = useAppStore((s) => s.lastVisit);
  const setVisits = useAppStore((s) => s.setVisits);
  const trend = useAppStore((s) => s.trend);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [tab, setTab] = useState<'timeline' | 'habits' | 'dormant'>('timeline');
  const [hasHistory, setHasHistory] = useState<boolean | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyProgress, setHistoryProgress] = useState<{ done: number; total: number } | null>(null);

  const groups = useMemo(() => groupTimeline(index), [index]);
  const habits = useMemo(() => computeHabits(index, visits), [index, visits]);
  const dormant = useMemo(() => findDormant(index, visits), [index, visits]);
  const stale = useMemo(() => findStaleBookmarks(index, lastVisit), [index, lastVisit]);

  const loadHistory = async () => {
    const ok = (await hasHistoryPermission()) || (await requestHistoryPermission());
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
      setHistoryLoaded(true);
      pushToast('已读取访问记录');
    } finally {
      setHistoryProgress(null);
    }
  };

  const deleteDormant = (ids: string[]) => {
    const targets = index.bookmarks.filter((b) => ids.includes(b.id));
    if (targets.length === 0) return;
    askConfirm(`删除 ${targets.length} 条沉睡书签？删除后可以在「导入导出」里撤销。`, () => {
      void (async () => {
        await snapshotBeforeChange();
        const rec = await deleteBookmarksWithRecord(targets);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: targets.length, summary: `删除沉睡书签：${rec.summary}` });
        await reload();
        pushToast(`已删除 ${targets.length} 条`);
      })();
    }, true);
  };

  return (
    <div className="page">
      <PageHeader title="时间线" subtitle="回顾收藏记录，找出沉睡书签">
        <div className="tab-strip" role="tablist" aria-label="视图切换">
          {(['timeline', 'habits', 'dormant'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {t === 'timeline' ? '收藏时间线' : t === 'habits' ? '习惯统计' : '沉睡书签'}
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
        {tab === 'timeline' && (
          <Section title="整理度趋势">
            {trend.length === 0 ? (
              <p className="text-sm text-[var(--text-3)]">还没有记录，去总览点「记录今天」</p>
            ) : (
              <BarChart
                data={trend.map((p) => ({
                  label: new Date(p.at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }),
                  value: p.score,
                }))}
                unit="分"
                height={160}
              />
            )}
          </Section>
        )}

        {tab === 'timeline' &&
          groups.map((g) => (
            <Section key={g.key} title={g.label}>
              <div className="space-y-1">
                {g.bookmarks.slice(0, 20).map((b) => (
                  <div key={b.id} className="flex items-center gap-3 text-sm">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: 'var(--accent)' }} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{b.title || b.url}</span>
                    <span className="max-w-[40%] shrink-0 truncate text-xs text-[var(--text-3)]" title={b.folderPath}>
                      {b.folderPath}
                    </span>
                  </div>
                ))}
                {g.bookmarks.length > 20 && <div className="text-xs text-[var(--text-3)]">其余 {g.bookmarks.length - 20} 条未显示</div>}
              </div>
            </Section>
          ))}

        {tab === 'habits' && (
          <>
            <div>
              读取访问记录需要额外授权，只用来统计哪些书签打开过，不会上传。
              <button type="button" className="btn btn-sm ml-2" onClick={() => void loadHistory()}>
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
            <div>
              沉睡书签 = 收藏后从没打开过，或超过一年没访问。需要先读取访问记录才能判断。
              <button type="button" className="btn btn-sm ml-2" onClick={() => void loadHistory()}>
                读取访问记录
              </button>
            </div>
            <Section
              title={`从没打开过 ${historyLoaded ? dormant.neverVisited.length : ''} 条`}
              action={
                historyLoaded &&
                dormant.neverVisited.length > 0 && (
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteDormant(dormant.neverVisited.map((b) => b.id))}>
                    全部删除
                  </button>
                )
              }
            >
              {!historyLoaded ? (
                <p className="text-sm text-[var(--text-3)]">先点上面的「读取访问记录」。</p>
              ) : (
                <div className="panel max-h-64 overflow-auto">
                  {dormant.neverVisited.slice(0, 50).map((b) => (
                    <div key={b.id} className="row !py-2">
                      <span className="truncate text-sm">{b.title || b.url}</span>
                      <span className="shrink-0 text-xs text-[var(--text-3)]">{b.folderPath}</span>
                    </div>
                  ))}
                </div>
              )}
            </Section>
            <Section
              title={`一年没访问 ${historyLoaded ? stale.length : ''} 条`}
              action={
                historyLoaded &&
                stale.length > 0 && (
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteDormant(stale.map((b) => b.id))}>
                    全部删除
                  </button>
                )
              }
            >
              {!historyLoaded ? (
                <p className="text-sm text-[var(--text-3)]">先点上面的「读取访问记录」。</p>
              ) : (
                <div className="panel max-h-64 overflow-auto">
                  {stale.slice(0, 50).map((b) => (
                    <div key={b.id} className="row !py-2">
                      <span className="truncate text-sm">{b.title || b.url}</span>
                      <span className="shrink-0 text-xs text-[var(--text-3)]">{b.folderPath}</span>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </>
        )}
      </ThreeState>
    </div>
  );
}
