import { useMemo, useState } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { groupDuplicates, pickKeep } from '../../core/dedupe';
import { duplicateExplain } from '../../core/changes';
import { deleteBookmarksWithRecord, updateBookmarkWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import type { FlatBookmark } from '../../core/types';

type KeepRule = 'earliest' | 'latest' | 'manual';

export function Duplicates() {
  const index = useAppStore((s) => s.index);
  const visits = useAppStore((s) => s.visits);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [keepRule, setKeepRule] = useState<KeepRule>('earliest');
  const [keepChoice, setKeepChoice] = useState<Record<string, string>>({});

  const groups = useMemo(() => groupDuplicates(index), [index]);

  const defaultKeep = (group: FlatBookmark[]): FlatBookmark => {
    if (keepRule === 'latest') {
      return [...group].sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0))[0];
    }
    if (keepRule === 'manual') return pickKeep(group, visits);
    return [...group].sort((a, b) => (a.dateAdded ?? Number.MAX_SAFE_INTEGER) - (b.dateAdded ?? Number.MAX_SAFE_INTEGER))[0];
  };

  const deleteOthers = (key: string, group: FlatBookmark[]) => {
    const keepId = keepChoice[key] ?? defaultKeep(group).id;
    const keep = group.find((b) => b.id === keepId);
    const toDelete = group.filter((b) => b.id !== keepId);
    askConfirm(`保留 1 条，删除其余 ${toDelete.length} 条？删除前会自动创建恢复点，可在操作记录里撤销。`, () => {
      void (async () => {
        await snapshotBeforeChange('清理重复书签前');
        const rec = await deleteBookmarksWithRecord(toDelete);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: toDelete.length, summary: `清理重复：${rec.summary}` });
        if (keep) {
          const longest = group.reduce((best, b) => ((b.title?.length ?? 0) > (best.title?.length ?? 0) ? b : best), keep);
          if (longest.id !== keep.id) {
            const rename = await updateBookmarkWithRecord(keep, { title: longest.title });
            await pushOp(rename);
            await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: rename.summary });
          }
        }
        await reload();
        pushToast(`已删除 ${toDelete.length} 条重复书签`);
      })();
    }, true);
  };

  return (
    <div className="page">
      <PageHeader title="重复书签" subtitle="同一个网址只留一条">
        <div className="tab-strip" role="tablist" aria-label="保留规则">
          {(
            [
              { id: 'earliest' as const, label: '保留最早添加' },
              { id: 'latest' as const, label: '保留最新添加' },
              { id: 'manual' as const, label: '手动选择' },
            ]
          ).map((r) => (
            <button key={r.id} type="button" role="tab" aria-selected={keepRule === r.id} onClick={() => setKeepRule(r.id)}>
              {r.label}
            </button>
          ))}
        </div>
      </PageHeader>
      <ThreeState loading={loading} error={error} empty={groups.length === 0} emptyText="没有重复书签，很干净" onRetry={() => void reload()}>
        {groups.length === 0 ? (
          <EmptyState icon={Copy} title="没有重复书签" />
        ) : (
          groups.map((g) => {
            const keepId = keepChoice[g.key] ?? defaultKeep(g.bookmarks).id;
            const explain = duplicateExplain(g.bookmarks.map((b) => b.url));
            return (
              <section key={g.key} className="card">
                <div className="card-head">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold">{g.bookmarks[0].title || g.key}</h2>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-3)]">判重原因：{explain.join('、')}</p>
                  </div>
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteOthers(g.key, g.bookmarks)}>
                    <Trash2 size={13} aria-hidden />
                    删除其余 {g.bookmarks.length - 1} 条
                  </button>
                </div>
                <div className="card-body space-y-1">
                  {g.bookmarks.map((b) => (
                    <label
                      key={b.id}
                      data-selected={keepId === b.id}
                      className="pick-row flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--sub)]"
                    >
                      <input
                        type="radio"
                        name={g.key}
                        checked={keepId === b.id}
                        onChange={() => setKeepChoice({ ...keepChoice, [g.key]: b.id })}
                        className="mt-1 accent-[var(--accent)]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{b.title || b.url}</span>
                        <span className="meta-sep block truncate text-xs text-[var(--text-3)]">
                          <span>{b.url}</span>
                          <span>{b.folderPath}</span>
                          <span>{visits[b.id] ? `访问 ${visits[b.id]} 次` : b.dateAdded ? `添加于 ${new Date(b.dateAdded).toLocaleDateString('zh-CN')}` : '无访问记录'}</span>
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </section>
            );
          })
        )}
      </ThreeState>
    </div>
  );
}
