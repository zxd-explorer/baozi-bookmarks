import { t } from '../../core/i18n';
import { useMemo, useState } from 'react';
import { Pencil, Scissors, Wand2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { planUrlCleanup } from '../../core/url-clean';
import { updateBookmarkWithRecord, updateBookmarkUrlWithRecord } from '../lib/ops';
import { parseHttpUrl, urlKey } from '../../core/url';
import { nextEditedChanges } from '../../core/edited';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { undoAll } from '../lib/undo-many';
import { isHostname, isHttpPrefix, planUrlReplace, type UrlReplaceRule } from '../../core/url-replace';
import { Section } from '../components/Guide';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { ThreeState } from '../components/ThreeState';
import { BookmarkSearchButton } from '../components/BookmarkSearchButton';
import { BookmarkEditedBox } from '../components/BookmarkEditedBox';
import { EditedBookmarksSection } from '../components/EditedBookmarksSection';
import { BatchProgress } from '../components/BatchProgress';
import { useNavProgress } from '../lib/nav-progress';

export function UrlCleanPage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const setMeta = useAppStore((s) => s.setMeta);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const pushOp = useAppStore((s) => s.pushOp);
  const updateMetaEntry = useAppStore((s) => s.updateMetaEntry);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const setRoute = useUiStore((s) => s.setRoute);
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const [replaceMode, setReplaceMode] = useState<'prefix' | 'host'>('prefix');
  const [replaceFrom, setReplaceFrom] = useState('');
  const [replaceTo, setReplaceTo] = useState('');
  const [includeSubdomains, setIncludeSubdomains] = useState(false);
  const [editing, setEditing] = useState<{ id: string; title: string; url: string } | null>(null);
  const [replaceProgress, setReplaceProgress] = useState<{ done: number; total: number } | null>(null);
  useNavProgress('url-clean', replaceProgress);

  const plan = useMemo(() => planUrlCleanup(index, meta), [index, meta]);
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

  const saveInlineEdit = (b: import('../../core/types').FlatBookmark) => {
    if (!editing) return;
    const title = editing.title.trim();
    const url = editing.url.trim();
    if (!parseHttpUrl(url)) {
      pushToast(t('网址无效，需要以 http:// 或 https:// 开头'));
      return;
    }
    if (title === b.title && url === b.url) {
      setEditing(null);
      return;
    }
    askConfirm(
      t('保存修改？可在「备份与恢复」里撤销。'),
      () => {
        void (async () => {
          const opIds: string[] = [];
          const beforeMeta = useAppStore.getState().meta;
          if (url !== b.url) {
            const currentMeta = beforeMeta;
            const res = await updateBookmarkUrlWithRecord(b, url, { meta: currentMeta, verifiedOk: false, title: title !== b.title ? title : undefined });
            await pushOp(res.updateRec);
            opIds.push(res.updateRec.id);
            if (res.metaRec) {
              await setMeta(res.meta);
              await pushOp(res.metaRec);
              opIds.push(res.metaRec.id);
            }
            await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: res.updateRec.summary });
          } else {
            const rec = await updateBookmarkWithRecord(b, { title });
            await pushOp(rec);
            opIds.push(rec.id);
            await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: rec.summary });
          }
          const editedKey = url !== b.url ? (urlKey(url) ?? b.urlKey) : b.urlKey;
          if (editedKey) {
            const prevChanges =
              (editedKey !== b.urlKey ? beforeMeta[editedKey]?.editedChanges : undefined) ?? beforeMeta[b.urlKey]?.editedChanges;
            await updateMetaEntry(editedKey, {
              editedAt: Date.now(),
              editedTitle: title,
              editedChanges: nextEditedChanges(prevChanges, { title: b.title, url: b.url }, { title, url }),
            });
          }
          setEditing(null);
          await reload();
          pushToast(t('已保存修改'), opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined);
        })();
      },
    );
  };

  const applyReplace = () => {
    if (!replaceRule || !replacePlan || replacePlan.changes.length === 0 || replaceProgress) return;
    const names =
      replacePlan.changes.slice(0, 3).map((c) => `「${c.title}」`).join('、') +
      (replacePlan.changes.length > 3 ? t('等 {v0} 条', { v0: replacePlan.changes.length }) : '');
    askConfirm(t('把 {v0} 条书签的网址批量替换？执行前会自动创建恢复点，可撤销。', { v0: replacePlan.changes.length }), () => {
      void (async () => {
        const opIds: string[] = [];
        let count = 0;
        setReplaceProgress({ done: 0, total: replacePlan.changes.length });
        try {
          await snapshotBeforeChange('替换网址前');
          for (const ch of replacePlan.changes) {
            const b = index.bookmarksById.get(ch.id);
            if (!b) continue;
            const currentMeta = useAppStore.getState().meta;
            const res = await updateBookmarkUrlWithRecord(b, ch.after, { meta: currentMeta, verifiedOk: false });
            if (res.metaRec) {
              await setMeta(res.meta);
              await pushOp(res.metaRec);
              opIds.push(res.metaRec.id);
            }
            await pushOp(res.updateRec);
            opIds.push(res.updateRec.id);
            count++;
            setReplaceProgress({ done: count, total: replacePlan.changes.length });
          }
        } finally {
          setReplaceProgress(null);
        }
        await pushAudit({ at: Date.now(), action: 'update', count, summary: t('批量替换网址 {v0} 条', { v0: count }) });
        await reload();
        pushToast(t('已替换 {v0} 条网址', { v0: count }), { label: t('撤销'), run: () => void undoAll(opIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
      })();
    }, true, {
      bullets: [
        t('共 {v0} 条书签网址会被替换', { v0: replacePlan.changes.length }),
        t('示例：{v0}', { v0: names }),
        t('执行前自动创建恢复点，可撤销'),
      ],
      sample: replacePlan.changes.slice(0, 3).map((c) => `${c.before} → ${c.after}`),
    });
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
    if (replaceProgress) return;
    askConfirm(t('把网址里的 {v0} 去掉？可在「备份与恢复」里撤销。', { v0: item.removed.join('、') }), () => {
      void (async () => {
        await snapshotBeforeChange('优化网址前');
        const res = await updateBookmarkUrlWithRecord(item.bookmark, item.cleaned, {
          meta: useAppStore.getState().meta,
          verifiedOk: false,
        });
        const opIds = [res.updateRec.id];
        await pushOp(res.updateRec);
        if (res.metaRec) {
          await setMeta(res.meta);
          await pushOp(res.metaRec);
          opIds.push(res.metaRec.id);
        }
        await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: t('优化网址：{v0}', { v0: item.bookmark.title || item.bookmark.url }) });
        await reload();
        pushToast(t('已优化网址'), { label: t('撤销'), run: () => void undoAll(opIds) });
      })();
    });
  };

  const applySelected = () => {
    if (selected.length === 0 || replaceProgress) return;
    askConfirm(t('优化 {v0} 条（去掉跟踪参数）？执行前会自动创建恢复点，可在「备份与恢复」里撤销。', { v0: selected.length }), () => {
      void (async () => {
        const opIds: string[] = [];
        setReplaceProgress({ done: 0, total: selected.length });
        try {
          await snapshotBeforeChange('优化网址前');
          let done = 0;
          for (const item of selected) {
            const currentMeta = useAppStore.getState().meta;
            const res = await updateBookmarkUrlWithRecord(item.bookmark, item.cleaned, { meta: currentMeta, verifiedOk: false });
            if (res.metaRec) {
              await setMeta(res.meta);
              await pushOp(res.metaRec);
              opIds.push(res.metaRec.id);
            }
            await pushOp(res.updateRec);
            opIds.push(res.updateRec.id);
            done++;
            setReplaceProgress({ done, total: selected.length });
          }
        } finally {
          setReplaceProgress(null);
        }
        await pushAudit({ at: Date.now(), action: 'update', count: selected.length, summary: t('优化网址 {v0} 条', { v0: selected.length }) });
        await reload();
        pushToast(t('已优化 {v0} 条网址', { v0: selected.length }), { label: t('撤销'), run: () => void undoAll(opIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
      })();
    }, false, {
      bullets: [t('去掉这些网址里的跟踪参数，页面内容不变'), t('执行前自动创建恢复点，可撤销')],
      sample: selected.slice(0, 3).map((item) => `${item.bookmark.url} → ${item.cleaned}`),
    });
  };

  return (
    <div className="page">
      <PageHeader title={t('网址优化')} subtitle={t('去掉网址里多余的跟踪参数，网页内容不变')}>
        {plan.length > 0 && (
          <>
            <button type="button" className="btn" disabled={!!replaceProgress} onClick={toggleAll}>
              {unchecked.size === 0 ? t('取消全选') : t('全选')}
            </button>
            <button type="button" className="btn btn-primary" disabled={selected.length === 0 || !!replaceProgress} onClick={applySelected}>
              <Wand2 size={14} strokeWidth={1.75} aria-hidden />
              {selected.length > 0 ? t('优化所选 {v0}', { v0: selected.length }) : t('优化所选')}
            </button>
          </>
        )}
      </PageHeader>

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        {replaceProgress && (
          <BatchProgress done={replaceProgress.done} total={replaceProgress.total} label={t('正在更新网址')} />
        )}
        {plan.length === 0 ? (
          <EmptyState icon={Scissors} title={t('没有需要优化的网址')} desc={t('带多余跟踪参数的网址会出现在这里')} action={{ label: t('去总览'), onClick: () => setRoute('overview') }} />
        ) : (
          <div className="card">
            <div className="card-head">
              <h2 className="text-[15px] font-semibold">{t('可优化 {v0} 条', { v0: plan.length })}</h2>
              <span className="text-xs text-[var(--text-3)]">{t('只去掉跟踪参数，保留其他参数和锚点')}</span>
            </div>
            <div className="card-body">
              <div className="panel">
                {plan.map((item) => {
                  const isEditing = editing?.id === item.bookmark.id;
                  return (
                    <div key={item.bookmark.id} className="row items-start">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          className="mt-1 accent-[var(--accent)]"
                          checked={!unchecked.has(item.bookmark.id)}
                          onChange={() => toggle(item.bookmark.id)}
                        />
                        <span className="min-w-0 flex-1">
                          {isEditing ? (
                            <span className="flex flex-col gap-2">
                              <input
                                className="input text-sm"
                                value={editing.title}
                                placeholder={t('标题')}
                                aria-label={t('标题')}
                                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                              />
                              <input
                                className="input text-sm"
                                value={editing.url}
                                placeholder={t('网址')}
                                aria-label={t('网址')}
                                onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                              />
                              <span className="flex flex-wrap gap-2">
                                <button type="button" className="btn btn-sm btn-primary" onClick={() => saveInlineEdit(item.bookmark)}>
                                  {t('保存')}</button>
                                <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>
                                  {t('取消')}</button>
                              </span>
                            </span>
                          ) : (
                            <>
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
                              <div>
                                <BookmarkEditedBox
                                  changes={meta[item.bookmark.urlKey]?.editedChanges}
                                  title={item.bookmark.title}
                                  url={item.bookmark.url}
                                  tags={meta[item.bookmark.urlKey]?.tags}
                                  note={meta[item.bookmark.urlKey]?.note}
                                  alias={meta[item.bookmark.urlKey]?.alias}
                                />
                              </div>
                            </>
                          )}
                        </span>
                      </label>
                      <span className="flex shrink-0 flex-wrap items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn !h-8 !w-8"
                          title={t('编辑')}
                          aria-label={t('编辑')}
                          onClick={() => setEditing({ id: item.bookmark.id, title: item.bookmark.title, url: item.bookmark.url })}
                        >
                          <Pencil size={14} strokeWidth={1.75} aria-hidden />
                        </button>
                        <BookmarkSearchButton
                          title={item.bookmark.title}
                          url={item.bookmark.url}
                          edited={
                            !!meta[item.bookmark.urlKey]?.editedAt &&
                            (!meta[item.bookmark.urlKey]?.editedTitle ||
                              meta[item.bookmark.urlKey]?.editedTitle === item.bookmark.title)
                          }
                          className="!h-8"
                        />
                        <button type="button" className="btn btn-sm" disabled={!!replaceProgress} onClick={() => applyOne(item)}>
                          {t('优化')}</button>
                      </span>
                    </div>
                  );
                })}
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
                    <button type="button" className="btn btn-sm btn-primary" disabled={!!replaceProgress} onClick={applyReplace}>
                      {t('替换 {v0} 条网址', { v0: replacePlan.changes.length })}</button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </Section>
      <EditedBookmarksSection bookmarks={index.bookmarks.filter((b) => !plan.some((p) => p.bookmark.id === b.id))} />
    </div>
  );
}
