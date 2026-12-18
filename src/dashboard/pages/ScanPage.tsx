import { useEffect, useMemo, useState } from 'react';
import { ListChecks, Play, RefreshCw, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useScanStore } from '../store/scan';
import { useUiStore } from '../store/ui';
import { hasHostPermission, requestHostPermission } from '../lib/permissions';
import { deleteBookmarksWithRecord, updateBookmarkWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { reasonHint, reasonLabel, statusLabel } from '../../core/scanner/classify';
import { hostOf } from '../../core/url';
import { computeTaskCounts } from '../../core/tasks';
import { newOpId } from '../../core/undo';
import { waybackUrl } from '../../core/wayback';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { Dialog } from '../components/Dialog';
import { ProgressBar } from '../components/Progress';
import type { FlatBookmark } from '../../core/types';

type Group = 'dead' | 'redirected' | 'needs-review';

const SCOPE_ITEMS = [
  { key: 'dead', label: '失效链接', field: 'unscanned' as const },
  { key: 'dup', label: '重复书签', field: 'duplicates' as const },
  { key: 'empty', label: '空文件夹', field: 'emptyFolders' as const },
  { key: 'single', label: '单条书签文件夹', field: 'singleFolders' as const },
  { key: 'deep', label: '深层目录', field: 'deepBookmarks' as const },
  { key: 'unclassified', label: '未归类', field: 'unclassified' as const },
];

export function ScanPage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const settings = useAppStore((s) => s.settings);
  const updateMetaEntry = useAppStore((s) => s.updateMetaEntry);
  const setMeta = useAppStore((s) => s.setMeta);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const undo = useAppStore((s) => s.undo);

  const scan = useScanStore();
  const hydrate = useScanStore((s) => s.hydrate);
  const acknowledge = useScanStore((s) => s.acknowledge);
  const [hasPerm, setHasPerm] = useState<boolean | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reasonFilter, setReasonFilter] = useState<string>('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [scope, setScope] = useState<Set<string>>(new Set(['dead']));
  const [groupFilter, setGroupFilter] = useState<string>('all');

  const counts = useMemo(() => computeTaskCounts(index, meta), [index, meta]);

  useEffect(() => {
    void hasHostPermission().then(setHasPerm);
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const onOffline = () => {
      if (useScanStore.getState().status === 'running') {
        useScanStore.getState().pause();
        pushToast('网络断开了，扫描已暂停');
      }
    };
    window.addEventListener('offline', onOffline);
    return () => window.removeEventListener('offline', onOffline);
  }, [pushToast]);

  useEffect(() => {
    if (scan.status !== 'done') return;
    const { index: curIndex, meta: curMeta } = useAppStore.getState();
    const idToKey = new Map(curIndex.bookmarks.map((b) => [b.id, b.urlKey]));
    void setMeta(scan.applyResults(curMeta, idToKey));
    pushToast(`扫描完成，共检查 ${Object.keys(scan.results).length} 个链接`);
    acknowledge();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scan.status]);

  const byStatus = useMemo(() => {
    const groups: Record<string, FlatBookmark[]> = { dead: [], redirected: [], 'needs-review': [], skipped: [], ok: [] };
    for (const b of index.bookmarks) {
      const entry = meta[b.urlKey];
      if (entry?.ignored) continue;
      const st = entry?.check?.status;
      if (st && groups[st]) groups[st].push(b);
    }
    return groups;
  }, [index, meta]);

  const reasons = useMemo(() => {
    const set = new Map<string, number>();
    for (const g of ['dead', 'needs-review'] as Group[]) {
      for (const b of byStatus[g]) {
        const code = meta[b.urlKey]?.check?.reasonCode ?? 'unknown';
        set.set(code, (set.get(code) ?? 0) + 1);
      }
    }
    return [...set.entries()];
  }, [byStatus, meta]);

  const siteDown = useMemo(() => {
    const totalByHost = new Map<string, number>();
    const deadByHost = new Map<string, number>();
    for (const b of index.bookmarks) {
      const h = hostOf(b.url);
      if (h) totalByHost.set(h, (totalByHost.get(h) ?? 0) + 1);
    }
    for (const b of byStatus.dead) {
      const h = hostOf(b.url);
      if (h) deadByHost.set(h, (deadByHost.get(h) ?? 0) + 1);
    }
    const out: { host: string; dead: number; total: number }[] = [];
    for (const [host, dead] of deadByHost) {
      const total = totalByHost.get(host) ?? 0;
      if (dead >= 3 || (dead >= 2 && dead / Math.max(1, total) >= 0.5)) out.push({ host, dead, total });
    }
    return out;
  }, [index, byStatus.dead]);

  const visible = (g: Group) =>
    byStatus[g].filter((b) => reasonFilter === 'all' || (meta[b.urlKey]?.check?.reasonCode ?? 'unknown') === reasonFilter);

  const config = {
    concurrency: settings.scan.concurrency,
    timeout: settings.scan.timeout,
    checkIntranet: settings.scan.checkIntranet,
    followRedirects: settings.scan.followRedirects,
  };

  const scanItems = (items: FlatBookmark[]) => {
    scan.start(
      items.filter((b) => b.urlKey).map((b) => ({ id: b.id, url: b.url })),
      config,
    );
  };

  const beginScan = async () => {
    if (!scope.has('dead')) {
      pushToast('请勾选「失效链接」；其他项目已在上方体检概览里');
      return;
    }
    const ok = hasPerm || (await requestHostPermission());
    setHasPerm(ok);
    if (!ok) {
      pushToast('没有拿到访问网站的权限，扫描没法开始');
      return;
    }
    const items = index.bookmarks.filter((b) => !meta[b.urlKey]?.ignored && (!meta[b.urlKey]?.check || meta[b.urlKey]?.check?.status === 'pending'));
    scanItems(items.length > 0 ? items : index.bookmarks.filter((b) => !meta[b.urlKey]?.ignored));
    setDialogOpen(false);
  };

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const toggleAll = (ids: string[]) => {
    const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
    const next = new Set(selected);
    for (const id of ids) {
      if (allSelected) next.delete(id);
      else next.add(id);
    }
    setSelected(next);
  };

  const selectedBookmarks = (g: Group) => visible(g).filter((b) => selected.has(b.id));

  const removeSelected = () => {
    const targets = selectedBookmarks('dead');
    if (targets.length === 0) return;
    askConfirm(`删除 ${targets.length} 个书签？删除前会自动创建恢复点，可在操作记录里撤销。`, () => {
      void (async () => {
        await snapshotBeforeChange('删除失效书签前');
        const rec = await deleteBookmarksWithRecord(targets);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: targets.length, summary: rec.summary });
        setSelected(new Set());
        await reload();
        pushToast(`已删除 ${targets.length} 个书签`, { label: '撤销', run: () => void undo(rec.id) });
      })();
    }, true);
  };

  const updateSelected = () => {
    const targets = selectedBookmarks('redirected');
    if (targets.length === 0) return;
    askConfirm(`把 ${targets.length} 个网址更新为新地址？`, () => {
      void (async () => {
        let count = 0;
        for (const b of targets) {
          const finalUrl = meta[b.urlKey]?.check?.finalUrl;
          if (!finalUrl) continue;
          const rec = await updateBookmarkWithRecord(b, { url: finalUrl });
          await pushOp(rec);
          count++;
        }
        await pushAudit({ at: Date.now(), action: 'update', count, summary: `更新重定向网址 ${count} 条` });
        setSelected(new Set());
        await reload();
        pushToast(`已更新 ${count} 个网址`);
      })();
    });
  };

  const markUsable = (b: FlatBookmark) => {
    const prevCheck = meta[b.urlKey]?.check ?? null;
    void (async () => {
      const nextCheck = { status: 'ok' as const, checkedAt: Date.now() };
      await updateMetaEntry(b.urlKey, { check: nextCheck });
      await pushOp({
        id: newOpId(),
        at: Date.now(),
        action: 'meta',
        summary: `标记为其实能用「${b.title || b.url}」`,
        affected: [{ before: { urlKey: b.urlKey, check: prevCheck }, after: { urlKey: b.urlKey, check: nextCheck } }],
      });
      await pushAudit({ at: Date.now(), action: 'meta', count: 1, summary: `标记为其实能用：${b.title || b.url}` });
      pushToast('已标记为能用，下次扫描不会再判失效');
    })();
  };

  const ignoreSelected = (g: Group) => {
    const targets = selectedBookmarks(g);
    if (targets.length === 0) return;
    void (async () => {
      const nextMeta = { ...meta };
      for (const b of targets) {
        nextMeta[b.urlKey] = { ...(nextMeta[b.urlKey] ?? {}), ignored: true };
      }
      await setMeta(nextMeta);
      setSelected(new Set());
      pushToast(`已忽略 ${targets.length} 条，可在设置页取消`);
    })();
  };

  const recheckSelected = async (g: Group) => {
    const targets = selectedBookmarks(g);
    if (targets.length === 0) return;
    const ok = hasPerm || (await requestHostPermission());
    if (!ok) {
      pushToast('没有获得访问网站的权限，无法重新检测');
      return;
    }
    scanItems(targets);
    setSelected(new Set());
  };

  const running = scan.status === 'running';
  const paused = scan.status === 'paused';
  const pct = scan.total > 0 ? Math.round((scan.done / scan.total) * 100) : 0;

  const statCards = (['dead', 'redirected', 'needs-review', 'ok', 'skipped'] as const).map((st) => ({
    st,
    label: statusLabel(st),
    count: byStatus[st].length,
    tone: st === 'dead' ? 'var(--danger)' : st === 'ok' ? 'var(--ok)' : 'var(--text)',
  }));

  const renderGroupFilter = (g: Group): boolean => groupFilter === 'all' || groupFilter === g;

  const renderGroup = (g: Group, title: string) => {
    if (!renderGroupFilter(g)) return null;
    const items = visible(g);
    if (items.length === 0) return null;
    const ids = items.map((b) => b.id);
    const allSelected = ids.every((id) => selected.has(id));
    const count = selectedBookmarks(g).length;
    return (
      <Section
        title={`${title} ${items.length} 条`}
        action={
          <>
            <button type="button" className="btn btn-sm" onClick={() => toggleAll(ids)}>
              {allSelected ? '取消全选' : '全选'}
            </button>
            {g === 'dead' && (
              <>
                <button type="button" className="btn btn-sm btn-danger" disabled={count === 0} onClick={removeSelected}>
                  <Trash2 size={13} aria-hidden />
                  删除所选{count > 0 ? ` ${count}` : ''}
                </button>
                <button type="button" className="btn btn-sm" disabled={count === 0} onClick={() => void recheckSelected(g)}>
                  重新检测
                </button>
                <button type="button" className="btn btn-sm" disabled={count === 0} onClick={() => ignoreSelected(g)}>
                  忽略
                </button>
              </>
            )}
            {g === 'redirected' && (
              <>
                <button type="button" className="btn btn-sm btn-primary" disabled={count === 0} onClick={updateSelected}>
                  <RefreshCw size={13} aria-hidden />
                  更新所选{count > 0 ? ` ${count}` : ''}
                </button>
                <button type="button" className="btn btn-sm" disabled={count === 0} onClick={() => ignoreSelected(g)}>
                  忽略
                </button>
              </>
            )}
            {g === 'needs-review' && (
              <>
                <button type="button" className="btn btn-sm" disabled={count === 0} onClick={() => void recheckSelected(g)}>
                  重新检测
                </button>
                <button type="button" className="btn btn-sm" disabled={count === 0} onClick={() => ignoreSelected(g)}>
                  忽略
                </button>
              </>
            )}
          </>
        }
      >
        <div className="panel">
          {items.map((b) => {
            const result = meta[b.urlKey]?.check;
            return (
              <div key={b.id} className="row">
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 accent-[var(--accent)]"
                    checked={selected.has(b.id)}
                    onChange={() => toggle(b.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{b.title || b.url}</span>
                    <span className="meta-sep block truncate text-xs text-[var(--text-3)]">
                      <span>{g === 'redirected' ? '网址已搬家' : result?.reasonCode ? reasonLabel(result.reasonCode) : b.url}</span>
                      {g === 'dead' && (result?.reasonCode === 'dns' || result?.reasonCode === 'refused') ? <span>可能需要 VPN</span> : null}
                      {result?.code ? <span>HTTP {result.code}</span> : null}
                      {g === 'redirected' && result?.finalUrl ? <span>新地址：{result.finalUrl}</span> : null}
                    </span>
                    {g !== 'redirected' && reasonHint(result?.reasonCode) && (
                      <span className="block truncate text-xs text-[var(--text-3)]">{reasonHint(result?.reasonCode)}</span>
                    )}
                  </span>
                </label>
                <div className="flex shrink-0 items-center gap-2">
                  {g === 'dead' && waybackUrl(b.url) && (
                    <button type="button" className="btn btn-sm" onClick={() => void chrome.tabs.create({ url: waybackUrl(b.url)! })}>
                      查看快照
                    </button>
                  )}
                  {g === 'redirected' && result?.finalUrl && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        askConfirm(`把「${b.title || b.url}」的地址改成 ${result.finalUrl}？`, () => {
                          void (async () => {
                            const rec = await updateBookmarkWithRecord(b, { url: result.finalUrl! });
                            await pushOp(rec);
                            await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: rec.summary });
                            await reload();
                            pushToast('已更新为新地址');
                          })();
                        });
                      }}
                    >
                      更新
                    </button>
                  )}
                  {g === 'needs-review' && (
                    <button type="button" className="btn btn-sm" onClick={() => markUsable(b)}>
                      其实能用
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Section>
    );
  };

  return (
    <div className="page">
      <PageHeader title="失效链接" subtitle="统一体检：扫描、分类、批量处理">
        {(scan.status === 'idle' || scan.status === 'done') && (
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialogOpen(true)} disabled={index.bookmarks.length === 0}>
              选择范围
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void beginScan()} disabled={index.bookmarks.length === 0}>
              <Play size={14} strokeWidth={1.75} aria-hidden />
              开始扫描
            </button>
          </>
        )}
        {running && (
          <button type="button" className="btn" onClick={scan.pause}>
            暂停
          </button>
        )}
        {paused && (
          <button type="button" className="btn btn-primary" onClick={scan.resume}>
            继续扫描
          </button>
        )}
        {(running || paused) && (
          <button type="button" className="btn btn-danger" onClick={scan.cancel}>
            放弃本次
          </button>
        )}
      </PageHeader>

      <ThreeState loading={false} error={null} empty={index.bookmarks.length === 0} emptyText="还没有书签可以扫描">
        <>
          {(running || paused || scan.status === 'done') && (
            <div className="card">
              <div className="card-body">
                <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-3)]">
                  <span>
                    {paused ? '上次的检查还没做完：' : ''}已检查 {scan.done} / {scan.total}
                  </span>
                  <span>{pct}%</span>
                </div>
                <ProgressBar percent={pct} />
                {running && scan.currentUrl && (
                  <div className="mt-2 truncate text-xs text-[var(--text-3)]">正在检查：{scan.currentUrl}</div>
                )}
                <div className="meta-sep mt-2 text-xs text-[var(--text-3)]">
                  <span>并发 {config.concurrency}</span>
                  <span>超时 {Math.round(config.timeout / 1000)} 秒</span>
                  <span>{config.checkIntranet ? '检查内网' : '跳过内网'}</span>
                  <span>{config.followRedirects ? '跟随跳转' : '不跟随跳转'}</span>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {statCards.map((c) => (
              <button
                key={c.st}
                type="button"
                onClick={() => setGroupFilter(groupFilter === c.st ? 'all' : c.st)}
                className="stat-tile !p-4 text-left"
                style={groupFilter === c.st ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 2px var(--accent-soft)' } : undefined}
                aria-pressed={groupFilter === c.st}
              >
                <div className="label">{c.label}</div>
                <div className="value !text-2xl" style={{ color: c.count > 0 ? c.tone : 'var(--text-3)' }}>
                  {c.count}
                </div>
              </button>
            ))}
          </div>

          {reasons.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[var(--text-3)]">按原因筛选</span>
              <div className="tab-strip" role="tablist" aria-label="按原因筛选">
                <button type="button" role="tab" aria-selected={reasonFilter === 'all'} onClick={() => setReasonFilter('all')}>
                  全部
                </button>
                {reasons.map(([code, n]) => (
                  <button
                    key={code}
                    type="button"
                    role="tab"
                    aria-selected={reasonFilter === code}
                    onClick={() => setReasonFilter(code)}
                  >
                    {reasonLabel(code)} {n}
                  </button>
                ))}
              </div>
            </div>
          )}

          {siteDown.length > 0 && (
            <div className="notice !border-[var(--danger)] text-xs">
              <span>
                整个网站当前无法访问：
                {siteDown.map((s) => `${s.host}（${s.dead}/${s.total}）`).join('、')}
              </span>
            </div>
          )}

          {renderGroup('dead', '打不开的书签')}
          {renderGroup('redirected', '网址已搬家')}
          {renderGroup('needs-review', '需要你确认是否可用')}

          {byStatus.dead.length + byStatus.redirected.length + byStatus['needs-review'].length === 0 && (
            <div className="empty-state">还没有需要处理的链接</div>
          )}

          {(byStatus.ok.length > 0 || byStatus.skipped.length > 0) && (
            <Section title="其他结果">
              <details>
                <summary className="cursor-pointer text-sm text-[var(--text-2)]">
                  正常 {byStatus.ok.length} 条，已跳过 {byStatus.skipped.length} 条
                </summary>
                <div className="panel mt-3 max-h-64 overflow-auto">
                  {byStatus.ok.slice(0, 100).map((b) => (
                    <div key={b.id} className="row !py-1.5 text-xs">
                      <span className="truncate">{b.title || b.url}</span>
                      <span className="shrink-0 text-[var(--text-3)]">正常</span>
                    </div>
                  ))}
                  {byStatus.skipped.slice(0, 100).map((b) => (
                    <div key={b.id} className="row !py-1.5 text-xs">
                      <span className="truncate">{b.title || b.url}</span>
                      <span className="shrink-0 text-[var(--text-3)]">{reasonLabel(meta[b.urlKey]?.check?.reasonCode)}</span>
                    </div>
                  ))}
                </div>
              </details>
            </Section>
          )}

          <Section title="体检概览">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {SCOPE_ITEMS.map((it) => (
                <div key={it.key} className="panel flex items-center justify-between px-4 py-3">
                  <span className="text-sm">{it.label}</span>
                  <span className="text-sm font-semibold tabular-nums">{counts[it.field]}</span>
                </div>
              ))}
            </div>
          </Section>
        </>
      </ThreeState>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} label="选择扫描范围">
        <div className="p-6">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <ListChecks size={18} strokeWidth={1.75} aria-hidden />
            选择体检范围
          </h2>
          <div className="mt-4 space-y-2">
            {SCOPE_ITEMS.map((it) => (
              <label key={it.key} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-[var(--sub)]">
                <span className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="accent-[var(--accent)]"
                    checked={scope.has(it.key)}
                    onChange={() => {
                      const next = new Set(scope);
                      if (next.has(it.key)) next.delete(it.key);
                      else next.add(it.key);
                      setScope(next);
                    }}
                  />
                  {it.label}
                </span>
                <span className="text-xs text-[var(--text-3)]">{counts[it.field]} 条</span>
              </label>
            ))}
          </div>
          <p className="mt-3 text-xs text-[var(--text-3)]">
            只有「失效链接」需要联网扫描；其余项目会直接显示在上面的体检概览里，点进去处理即可。
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setDialogOpen(false)}>
              取消
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void beginScan()}>
              开始扫描
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
