import { useMemo } from 'react';
import { ArrowRight, CircleAlert, Copy, FolderMinus, Inbox } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { deriveOverview } from '../../core/overview';
import { groupDuplicates } from '../../core/dedupe';
import { findEmptyFolders } from '../../core/folder';
import { barTopLevelCount, isBarPolluted, BAR_LIMIT } from '../../core/pollute';
import { ThreeState } from '../components/ThreeState';

export function Overview() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const setRoute = useUiStore((s) => s.setRoute);
  const pushToast = useUiStore((s) => s.pushToast);
  const trend = useAppStore((s) => s.trend);
  const addTrend = useAppStore((s) => s.addTrend);
  const loaded = useAppStore((s) => s.loaded);

  const data = useMemo(() => {
    const broken = index.bookmarks.filter((b) => meta[b.urlKey]?.check?.status === 'dead').length;
    const dup = groupDuplicates(index).reduce((sum, g) => sum + g.bookmarks.length - 1, 0);
    const empty = findEmptyFolders(index).length;
    const ov = deriveOverview(index, meta, { broken, dup, emptyFolders: empty });
    const barCount = barTopLevelCount(index);
    const polluted = isBarPolluted(index);
    return { ov, broken, dup, empty, barCount, polluted };
  }, [index, meta]);

  const items = [
    { key: 'broken', label: '失效链接', count: data.broken, icon: CircleAlert, route: 'scan' as const },
    { key: 'dup', label: '重复书签', count: data.dup, icon: Copy, route: 'duplicates' as const },
    { key: 'empty', label: '空文件夹', count: data.empty, icon: FolderMinus, route: 'folders' as const },
    { key: 'unclassified', label: '未归类', count: data.ov.unclassified, icon: Inbox, route: 'tags' as const },
  ];

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-4 text-xl font-bold">总览</h1>
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="card p-5">
            <div className="text-xs text-[var(--muted)]">整理度</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-4xl font-bold" style={{ color: data.ov.score >= 80 ? 'var(--ok)' : data.ov.score >= 50 ? 'var(--warn)' : 'var(--seal)' }}>
                {data.ov.score}
              </span>
              <span className="text-sm text-[var(--muted)]">/ 100</span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--paper-2)' }}>
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${data.ov.score}%`, background: data.ov.score >= 80 ? 'var(--ok)' : data.ov.score >= 50 ? 'var(--warn)' : 'var(--seal)' }}
              />
            </div>
            <div className="mt-2 text-xs text-[var(--muted)]">扣分：失效 −3 · 重复 −2 · 空文件夹 −1 · 未归类 −1</div>
          </div>
          <div className="card p-5">
            <div className="text-xs text-[var(--muted)]">书签总数</div>
            <div className="mt-1 text-3xl font-bold">{data.ov.bookmarkCount}</div>
            <div className="mt-2 text-xs text-[var(--muted)]">文件夹 {data.ov.folderCount} 个</div>
          </div>
          <div className="card p-5">
            <div className="text-xs text-[var(--muted)]">书签栏顶层</div>
            <div className="mt-1 text-3xl font-bold" style={{ color: data.polluted ? 'var(--seal)' : 'var(--ink)' }}>
              {data.barCount}
            </div>
            <div className="mt-2 text-xs text-[var(--muted)]">
              {data.polluted ? `超过 ${BAR_LIMIT} 条，去「文件夹」里批量归档` : `上限建议 ${BAR_LIMIT} 条，目前还算清爽`}
            </div>
          </div>
        </div>

        <h2 className="mb-2 mt-6 text-sm font-semibold text-[var(--ink-soft)]">需要处理</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <button
                key={it.key}
                onClick={() => setRoute(it.route)}
                className="card flex items-center justify-between px-4 py-3 text-left hover:bg-[var(--paper-2)]"
              >
                <span className="flex items-center gap-2 text-sm">
                  <Icon size={16} style={{ color: it.count > 0 ? 'var(--seal)' : 'var(--muted)' }} />
                  {it.label}
                </span>
                <span className="flex items-center gap-1 text-sm font-semibold" style={{ color: it.count > 0 ? 'var(--seal)' : 'var(--ok)' }}>
                  {it.count}
                  <ArrowRight size={14} />
                </span>
              </button>
            );
          })}
        </div>
      </ThreeState>

      {loaded && (
        <div className="card mt-6 p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">整理度趋势</h2>
            <button
              className="btn"
              onClick={() => void addTrend(data.ov.score, data.ov.bookmarkCount).then(() => pushToast('已记录今日整理度'))}
            >
              记录今日
            </button>
          </div>
          {trend.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">还没有记录。每天记一次，能看到整理有没有变好。</p>
          ) : (
            <div className="flex items-end gap-1.5" style={{ height: 60 }}>
              {trend.map((p) => (
                <div key={p.at} className="flex-1" title={`${new Date(p.at).toLocaleDateString('zh-CN')} · ${p.score} 分`}>
                  <div
                    className="w-full rounded-t"
                    style={{ height: Math.max(4, (p.score / 100) * 56), background: 'var(--amber)' }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
