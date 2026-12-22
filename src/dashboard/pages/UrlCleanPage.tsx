import { t } from '../../core/i18n';
import { useMemo, useState } from 'react';
import { Scissors, Wand2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { planUrlCleanup } from '../../core/url-clean';
import { updateBookmarkWithRecord, updateBookmarkUrlWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { undoAll } from '../lib/undo-many';
import { isHostname, isHttpPrefix, planUrlReplace, type UrlReplaceRule } from '../../core/url-replace';
import { Section } from '../components/Guide';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { ThreeState } from '../components/ThreeState';

export function UrlCleanPage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const setMeta = useAppStore((s) => s.setMeta);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const undo = useAppStore((s) => s.undo);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const [replaceMode, setReplaceMode] = useState<'prefix' | 'host'>('prefix');
  const [replaceFrom, setReplaceFrom] = useState('');
  const [replaceTo, setReplaceTo] = useState('');
  const [includeSubdomains, setIncludeSubdomains] = useState(false);

  const plan = useMemo(() => planUrlCleanup(index), [index]);
  const replaceRule = useMemo<UrlReplaceRule | null>(() => {
    const from = replaceFrom.trim();
    const to = replaceTo.trim();
    if (!from || !to) return null;
    if (replaceMode === 'prefix') return isHttpPrefix(from) && isHttpPrefix(to) ? { mode: 'prefix', from, to } : null;
    return isHostname(from) && isHostname(to) ? { mode: 'host', from, to, includeSubdomains } : null;
  }, [replaceMode, replaceFrom, replaceTo, includeSubdomains]);
  const replacePlan = useMemo(
    () => (replaceRule ? planUrlReplace(index, meta, replaceRule) : null),
    [index, meta, replaceRule],
  );

  const applyReplace = () => {
    if (!replaceRule || !replacePlan || replacePlan.changes.length === 0) return;
    const names =
      replacePlan.changes.slice(0, 3).map((c) => `「${c.title}」`).join('、') +
      (replacePlan.changes.length > 3 ? t('等 {v0} 条', { v0: replacePlan.changes.length }) : '');
    askConfirm(t('把 {v0} 条书签的网址批量替换（{v1}）？执行前会自动创建恢复点，可撤销。', { v0: replacePlan.changes.length, v1: names }), () => {
      void (async () => {
        await snapshotBeforeChange('替换网址前');
        let nextMeta = meta;
        const opIds: string[] = [];
        let count = 0;
        for (const ch of replacePlan.changes) {
          const b = index.bookmarksById.get(ch.id);
          if (!b) continue;
          const res = await updateBookmarkUrlWithRecord(b, ch.after, { meta: nextMeta, verifiedOk: false });
          nextMeta = res.meta;
          if (res.metaRec) {
            await pushOp(res.metaRec);
            opIds.push(res.metaRec.id);
          }
          await pushOp(res.updateRec);
          opIds.push(res.updateRec.id);
          count++;
        }
        if (nextMeta !== meta) await setMeta(nextMeta);
        await pushAudit({ at: Date.now(), action: 'update', count, summary: t('批量替换网址 {v0} 条', { v0: count }) });
        await reload();
        pushToast(t('已替换 {v0} 条网址', { v0: count }), { label: t('撤销'), run: () => void undoAll(opIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
      })();
    }, true);
  };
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
    askConfirm(t('把网址里的 {v0} 去掉？可在「备份与恢复」里撤销。', { v0: item.removed.join('、') }), () => {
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
    askConfirm(t('优化 {v0}（去掉跟踪参数）？执行前会自动创建恢复点，可在「备份与恢复」里撤销。', { v0: names }), () => {
      void (async () => {
        await snapshotBeforeChange('优化网址前');
        const opIds: string[] = [];
        for (const item of selected) {
          const rec = await updateBookmarkWithRecord(item.bookmark, { url: item.cleaned });
          await pushOp(rec);
          opIds.push(rec.id);
        }
        await pushAudit({ at: Date.now(), action: 'update', count: selected.length, summary: t('优化网址 {v0} 条', { v0: selected.length }) });
        await reload();
        pushToast(t('已优化 {v0} 条网址', { v0: selected.length }), { label: t('撤销'), run: () => void undoAll(opIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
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
      <Section title={t('把旧地址改成新地址')}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(['prefix', 'host'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={replaceMode === m}
                className={`btn btn-sm ${replaceMode === m ? 'btn-primary' : ''}`}
                onClick={() => setReplaceMode(m)}
              >
                {m === 'prefix' ? t('前缀替换') : t('域名替换')}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="input max-w-80 text-sm"
              value={replaceFrom}
              onChange={(e) => setReplaceFrom(e.target.value)}
              placeholder={replaceMode === 'prefix' ? t('旧地址（如 https://old.example.com/）') : t('旧域名（如 old.example.com）')}
              aria-label={t('旧地址')}
            />
            <span className="text-[var(--text-3)]">→</span>
            <input
              className="input max-w-80 text-sm"
              value={replaceTo}
              onChange={(e) => setReplaceTo(e.target.value)}
              placeholder={replaceMode === 'prefix' ? t('新地址（如 https://new.example.com/）') : t('新域名（如 new.example.com）')}
              aria-label={t('新地址')}
            />
            {replaceMode === 'host' && (
              <label className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  className="accent-[var(--accent)]"
                  checked={includeSubdomains}
                  onChange={(e) => setIncludeSubdomains(e.target.checked)}
                />
                {t('包含子域名')}
              </label>
            )}
          </div>
          {replacePlan && (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-3)]">
                <span>{t('影响 {v0} 条', { v0: replacePlan.changes.length })}</span>
                {replacePlan.skippedIgnored > 0 && <span>{t('跳过已忽略 {v0} 条', { v0: replacePlan.skippedIgnored })}</span>}
                {replacePlan.skippedInvalid > 0 && <span>{t('跳过无效或未变化 {v0} 条', { v0: replacePlan.skippedInvalid })}</span>}
              </div>
              {replacePlan.changes.length > 0 && (
                <>
                  <div className="panel max-h-56 overflow-y-auto">
                    {replacePlan.changes.slice(0, 20).map((c) => (
                      <div key={c.id} className="row !py-1.5 text-xs">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[var(--text-2)]">{c.title}</span>
                          <span className="block truncate text-[var(--text-3)] line-through">{c.before}</span>
                          <span className="block truncate" style={{ color: 'var(--ok)' }}>→ {c.after}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                  {replacePlan.changes.length > 20 && (
                    <span className="text-xs text-[var(--text-3)]">
                      {t('仅显示前 {v0} 条，共 {v1} 条', { v0: 20, v1: replacePlan.changes.length })}</span>
                  )}
                  <div>
                    <button type="button" className="btn btn-sm btn-primary" onClick={applyReplace}>
                      {t('替换 {v0} 条网址', { v0: replacePlan.changes.length })}</button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </Section>
    </div>
  );
}
