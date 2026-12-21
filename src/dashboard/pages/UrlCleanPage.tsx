import { useMemo, useState } from 'react';
import { Scissors, Wand2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { planUrlCleanup } from '../../core/url-clean';
import { updateBookmarkWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { ThreeState } from '../components/ThreeState';

export function UrlCleanPage() {
  const index = useAppStore((s) => s.index);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const undo = useAppStore((s) => s.undo);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());

  const plan = useMemo(() => planUrlCleanup(index), [index]);
  const selected = useMemo(() => plan.filter((p) => !unchecked.has(p.bookmark.id)), [plan, unchecked]);

  const toggle = (id: string) => {
    const next = new Set(unchecked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setUnchecked(next);
  };

  const toggleAll = () => {
    if (unchecked.size === 0) setUnchecked(new Set(plan.map((p) => p.bookmark.id)));
    else setUnchecked(new Set());
  };

  const applyOne = (item: (typeof plan)[number]) => {
    askConfirm(`把网址里的 ${item.removed.join('、')} 去掉？可在「恢复与撤销」里撤销。`, () => {
      void (async () => {
        const rec = await updateBookmarkWithRecord(item.bookmark, { url: item.cleaned });
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: `优化网址：${item.bookmark.title || item.bookmark.url}` });
        await reload();
        pushToast('已优化网址', { label: '撤销', run: () => void undo(rec.id) });
      })();
    });
  };

  const applySelected = () => {
    if (selected.length === 0) return;
    const names = selected.slice(0, 3).map((item) => `「${item.bookmark.title || item.bookmark.url}」`).join('、') + (selected.length > 3 ? ` 等 ${selected.length} 条` : '');
    askConfirm(`优化 ${names}（去掉跟踪参数）？执行前会自动创建恢复点，可在「恢复与撤销」里撤销。`, () => {
      void (async () => {
        await snapshotBeforeChange('优化网址前');
        const opIds: string[] = [];
        for (const item of selected) {
          const rec = await updateBookmarkWithRecord(item.bookmark, { url: item.cleaned });
          await pushOp(rec);
          opIds.push(rec.id);
        }
        await pushAudit({ at: Date.now(), action: 'update', count: selected.length, summary: `优化网址 ${selected.length} 条` });
        await reload();
        pushToast(`已优化 ${selected.length} 条网址`, {
          label: '撤销',
          run: () => {
            void (async () => {
              for (const id of opIds) await undo(id);
            })();
          },
        });
      })();
    });
  };

  return (
    <div className="page">
      <PageHeader title="网址优化" subtitle="去掉网址里多余的跟踪参数，网页内容不变">
        {plan.length > 0 && (
          <>
            <button type="button" className="btn" onClick={toggleAll}>
              {unchecked.size === 0 ? '取消全选' : '全选'}
            </button>
            <button type="button" className="btn btn-primary" disabled={selected.length === 0} onClick={applySelected}>
              <Wand2 size={14} strokeWidth={1.75} aria-hidden />
              优化所选 {selected.length > 0 ? selected.length : ''}
            </button>
          </>
        )}
      </PageHeader>

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        {plan.length === 0 ? (
          <EmptyState icon={Scissors} title="没有需要优化的网址" desc="带多余跟踪参数的网址会出现在这里" />
        ) : (
          <div className="card">
            <div className="card-head">
              <h2 className="text-[15px] font-semibold">可优化 {plan.length} 条</h2>
              <span className="text-xs text-[var(--text-3)]">只去掉跟踪参数，保留其他参数和锚点</span>
            </div>
            <div className="card-body">
              <div className="panel">
                {plan.map((item) => (
                  <div key={item.bookmark.id} className="row items-start">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 accent-[var(--accent)]"
                        checked={!unchecked.has(item.bookmark.id)}
                        onChange={() => toggle(item.bookmark.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <a
                          href={item.bookmark.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block truncate text-sm font-medium hover:text-[var(--accent-ink)] hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {item.bookmark.title || item.bookmark.url}
                        </a>
                        <span className="block truncate text-xs text-[var(--text-3)] line-through">{item.bookmark.url}</span>
                        <span className="block truncate text-xs" style={{ color: 'var(--ok)' }}>
                          → {item.cleaned}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          {item.removed.map((p) => (
                            <span key={p} className="tag-chip">
                              移除 {p}
                            </span>
                          ))}
                        </span>
                      </span>
                    </label>
                    <button type="button" className="btn btn-sm shrink-0" onClick={() => applyOne(item)}>
                      优化
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </ThreeState>
    </div>
  );
}
