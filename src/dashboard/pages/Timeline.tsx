import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { groupTimeline } from '../../core/timeline';
import { computeHabits } from '../../core/habits';
import { findDormant, findStaleBookmarks } from '../../core/dormant';
import { requestHistoryPermission, hasHistoryPermission } from '../lib/permissions';
import { collectVisits, mapVisitsToBookmarks } from '../lib/history';
import { deleteBookmarksWithRecord } from '../lib/ops';
import { ThreeState } from '../components/ThreeState';

export function Timeline() {
  const index = useAppStore((s) => s.index);
  const visits = useAppStore((s) => s.visits);
  const lastVisit = useAppStore((s) => s.lastVisit);
  const setVisits = useAppStore((s) => s.setVisits);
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
    const raw = await collectVisits(urls);
    const mapped = mapVisitsToBookmarks(index.bookmarks, raw.visits, raw.lastVisit);
    setVisits(mapped.visits, mapped.lastVisit);
    setHistoryLoaded(true);
    pushToast('已读取访问记录');
  };

  const deleteDormant = (ids: string[]) => {
    const targets = index.bookmarks.filter((b) => ids.includes(b.id));
    if (targets.length === 0) return;
    askConfirm(`删除 ${targets.length} 条沉睡书签？可在操作记录里撤销。`, () => {
      void (async () => {
        const rec = await deleteBookmarksWithRecord(targets);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: targets.length, summary: `删除沉睡书签：${rec.summary}` });
        await reload();
        pushToast(`已删除 ${targets.length} 条`);
      })();
    });
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">时间线与习惯</h1>
        <div className="flex gap-2">
          <div className="flex overflow-hidden rounded-lg border" style={{ borderColor: 'var(--line)' }}>
            {(['timeline', 'habits', 'dormant'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className="px-3 py-1 text-xs"
                style={{ background: tab === t ? 'var(--seal)' : 'var(--card)', color: tab === t ? '#fff' : 'var(--ink-soft)' }}
              >
                {t === 'timeline' ? '收藏时间线' : t === 'habits' ? '习惯统计' : '沉睡书签'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ThreeState loading={loading} error={error} empty={index.bookmarks.length === 0} emptyText="还没有书签" onRetry={() => void reload()}>
        {tab === 'timeline' && (
          <div className="space-y-4">
            {groups.map((g) => (
              <div key={g.key} className="card p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-semibold">{g.label}</span>
                  <span className="text-xs text-[var(--muted)]">{g.bookmarks.length} 条</span>
                </div>
                <div className="space-y-1">
                  {g.bookmarks.slice(0, 20).map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate">{b.title || b.url}</span>
                      <span className="shrink-0 text-xs text-[var(--muted)]">{b.folderPath}</span>
                    </div>
                  ))}
                  {g.bookmarks.length > 20 && <div className="text-xs text-[var(--muted)]">…… 其余 {g.bookmarks.length - 20} 条</div>}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'habits' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[var(--muted)]">读取浏览历史需要额外权限，只用来统计访问次数，不上传。</p>
              <button className="btn" onClick={() => void loadHistory()}>
                {hasHistory ? '重新读取访问记录' : '读取访问记录'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="card p-4">
                <div className="text-xs text-[var(--muted)]">收而不读</div>
                <div className="text-2xl font-bold">{habits.neverVisited}</div>
              </div>
              <div className="card p-4">
                <div className="text-xs text-[var(--muted)]">读过的比例</div>
                <div className="text-2xl font-bold">{habits.readRatio}%</div>
              </div>
              <div className="card p-4">
                <div className="text-xs text-[var(--muted)]">Top 域名</div>
                <div className="truncate text-sm font-semibold">{habits.topDomains[0]?.domain ?? '—'}</div>
              </div>
            </div>
            <div className="card p-4">
              <div className="mb-2 text-sm font-semibold">每月新增</div>
              <div className="flex flex-wrap gap-2">
                {habits.byMonth.slice(-24).map((m) => (
                  <div key={m.month} className="flex flex-col items-center">
                    <div
                      className="w-4 rounded-t"
                      style={{ height: Math.max(4, Math.min(80, m.count * 2)), background: 'var(--amber)' }}
                    />
                    <div className="mt-1 text-[10px] text-[var(--muted)]">{m.month.slice(2)}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="card p-4">
              <div className="mb-2 text-sm font-semibold">Top 域名</div>
              <div className="space-y-1">
                {habits.topDomains.map((d) => (
                  <div key={d.domain} className="flex justify-between text-sm">
                    <span className="truncate">{d.domain}</span>
                    <span className="text-[var(--muted)]">{d.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'dormant' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[var(--muted)]">沉睡书签：收藏后从没打开过，或超过一年没访问。</p>
              <button className="btn" onClick={() => void loadHistory()}>
                读取访问记录
              </button>
            </div>
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold">从没打开过（{historyLoaded ? dormant.neverVisited.length : '—'}）</h2>
                {historyLoaded && dormant.neverVisited.length > 0 && (
                  <button className="btn btn-danger" onClick={() => deleteDormant(dormant.neverVisited.map((b) => b.id))}>
                    全部删除
                  </button>
                )}
              </div>
              {!historyLoaded && <p className="mb-2 text-xs text-[var(--muted)]">先点「读取访问记录」才能判断哪些书签没打开过。</p>}
              <div className="card max-h-64 divide-y overflow-auto" style={{ borderColor: 'var(--line)' }}>
                {(historyLoaded ? dormant.neverVisited : []).slice(0, 50).map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-2 px-4 py-1.5">
                    <span className="truncate text-sm">{b.title || b.url}</span>
                    <span className="shrink-0 text-xs text-[var(--muted)]">{b.folderPath}</span>
                  </div>
                ))}
              </div>
            </section>
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold">一年没访问（{historyLoaded ? stale.length : '—'}）</h2>
                {historyLoaded && stale.length > 0 && (
                  <button className="btn btn-danger" onClick={() => deleteDormant(stale.map((b) => b.id))}>
                    全部删除
                  </button>
                )}
              </div>
              <div className="card max-h-64 divide-y overflow-auto" style={{ borderColor: 'var(--line)' }}>
                {(historyLoaded ? stale : []).slice(0, 50).map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-2 px-4 py-1.5">
                    <span className="truncate text-sm">{b.title || b.url}</span>
                    <span className="shrink-0 text-xs text-[var(--muted)]">{b.folderPath}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </ThreeState>
    </div>
  );
}
