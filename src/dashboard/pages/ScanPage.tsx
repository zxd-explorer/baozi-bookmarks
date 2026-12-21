import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Play, RefreshCw, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useScanStore } from '../store/scan';
import { useUiStore } from '../store/ui';
import { hasHostPermission, requestHostPermission } from '../lib/permissions';
import { deleteBookmarksWithRecord, updateBookmarkWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { reasonHint, reasonLabel, statusLabel } from '../../core/scanner/classify';
import { hostOf } from '../../core/url';
import { newOpId } from '../../core/undo';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { ProgressBar } from '../components/Progress';
import type { FlatBookmark, MetaMap } from '../../core/types';

type Group = 'dead' | 'redirected' | 'needs-review';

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
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [markedOps, setMarkedOps] = useState<Record<string, string>>({});
  const [expandedSites, setExpandedSites] = useState<Set<string>>(new Set());
  const [otherOpen, setOtherOpen] = useState(false);

  // 扫描进行中/暂停时把已返回的结果叠加到 meta，让统计和列表实时更新
  const liveMeta = useMemo(() => {
    const entries = Object.entries(scan.results);
    if (entries.length === 0) return meta;
    const idToKey = new Map(index.bookmarks.map((b) => [b.id, b.urlKey]));
    let next: MetaMap | null = null;
    for (const [id, result] of entries) {
      const key = idToKey.get(id);
      if (!key) continue;
      if (!next) next = { ...meta };
      next[key] = { ...(next[key] ?? {}), check: result };
    }
    return next ?? meta;
  }, [meta, index, scan.results]);

  useEffect(() => {
    void hasHostPermission().then(setHasPerm);
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (scan.status === 'running') {
      setMarked(new Set());
      setMarkedOps({});
    }
  }, [scan.status]);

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
      const entry = liveMeta[b.urlKey];
      if (entry?.ignored) continue;
      const st = entry?.check?.status;
      if (st && groups[st]) groups[st].push(b);
    }
    return groups;
  }, [index, liveMeta]);

  const markedItems = useMemo(
    () => index.bookmarks.filter((b) => marked.has(b.id) && liveMeta[b.urlKey]?.check?.status === 'ok'),
    [index, marked, liveMeta],
  );

  const needsReviewItems = useMemo(() => {
    const ids = new Set([...byStatus['needs-review'].map((b) => b.id), ...markedItems.map((b) => b.id)]);
    if (ids.size === 0) return [] as FlatBookmark[];
    return index.bookmarks.filter((b) => ids.has(b.id));
  }, [index, byStatus, markedItems]);

  const groupItems = (g: Group): FlatBookmark[] => (g === 'needs-review' ? needsReviewItems : byStatus[g]);

  const siteDown = useMemo(() => {
    const totalByHost = new Map<string, number>();
    const forDead = new Map<string, number>();
    for (const b of index.bookmarks) {
      const h = hostOf(b.url);
      if (h) totalByHost.set(h, (totalByHost.get(h) ?? 0) + 1);
    }
    for (const b of byStatus.dead) {
      const h = hostOf(b.url);
      if (h) forDead.set(h, (forDead.get(h) ?? 0) + 1);
    }
    const out: { host: string; dead: number; total: number }[] = [];
    for (const [host, dead] of forDead) {
      const total = totalByHost.get(host) ?? 0;
      if (dead >= 3 || (dead >= 2 && dead / Math.max(1, total) >= 0.5)) out.push({ host, dead, total });
    }
    return out;
  }, [index, byStatus.dead]);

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
    const ok = hasPerm || (await requestHostPermission());
    setHasPerm(ok);
    if (!ok) {
      pushToast('没有拿到访问网站的权限，扫描没法开始');
      return;
    }
    const items = index.bookmarks.filter((b) => !meta[b.urlKey]?.ignored && (!meta[b.urlKey]?.check || meta[b.urlKey]?.check?.status === 'pending'));
    scanItems(items.length > 0 ? items : index.bookmarks.filter((b) => !meta[b.urlKey]?.ignored));
  };

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const toggleMany = (ids: string[], deselect: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (deselect) next.delete(id);
      else next.add(id);
    }
    setSelected(next);
  };

  const toggleSite = (key: string) => {
    setExpandedSites((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectedBookmarks = (g: Group) => groupItems(g).filter((b) => selected.has(b.id));

  const removeSelected = () => {
    const targets = selectedBookmarks('dead');
    if (targets.length === 0) return;
    const names = targets.slice(0, 3).map((b) => `「${b.title || b.url}」`).join('、') + (targets.length > 3 ? ` 等 ${targets.length} 条` : '');
    askConfirm(`删除 ${names}？删除前会自动创建恢复点，删错了可到左侧「恢复与撤销」点撤销。`, () => {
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
          const finalUrl = liveMeta[b.urlKey]?.check?.finalUrl;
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
    const prevCheck = liveMeta[b.urlKey]?.check ?? null;
    void (async () => {
      const nextCheck = { status: 'ok' as const, checkedAt: Date.now() };
      const rec = {
        id: newOpId(),
        at: Date.now(),
        action: 'meta' as const,
        summary: `标记为其实能用「${b.title || b.url}」`,
        affected: [{ before: { urlKey: b.urlKey, check: prevCheck }, after: { urlKey: b.urlKey, check: nextCheck } }],
      };
      await updateMetaEntry(b.urlKey, { check: nextCheck });
      setMarked((prev) => new Set(prev).add(b.id));
      setMarkedOps((prev) => ({ ...prev, [b.id]: rec.id }));
      await pushOp(rec);
      await pushAudit({ at: Date.now(), action: 'meta', count: 1, summary: `标记为其实能用：${b.title || b.url}` });
      pushToast('已标记为能用，下次扫描不会再判失效');
    })();
  };

  const unmarkUsable = (b: FlatBookmark) => {
    void (async () => {
      const opId = markedOps[b.id];
      try {
        if (opId) await undo(opId);
      } finally {
        setMarked((prev) => {
          const next = new Set(prev);
          next.delete(b.id);
          return next;
        });
        setMarkedOps((prev) => {
          const next = { ...prev };
          delete next[b.id];
          return next;
        });
      }
      pushToast('已取消标记，恢复为「其实能用」');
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

  const scrollToGroup = (target: Group | 'other') => {
    if (target === 'other') setOtherOpen(true);
    requestAnimationFrame(() => {
      document.getElementById(`scan-${target}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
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

  const normalItems = byStatus.ok.filter((b) => !marked.has(b.id));
  const problemTotal =
    byStatus.dead.length + byStatus.redirected.length + byStatus['needs-review'].length + markedItems.length;

  const jumps = [
    { key: 'dead' as const, label: '打不开', count: byStatus.dead.length },
    { key: 'redirected' as const, label: '网址已搬家', count: byStatus.redirected.length },
    { key: 'needs-review' as const, label: '待确认', count: groupItems('needs-review').length },
    { key: 'other' as const, label: '正常/跳过', count: normalItems.length + byStatus.skipped.length },
  ].filter((j) => j.count > 0);

  const renderRow = (g: Group, b: FlatBookmark) => {
    const result = liveMeta[b.urlKey]?.check;
    const confirmed = g === 'needs-review' && (marked.has(b.id) || result?.status === 'ok');
    return (
      <div key={b.id} className="row !items-start">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <input
            type="checkbox"
            className="mt-1.5 accent-[var(--accent)]"
            checked={selected.has(b.id)}
            onChange={() => toggle(b.id)}
            aria-label={`选择 ${b.title || b.url}`}
          />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <a
                href={b.url}
                target="_blank"
                rel="noopener noreferrer"
                title="在新标签页打开看看"
                className="inline-flex h-7 min-w-0 items-center truncate text-sm font-medium leading-7 hover:text-[var(--accent-ink)] hover:underline"
              >
                {b.title || b.url}
              </a>
              {g === 'redirected' && result?.finalUrl && (
                <button
                  type="button"
                  className="btn btn-sm !h-7 !min-h-0 !py-0"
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
              {g === 'needs-review' &&
                (confirmed ? (
                  <button
                    type="button"
                    className="btn btn-ok btn-sm !h-7 !min-h-0 !py-0"
                    title="点击取消标记"
                    onClick={() => unmarkUsable(b)}
                  >
                    <Check size={13} aria-hidden />
                    已标记能用（取消）
                  </button>
                ) : (
                  <button type="button" className="btn btn-sm !h-7 !min-h-0 !py-0" onClick={() => markUsable(b)}>
                    其实能用
                  </button>
                ))}
            </span>
            <span className="meta-sep mt-0.5 block truncate text-xs text-[var(--text-3)]">
              <span title={b.url}>{b.url}</span>
              {g === 'redirected' ? <span>网址已搬家</span> : result?.reasonCode ? <span>{reasonLabel(result.reasonCode)}</span> : null}
              {g === 'dead' && (result?.reasonCode === 'dns' || result?.reasonCode === 'refused') ? <span>可能需要 VPN</span> : null}
              {result?.code ? <span>HTTP {result.code}</span> : null}
              {g === 'redirected' && result?.finalUrl ? <span>新地址：{result.finalUrl}</span> : null}
            </span>
            {g !== 'redirected' && reasonHint(result?.reasonCode) && (
              <span className="mt-0.5 block truncate text-xs text-[var(--text-3)]">{reasonHint(result?.reasonCode)}</span>
            )}
          </span>
        </div>
      </div>
    );
  };

  const renderGroup = (g: Group, title: string) => {
    const items = groupItems(g);
    if (items.length === 0) return null;
    const ids = items.map((b) => b.id);
    const allSelected = ids.every((id) => selected.has(id));
    const count = selectedBookmarks(g).length;

    const sites = new Map<string, FlatBookmark[]>();
    for (const b of items) {
      const host = hostOf(b.url) || '其他网站';
      const list = sites.get(host) ?? [];
      list.push(b);
      sites.set(host, list);
    }
    const siteEntries = [...sites.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));

    return (
      <div key={g} id={`scan-${g}`} className="scroll-mt-4">
        <Section
          title={`${title} ${items.length} 条`}
          action={
            <>
              <button type="button" className="btn btn-sm" onClick={() => toggleMany(ids, allSelected)}>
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
          <div className="flex flex-col gap-2">
            {siteEntries.map(([host, list]) => {
              const key = `${g}:${host}`;
              const open = expandedSites.has(key);
              const siteIds = list.map((b) => b.id);
              const allSiteSelected = siteIds.every((id) => selected.has(id));
              const siteSelected = siteIds.filter((id) => selected.has(id)).length;
              return (
                <div key={host} className="panel overflow-hidden">
                  <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      aria-expanded={open}
                      onClick={() => toggleSite(key)}
                    >
                      {open ? (
                        <ChevronDown size={15} strokeWidth={1.75} className="shrink-0 text-[var(--text-3)]" aria-hidden />
                      ) : (
                        <ChevronRight size={15} strokeWidth={1.75} className="shrink-0 text-[var(--text-3)]" aria-hidden />
                      )}
                      <span className="truncate text-sm font-medium">{host}</span>
                      <span className="badge shrink-0">{list.length} 条</span>
                      {siteSelected > 0 && <span className="badge badge-accent shrink-0">已选 {siteSelected}</span>}
                    </button>
                    <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-[var(--text-2)]">
                      <input
                        type="checkbox"
                        className="accent-[var(--accent)]"
                        checked={allSiteSelected}
                        onChange={() => toggleMany(siteIds, allSiteSelected)}
                      />
                      全选该网站
                    </label>
                  </div>
                  {open && (
                    <div className="border-t" style={{ borderColor: 'var(--border)' }}>
                      {list.map((b) => renderRow(g, b))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      </div>
    );
  };

  return (
    <div className="page">
      <PageHeader title="链接检查" subtitle="扫描书签网址，结果实时更新">
        {(scan.status === 'idle' || scan.status === 'done') && (
          <button type="button" className="btn btn-primary" onClick={() => void beginScan()} disabled={index.bookmarks.length === 0}>
            <Play size={14} strokeWidth={1.75} aria-hidden />
            开始扫描
          </button>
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
                onClick={() => scrollToGroup(c.st === 'ok' || c.st === 'skipped' ? 'other' : c.st)}
                className="stat-tile !p-4 text-left"
              >
                <div className="label">{c.label}</div>
                <div className="value !text-2xl" style={{ color: c.count > 0 ? c.tone : 'var(--text-3)' }}>
                  {c.count}
                </div>
              </button>
            ))}
          </div>

          <div className={jumps.length > 0 ? 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[132px_minmax(0,1fr)]' : undefined}>
            {jumps.length > 0 && (
              <nav className="card flex flex-wrap gap-1 p-2 lg:sticky lg:top-0 lg:flex-col" aria-label="跳到分组">
                <span className="hidden px-2 pb-1 pt-1 text-xs text-[var(--text-3)] lg:block">跳到</span>
                {jumps.map((j) => (
                  <button
                    key={j.key}
                    type="button"
                    className="nav-item !min-h-8 !py-1.5 text-xs"
                    onClick={() => scrollToGroup(j.key)}
                  >
                    <span className="min-w-0 flex-1 truncate text-left">{j.label}</span>
                    <span className="shrink-0 tabular-nums text-[var(--text-3)]">{j.count}</span>
                  </button>
                ))}
              </nav>
            )}
            <div className="flex min-w-0 flex-col gap-5">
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

              {problemTotal === 0 && (
                <div className="empty-state">
                  {running || paused ? '正在检查，结果会实时显示在这里' : '还没有需要处理的链接'}
                </div>
              )}

              {(normalItems.length > 0 || byStatus.skipped.length > 0) && (
                <div id="scan-other" className="scroll-mt-4">
                  <Section title="其他结果">
                    <details open={otherOpen} onToggle={(e) => setOtherOpen(e.currentTarget.open)}>
                      <summary className="cursor-pointer text-sm text-[var(--text-2)]">
                        正常 {normalItems.length} 条，已跳过 {byStatus.skipped.length} 条
                      </summary>
                      <div className="panel mt-3 max-h-64 overflow-auto">
                        {normalItems.slice(0, 100).map((b) => (
                          <div key={b.id} className="row !py-1.5 text-xs">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{b.title || b.url}</span>
                              <span className="block truncate text-[var(--text-3)]" title={b.url}>{b.url}</span>
                            </span>
                            <span className="shrink-0 text-[var(--text-3)]">正常</span>
                          </div>
                        ))}
                        {byStatus.skipped.slice(0, 100).map((b) => (
                          <div key={b.id} className="row !py-1.5 text-xs">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{b.title || b.url}</span>
                              <span className="block truncate text-[var(--text-3)]" title={b.url}>{b.url}</span>
                            </span>
                            <span className="shrink-0 text-[var(--text-3)]">{reasonLabel(liveMeta[b.urlKey]?.check?.reasonCode)}</span>
                          </div>
                        ))}
                      </div>
                    </details>
                  </Section>
                </div>
              )}
            </div>
          </div>
        </>
      </ThreeState>
    </div>
  );
}
