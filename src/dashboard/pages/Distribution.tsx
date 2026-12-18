import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { hostOf } from '../../core/url';
import { ThreeState } from '../components/ThreeState';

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

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">分布</h1>
        <div className="flex gap-2">
          <div className="flex overflow-hidden rounded-lg border" style={{ borderColor: 'var(--line)' }}>
            {(['domain', 'folder', 'tag'] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDim(d)}
                className="px-3 py-1 text-xs"
                style={{ background: dim === d ? 'var(--seal)' : 'var(--card)', color: dim === d ? '#fff' : 'var(--ink-soft)' }}
              >
                {d === 'domain' ? '按域名' : d === 'folder' ? '按目录' : '按标签'}
              </button>
            ))}
          </div>
          <div className="flex overflow-hidden rounded-lg border" style={{ borderColor: 'var(--line)' }}>
            {(['bar', 'shelf'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className="px-3 py-1 text-xs"
                style={{ background: view === v ? 'var(--ink)' : 'var(--card)', color: view === v ? 'var(--paper)' : 'var(--ink-soft)' }}
              >
                {v === 'bar' ? '条形' : '书架'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <ThreeState loading={loading} error={error} empty={data.length === 0} emptyText="没有可以统计的书签" onRetry={() => void reload()}>
        {view === 'bar' ? (
          <div className="card space-y-2 p-4">
            {data.map(([key, count]) => (
              <div key={key} className="flex items-center gap-3">
                <div className="w-40 truncate text-right text-xs text-[var(--ink-soft)]">{key}</div>
                <div className="h-4 flex-1 overflow-hidden rounded" style={{ background: 'var(--paper-2)' }}>
                  <div className="h-full rounded" style={{ width: `${(count / max) * 100}%`, background: 'var(--amber)' }} />
                </div>
                <div className="w-10 text-right text-xs">{count}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {data.map(([key, count]) => (
              <div
                key={key}
                className="card flex flex-col items-center justify-center p-3"
                style={{ minWidth: 96, background: count > max * 0.5 ? 'var(--seal-soft)' : 'var(--card)' }}
              >
                <div className="max-w-24 truncate text-xs">{key}</div>
                <div className="mt-1 text-lg font-bold">{count}</div>
              </div>
            ))}
          </div>
        )}
      </ThreeState>
    </div>
  );
}
