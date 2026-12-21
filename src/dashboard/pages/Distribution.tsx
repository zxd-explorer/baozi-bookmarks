import { t } from '../../core/i18n';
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
    // 前三个特殊键用稳定代码，展示时再翻译
    const NONE = '\u0000none';
    const OTHER = '\u0000other';
    const ROOT = '\u0000root';
    const map = new Map<string, number>();
    for (const b of index.bookmarks) {
      if (dim === 'tag') {
        const tags = meta[b.urlKey]?.tags ?? [];
        if (tags.length === 0) map.set(NONE, (map.get(NONE) ?? 0) + 1);
        else for (const tag of tags) map.set(tag, (map.get(tag) ?? 0) + 1);
        continue;
      }
      const key = dim === 'domain' ? hostOf(b.url) || OTHER : b.folderPath.split('/')[0] || ROOT;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
  }, [index, meta, dim]);

  const NONE = '\u0000none';
  const ROOT = '\u0000root';
  const keyLabel = (key: string) => (key === NONE ? t('无标签') : key === '\u0000other' ? t('其他') : key === ROOT ? t('根目录') : key);

  const max = data[0]?.[1] ?? 1;

  const insights = useMemo(() => {
    const total = Math.max(1, index.bookmarks.length);
    let https = 0;
    let untagged = 0;
    let dead = 0;
    const years = new Map<string, number>();
    for (const b of index.bookmarks) {
      if (b.url.startsWith('https://')) https++;
      const entry = meta[b.urlKey];
      if ((entry?.tags?.length ?? 0) === 0) untagged++;
      if (!entry?.ignored && entry?.check?.status === 'dead') dead++;
      const y = b.dateAdded ? String(new Date(b.dateAdded).getFullYear()) : '';
      years.set(y, (years.get(y) ?? 0) + 1);
    }
    const byYear = [...years.entries()].filter(([y]) => y !== '').sort(([a], [b]) => a.localeCompare(b));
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
      <PageHeader title={t('分布')} subtitle={t('书签都集中在哪些网站、目录和标签')}>
        <div className="flex flex-wrap items-center gap-4">
          <div className="tab-strip" role="tablist" aria-label={t('统计维度')}>
            {(['domain', 'folder', 'tag'] as const).map((d) => (
              <button key={d} type="button" role="tab" aria-selected={dim === d} onClick={() => setDim(d)}>
                {d === 'domain' ? t('按网站') : d === 'folder' ? t('按目录') : t('按标签')}
              </button>
            ))}
          </div>
          <div className="tab-strip" role="tablist" aria-label={t('显示方式')}>
            {(['bar', 'shelf'] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>
                {v === 'bar' ? t('列表') : t('方块')}
              </button>
            ))}
          </div>
        </div>
      </PageHeader>

      <ThreeState loading={loading} error={error} empty={data.length === 0} emptyText={t('没有可以统计的书签')} onRetry={() => void reload()}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Section title={t('排行前 20')}>
          {view === 'bar' ? (
            <div className="space-y-2">
              {data.map(([key, count]) => {
                const pct = Math.round((count / Math.max(1, index.bookmarks.length)) * 100);
                return (
                  <div key={key} className="grid grid-cols-[minmax(0,110px)_1fr_84px] items-center gap-2 sm:grid-cols-[minmax(0,160px)_1fr_110px] sm:gap-3">
                    <button
                      type="button"
                      className="truncate text-left text-xs text-[var(--text-2)] hover:underline"
                      title={keyLabel(key)}
                      onClick={() => {
                        if (dim === 'domain') setBookmarkFilter({ domain: key });
                        else if (dim === 'tag') setBookmarkFilter({ tag: key === NONE ? '__none__' : key });
                        else setBookmarkFilter(key === ROOT ? null : { search: key });
                        setRoute('bookmarks');
                      }}
                    >
                      {keyLabel(key)}
                    </button>
                    <div className="h-2.5 overflow-hidden rounded-full" style={{ background: 'var(--sub)' }}>
                      <div className="h-full rounded-full" style={{ width: `${(count / max) * 100}%`, background: 'var(--accent)' }} />
                    </div>
                    <div className="text-right text-xs tabular-nums text-[var(--text-2)]">
                      {t('{v0} 条', { v0: count })}<span className="mx-1.5 text-[var(--text-3)]">·</span>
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
                  <div className="max-w-24 truncate text-xs">{keyLabel(key)}</div>
                  <div className="mt-1 text-lg font-bold tabular-nums">{count}</div>
                </div>
              ))}
            </div>
          )}
          </Section>

          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-3 gap-3 lg:grid-cols-1">
              <div className="stat-tile !p-4">
                <div className="label">{t('HTTPS 占比')}</div>
                <div className="value !text-2xl">{insights.https}%</div>
              </div>
              <div className="stat-tile !p-4">
                <div className="label">{t('未贴标签')}</div>
                <div className="value !text-2xl">{insights.untagged}%</div>
              </div>
              <div className="stat-tile !p-4">
                <div className="label">{t('失效比例')}</div>
                <div className="value !text-2xl">{insights.dead}%</div>
              </div>
            </div>
            <Section title={t('按年份收藏')} className="flex-1">
              {insights.byYear.length === 0 ? (
                <p className="text-sm text-[var(--text-3)]">{t('没有收藏时间数据')}</p>
              ) : (
                <BarChart data={insights.byYear.map(([year, n]) => ({ label: year, value: n }))} unit={t('条')} height={170} />
              )}
            </Section>
          </div>
        </div>
      </ThreeState>
    </div>
  );
}
