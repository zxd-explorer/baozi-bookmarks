import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { groupDuplicates, pickKeep } from '../../core/dedupe';
import { deleteBookmarksWithRecord } from '../lib/ops';
import { ThreeState } from '../components/ThreeState';
import type { FlatBookmark } from '../../core/types';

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
  const [keepChoice, setKeepChoice] = useState<Record<string, string>>({});

  const groups = useMemo(() => groupDuplicates(index), [index]);

  const deleteOthers = (key: string, group: FlatBookmark[]) => {
    const keepId = keepChoice[key] ?? pickKeep(group, visits).id;
    const toDelete = group.filter((b) => b.id !== keepId);
    askConfirm(`保留 1 条，删除其余 ${toDelete.length} 条？可在操作记录里撤销。`, () => {
      void (async () => {
        const rec = await deleteBookmarksWithRecord(toDelete);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: toDelete.length, summary: `清理重复：${rec.summary}` });
        await reload();
        pushToast(`已删除 ${toDelete.length} 条重复书签`);
      })();
    });
  };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-1 text-xl font-bold">重复书签</h1>
      <p className="mb-4 text-xs text-[var(--muted)]">按规范化网址比较：忽略 www、http/https、末尾斜杠、跟踪参数和参数顺序。</p>
      <ThreeState loading={loading} error={error} empty={groups.length === 0} emptyText="没有重复书签" onRetry={() => void reload()}>
        <div className="space-y-4">
          {groups.map((g) => {
            const keepId = keepChoice[g.key] ?? pickKeep(g.bookmarks, visits).id;
            return (
              <div key={g.key} className="card p-4">
                <div className="mb-2 flex items-center justify-between">
                  <div className="truncate text-xs text-[var(--muted)]">{g.key}</div>
                  <button className="btn btn-danger" onClick={() => deleteOthers(g.key, g.bookmarks)}>
                    删除其余 {g.bookmarks.length - 1} 条
                  </button>
                </div>
                <div className="space-y-1.5">
                  {g.bookmarks.map((b) => (
                    <label key={b.id} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1 hover:bg-[var(--paper-2)]">
                      <input
                        type="radio"
                        name={g.key}
                        checked={keepId === b.id}
                        onChange={() => setKeepChoice({ ...keepChoice, [g.key]: b.id })}
                        className="mt-1"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm">{b.title || b.url}</span>
                        <span className="block truncate text-xs text-[var(--muted)]">
                          {b.folderPath} · 访问 {(visits[b.id] ?? 0)} 次
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </ThreeState>
    </div>
  );
}
