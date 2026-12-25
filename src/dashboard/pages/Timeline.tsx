import { getLang, t, tn } from '../../core/i18n';
import { useMemo, useState } from 'react';
import { History, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';
import { EmptyState } from '../components/EmptyState';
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
import { TabStrip } from '../components/TabStrip';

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
  const undo = useAppStore((s) => s.undo);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const setRoute = useUiStore((s) => s.setRoute);
  const [tab, setTab] = useState<'timeline' | 'habits' | 'dormant'>('timeline');
  const [dormantBucket, setDormantBucket] = useState('never');
  const [hasHistory, setHasHistory] = useState<boolean | null>(null);
  const [historyProgress, setHistoryProgress] = useState<{ done: number; total: number } | null>(null);
  useNavProgress('timeline', historyProgress);

  const groups = useMemo(() => groupTimeline(index), [index, getLang()]);
  const habits = useMemo(() => computeHabits(index, visits), [index, visits, getLang()]);
  const dormant = useMemo(() => findDormant(index, visits), [index, visits]);
  const dormantBuckets = useMemo(() => {
    const now = Date.now();
    return [
      { key: 'never', label: t('从没打开过'), items: dormant.neverVisited },
      { key: '1m', label: t('1 个月没打开'), items: findStaleBookmarks(index, lastVisit, now, 30) },
      { key: '3m', label: t('3 个月没打开'), items: findStaleBookmarks(index, lastVisit, now, 90) },
      { key: '6m', label: t('半年没打开'), items: findStaleBookmarks(index, lastVisit, now, 180) },
      { key: '1y', label: t('1 年没打开'), items: findStaleBookmarks(index, lastVisit, now, 365) },
      { key: '3y', label: t('3 年没打开'), items: findStaleBookmarks(index, lastVisit, now, 1095) },
    ];
  }, [index, lastVisit, dormant, getLang()]);
  const currentBucket = dormantBuckets.find((b) => b.key === dormantBucket) ?? dormantBuckets[0];

  const loadHistory = async () => {
    const ok = await requestHistoryPermission();
    setHasHistory(ok);
    if (!ok) {
      pushToast(t('没拿到历史记录权限，看不到访问次数'));
      return;
    }
    const urls = index.bookmarks.map((b) => b.url);
    setHistoryProgress({ done: 0, total: Math.max(1, new Set(urls).size) });
    try {
      const raw = await collectVisits(urls, (done, total) => setHistoryProgress({ done, total }));
      const mapped = mapVisitsToBookmarks(index.bookmarks, raw.visits, raw.lastVisit);
      setVisits(mapped.visits, mapped.lastVisit);
      pushToast(t('已读取访问记录'));
    } finally {
      setHistoryProgress(null);
    }
  };

  const deleteDormant = (ids: string[]) => {
    const idSet = new Set(ids);
    const targets = index.bookmarks.filter((b) => idSet.has(b.id));
    if (targets.length === 0) return;
    askConfirm(t('删除 {v0} 条很久没打开的书签？删除后可以在「备份与恢复」里撤销。', { v0: targets.length }), () => {
      void (async () => {
        await snapshotBeforeChange();
        const rec = await deleteBookmarksWithRecord(targets);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: targets.length, summary: t('删除很久没打开的书签：{v0}', { v0: rec.summary }) });
        await reload();
        pushToast(tn(targets.length, '已删除 {v0} 条'), { label: t('撤销'), run: () => void undo(rec.id) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
      })();
    }, true);
  };

  return (
    <div className="page">
      <PageHeader title={t('时间线')} subtitle={t('回顾收藏记录，找出很久没打开的书签')}>
        <TabStrip label={t('视图切换')}>
          {(['timeline', 'habits', 'dormant'] as const).map((view) => (
            <button key={view} type="button" role="tab" aria-selected={tab === view} onClick={() => setTab(view)}>
              {view === 'timeline' ? t('收藏时间线') : view === 'habits' ? t('我的收藏习惯') : t('很久没打开')}
            </button>
          ))}
        </TabStrip>
      </PageHeader>

      {historyProgress && (
        <div className="card">
          <div className="card-body">
            <div className="mb-2 flex justify-between text-xs text-[var(--text-3)]">
              <span>{t('正在读取访问记录 {v0} / {v1}', { v0: historyProgress.done, v1: historyProgress.total })}</span>
              <span>{Math.round((historyProgress.done / historyProgress.total) * 100)}%</span>
            </div>
            <ProgressBar percent={Math.round((historyProgress.done / historyProgress.total) * 100)} />
          </div>
        </div>
      )}
      <ThreeState
        loading={loading}
        error={error}
        empty={index.bookmarks.length === 0}
        emptyText={t('还没有书签')}
        emptyAction={
          <button type="button" className="btn btn-sm" onClick={() => setRoute('overview')}>
            {t('去总览')}
          </button>
        }
        onRetry={() => void reload()}
      >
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
                  {g.bookmarks.length > 20 && <div className="text-xs text-[var(--text-3)]">{t('其余 {v0} 条未显示', { v0: g.bookmarks.length - 20 })}</div>}
                </div>
              </Section>
            ))}
          </div>
        )}

        {tab === 'habits' && (
          <>
            <div className="flex justify-end">
              <button type="button" className="btn btn-sm" onClick={() => void loadHistory()}>
                {hasHistory ? t('重新读取') : t('读取访问记录')}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="stat-tile">
                <div className="label">{t('收藏后没打开过')}</div>
                <div className="value">{historyLoaded ? habits.neverVisited : '—'}</div>
              </div>
              <div className="stat-tile">
                <div className="label">{t('打开过的比例')}</div>
                <div className="value">{historyLoaded ? `${habits.readRatio}%` : '—'}</div>
              </div>
              <div className="stat-tile">
                <div className="label">{t('收藏最多的网站')}</div>
                <div className="mt-1 truncate text-lg font-bold">{habits.topDomains[0]?.domain ?? '—'}</div>
              </div>
            </div>
            <Section title={t('每月新增书签')}>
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
            <Section title={t('收藏最多的 10 个网站')}>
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
                {hasHistory || historyLoaded ? t('重新读取访问记录') : t('读取访问记录')}
              </button>
            </div>
            {!historyLoaded ? (
              <EmptyState icon={History} title={t('还没有读取访问记录')} action={{ label: t('读取访问记录'), onClick: () => void loadHistory() }} />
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
                  title={t('{v0} {v1} 条', { v0: currentBucket.label, v1: currentBucket.items.length })}
                  action={
                    currentBucket.items.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => deleteDormant(currentBucket.items.map((b) => b.id))}
                      >
                        {t('删除这 {v0} 条', { v0: currentBucket.items.length })}</button>
                    )
                  }
                >
                  {currentBucket.items.length === 0 ? (
                    <p className="text-sm text-[var(--text-3)]">{t('这个范围里没有书签')}</p>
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
                                title={t('删除这条书签')}
                                aria-label={t('删除 {v0}', { v0: b.title || b.url })}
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
                          {t('仅显示前 100 条，共 {v0} 条；删除按钮会处理全部。', { v0: currentBucket.items.length })}</p>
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
