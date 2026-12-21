import { t } from '../../core/i18n';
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
    askConfirm(t('把网址里的 {v0} 去掉？可在「恢复与撤销」里撤销。', { v0: item.removed.join('、') }), () => {
      void (async () => {
        const rec = await updateBookmarkWithRecord(item.bookmark, { url: item.cleaned });
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: t('优化网址：{v0}', { v0: item.bookmark.title || item.bookmark.url }) });
        await reload();
        pushToast(t('已优化网址'), { label: t('撤销'), run: () => void undo(rec.id) });
      })();
    });
  };

  const applySelected = () => {
    if (selected.length === 0) return;
    const names = selected.slice(0, 3).map((item) => `「${item.bookmark.title || item.bookmark.url}」`).join('、') + (selected.length > 3 ? t('等 {v0} 条', { v0: selected.length }) : '');
    askConfirm(t('优化 {v0}（去掉跟踪参数）？执行前会自动创建恢复点，可在「恢复与撤销」里撤销。', { v0: names }), () => {
      void (async () => {
        await snapshotBeforeChange(t('优化网址前'));
        const opIds: string[] = [];
        for (const item of selected) {
          const rec = await updateBookmarkWithRecord(item.bookmark, { url: item.cleaned });
          await pushOp(rec);
          opIds.push(rec.id);
        }
        await pushAudit({ at: Date.now(), action: 'update', count: selected.length, summary: t('优化网址 {v0} 条', { v0: selected.length }) });
        await reload();
        pushToast(t('已优化 {v0} 条网址', { v0: selected.length }), {
          label: t('撤销'),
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
      <PageHeader title={t('网址优化')} subtitle={t('去掉网址里多余的跟踪参数，网页内容不变')}>
        {plan.length > 0 && (
          <>
            <button type="button" className="btn" onClick={toggleAll}>
              {unchecked.size === 0 ? t('取消全选') : t('全选')}
            </button>
            <button type="button" className="btn btn-primary" disabled={selected.length === 0} onClick={applySelected}>
              <Wand2 size={14} strokeWidth={1.75} aria-hidden />
              {selected.length > 0 ? t('优化所选 {v0}', { v0: selected.length }) : t('优化所选')}
            </button>
          </>
        )}
      </PageHeader>

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        {plan.length === 0 ? (
          <EmptyState icon={Scissors} title={t('没有需要优化的网址')} desc={t('带多余跟踪参数的网址会出现在这里')} />
        ) : (
          <div className="card">
            <div className="card-head">
              <h2 className="text-[15px] font-semibold">{t('可优化 {v0} 条', { v0: plan.length })}</h2>
              <span className="text-xs text-[var(--text-3)]">{t('只去掉跟踪参数，保留其他参数和锚点')}</span>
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
                              {t('移除 {v0}', { v0: p })}
                            </span>
                          ))}
                        </span>
                      </span>
                    </label>
                    <button type="button" className="btn btn-sm shrink-0" onClick={() => applyOne(item)}>
                      {t('优化')}</button>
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
