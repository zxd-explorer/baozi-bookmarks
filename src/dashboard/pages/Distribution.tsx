import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { hostOf } from '../../core/url';
import { useUiStore } from '../store/ui';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { BarChart } from '../components/BarChart';

type Dimension = 'domain' | 'folder' | 'tag';
type ViewMode = 'bar' | 'shelf';

export function Distribution() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const [dim, setDim] = useState<Dimension>('domain');
  const [view, setView] = useState<ViewMode>('bar');
  const setRoute = useUiStore((s) => s.setRoute);
  const setBookmarkFilter = useUiStore((s) => s.setBookmarkFilter);

  const data = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of index.bookmarks) {
      let key = '其他';
      if (dim === 'domain') key = hostOf(b.url) || '其他';
      else if (dim === 'folder') key = b.folderPath.split('/')[0] || '根目录';
      else {
        const tags = meta[b.urlKey]?.tags ?? [];
        if (tags.length === 0) key = '无标签';
        else {
          for (const t of tags) map.set(t, (map.get(t) ?? 0) + 1);
          continue;
        }
      }
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
  }, [index, meta, dim]);

  const max = data[0]?.[1] ?? 1;

  const insights = useMemo(() => {
    const total = Math.max(1, index.bookmarks.length);
    const https = index.bookmarks.filter((b) => b.url.startsWith('https://')).length;
    const untagged = index.bookmarks.filter((b) => (meta[b.urlKey]?.tags?.length ?? 0) === 0).length;
    const dead = index.bookmarks.filter((b) => !meta[b.urlKey]?.ignored && meta[b.urlKey]?.check?.status === 'dead').length;
    const years = new Map<string, number>();
    for (const b of index.bookmarks) {
      const y = b.dateAdded ? String(new Date(b.dateAdded).getFullYear()) : '未知';
      years.set(y, (years.get(y) ?? 0) + 1);
    }
    const byYear = [...years.entries()].filter(([y]) => y !== '未知').sort(([a], [b]) => a.localeCompare(b));
    return {
      https: Math.round((https / total) * 100),
      untagged: Math.round((untagged / total) * 100),
      dead: Math.round((dead / total) * 100),
      byYear,
      maxYear: Math.max(1, ...byYear.map(([, n]) => n)),
    };
  }, [index, meta]);

  return (
    <div className="page">
      <PageHeader title="分布" subtitle="书签都集中在哪些网站、目录和标签">
        <div className="flex flex-wrap items-center gap-4">
          <div className="tab-strip" role="tablist" aria-label="统计维度">
            {(['domain', 'folder', 'tag'] as const).map((d) => (
              <button key={d} type="button" role="tab" aria-selected={dim === d} onClick={() => setDim(d)}>
                {d === 'domain' ? '按网站' : d === 'folder' ? '按目录' : '按标签'}
              </button>
            ))}
          </div>
          <div className="tab-strip" role="tablist" aria-label="显示方式">
            {(['bar', 'shelf'] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>
                {v === 'bar' ? '列表' : '方块'}
              </button>
            ))}
          </div>
        </div>
      </PageHeader>

      <ThreeState loading={loading} error={error} empty={data.length === 0} emptyText="没有可以统计的书签" onRetry={() => void reload()}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Section title="排行前 20">
          {view === 'bar' ? (
            <div className="space-y-2">
              {data.map(([key, count]) => {
                const pct = Math.round((count / Math.max(1, index.bookmarks.length)) * 100);
                return (
                  <div key={key} className="grid grid-cols-[minmax(0,160px)_1fr_110px] items-center gap-3">
                    <button
                      type="button"
                      className="truncate text-left text-xs text-[var(--text-2)] hover:underline"
                      title={key}
                      onClick={() => {
                        if (dim === 'domain') setBookmarkFilter({ domain: key });
                        else if (dim === 'tag') setBookmarkFilter({ tag: key === '无标签' ? '__none__' : key });
                        else setBookmarkFilter(key === '根目录' ? null : { search: key });
                        setRoute('bookmarks');
                      }}
                    >
                      {key}
                    </button>
                    <div className="h-2.5 overflow-hidden rounded-full" style={{ background: 'var(--sub)' }}>
                      <div className="h-full rounded-full" style={{ width: `${(count / max) * 100}%`, background: 'var(--accent)' }} />
                    </div>
                    <div className="text-right text-xs tabular-nums text-[var(--text-2)]">
                      {count} 条<span className="mx-1.5 text-[var(--text-3)]">·</span>
                      <span className="text-[var(--text-3)]">{pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {data.map(([key, count]) => (
                <div
                  key={key}
                  className="flex flex-col items-center justify-center rounded-[var(--radius-sm)] border px-3 py-3"
                  style={{
                    minWidth: 104,
                    borderColor: 'var(--frame)',
                    background: count > max * 0.5 ? 'var(--amber-soft)' : 'var(--bg)',
                  }}
                >
                  <div className="max-w-24 truncate text-xs">{key}</div>
                  <div className="mt-1 text-lg font-bold tabular-nums">{count}</div>
                </div>
              ))}
            </div>
          )}
          </Section>

          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-3 gap-3 lg:grid-cols-1">
              <div className="stat-tile !p-4">
                <div className="label">HTTPS 占比</div>
                <div className="value !text-2xl">{insights.https}%</div>
              </div>
              <div className="stat-tile !p-4">
                <div className="label">未贴标签</div>
                <div className="value !text-2xl">{insights.untagged}%</div>
              </div>
              <div className="stat-tile !p-4">
                <div className="label">失效比例</div>
                <div className="value !text-2xl">{insights.dead}%</div>
              </div>
            </div>
            <Section title="按年份收藏" className="flex-1">
              {insights.byYear.length === 0 ? (
                <p className="text-sm text-[var(--text-3)]">没有收藏时间数据</p>
              ) : (
                <BarChart data={insights.byYear.map(([year, n]) => ({ label: year, value: n }))} unit="条" height={170} />
              )}
            </Section>
          </div>
        </div>
      </ThreeState>
    </div>
  );
}
