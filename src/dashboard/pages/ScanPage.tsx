import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { useScanStore } from '../store/scan';
import { useUiStore } from '../store/ui';
import { hasHostPermission, requestHostPermission } from '../lib/permissions';
import { deleteBookmarksWithRecord, updateBookmarkWithRecord } from '../lib/ops';
import { statusLabel } from '../../core/scanner/classify';
import { hostOf } from '../../core/url';
import { waybackUrl } from '../../core/wayback';
import { ThreeState } from '../components/ThreeState';
import type { CheckResult, FlatBookmark } from '../../core/types';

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

  const scan = useScanStore();
  const hydrate = useScanStore((s) => s.hydrate);
  const [hasPerm, setHasPerm] = useState<boolean | null>(null);

  useEffect(() => {
    void hasHostPermission().then(setHasPerm);
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (scan.status !== 'done') return;
    const idToKey = new Map(index.bookmarks.map((b) => [b.id, b.urlKey]));
    const next = scan.applyResults(meta, idToKey);
    void setMeta(next);
    pushToast(`扫描完成：${Object.keys(scan.results).length} 个链接`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scan.status]);

  const byStatus = useMemo(() => {
    const groups: Record<string, FlatBookmark[]> = { dead: [], redirected: [], 'needs-review': [], skipped: [], ok: [] };
    for (const b of index.bookmarks) {
      const st = meta[b.urlKey]?.check?.status;
      if (st && groups[st]) groups[st].push(b);
    }
    return groups;
  }, [index, meta]);

  const deadDomains = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of byStatus.dead) {
      const h = hostOf(b.url) || '其他';
      map.set(h, (map.get(h) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [byStatus.dead]);

  const startScan = async () => {
    const ok = hasPerm || (await requestHostPermission());
    setHasPerm(ok);
    if (!ok) {
      pushToast('没有拿到访问网站的权限，扫描没法开始');
      return;
    }
    const items = index.bookmarks.filter((b) => b.urlKey).map((b) => ({ id: b.id, url: b.url }));
    scan.start(items, settings.scan.concurrency, settings.scan.timeout);
  };

  const removeDead = (b: FlatBookmark) => {
    askConfirm(`删除「${b.title || b.url}」？可在操作记录里撤销。`, () => {
      void (async () => {
        const rec = await deleteBookmarksWithRecord([b]);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: 1, summary: rec.summary });
        await reload();
        pushToast('已删除，可在导入导出页的操作记录里撤销');
      })();
    });
  };

  const updateRedirect = (b: FlatBookmark, result: CheckResult) => {
    if (!result.finalUrl) return;
    askConfirm(`把「${b.title || b.url}」的地址改成 ${result.finalUrl}？`, () => {
      void (async () => {
        const rec = await updateBookmarkWithRecord(b, { url: result.finalUrl! });
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: rec.summary });
        await reload();
        pushToast('已更新为新地址');
      })();
    });
  };

  const markUsable = (b: FlatBookmark) => {
    void updateMetaEntry(b.urlKey, { check: { status: 'ok', checkedAt: Date.now() } });
    pushToast('已标记为能用，下次扫描不会再判失效');
  };

  const running = scan.status === 'running';
  const paused = scan.status === 'paused';
  const pct = scan.total > 0 ? Math.round((scan.done / scan.total) * 100) : 0;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">失效链接</h1>
        <div className="flex gap-2">
          {scan.status === 'idle' || scan.status === 'done' ? (
            <button className="btn btn-primary" onClick={() => void startScan()} disabled={index.bookmarks.length === 0}>
              开始扫描
            </button>
          ) : null}
          {running && (
            <button className="btn" onClick={scan.pause}>
              暂停
            </button>
          )}
          {paused && (
            <button className="btn btn-primary" onClick={scan.resume}>
              继续扫描
            </button>
          )}
          {(running || paused) && (
            <button className="btn btn-danger" onClick={scan.cancel}>
              放弃本次
            </button>
          )}
        </div>
      </div>

      <ThreeState loading={false} error={null} empty={index.bookmarks.length === 0} emptyText="还没有书签可以扫描">
        <>
          {(running || paused || scan.status === 'done') && (
            <div className="card mb-4 p-4">
              <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted)]">
                <span>
                  已检查 {scan.done} / {scan.total}
                  {paused ? '（已暂停）' : ''}
                </span>
                <span>{pct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: 'var(--paper-2)' }}>
                <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: 'var(--amber)' }} />
              </div>
              <p className="mt-2 text-xs text-[var(--muted)]">扫描不带你的登录信息；内网地址和带登录凭据的链接会跳过。</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {(['dead', 'redirected', 'needs-review', 'ok', 'skipped'] as const).map((st) => (
              <div key={st} className="card px-3 py-2">
                <div className="text-xs text-[var(--muted)]">{statusLabel(st)}</div>
                <div className="text-lg font-bold">{byStatus[st].length}</div>
              </div>
            ))}
          </div>

          {byStatus.dead.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-sm font-semibold text-[var(--seal)]">打不开（{byStatus.dead.length}）</h2>
              {deadDomains.length > 1 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {deadDomains.map(([d, n]) => (
                    <span key={d} className="tag-chip">
                      {d} × {n}
                    </span>
                  ))}
                </div>
              )}
              <div className="card divide-y" style={{ borderColor: 'var(--line)' }}>
                {byStatus.dead.map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm">{b.title || b.url}</div>
                      <div className="truncate text-xs text-[var(--muted)]">{b.url}</div>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {waybackUrl(b.url) && (
                        <button
                          className="btn"
                          onClick={() => void chrome.tabs.create({ url: waybackUrl(b.url)! })}
                          title="在 Wayback Machine 看快照"
                        >
                          快照
                        </button>
                      )}
                      <button className="btn btn-danger shrink-0" onClick={() => removeDead(b)}>
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {byStatus.redirected.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-sm font-semibold">网址已搬家（{byStatus.redirected.length}）</h2>
              <div className="card divide-y" style={{ borderColor: 'var(--line)' }}>
                {byStatus.redirected.map((b) => {
                  const result = meta[b.urlKey]?.check;
                  return (
                    <div key={b.id} className="flex items-center justify-between gap-2 px-4 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm">{b.title || b.url}</div>
                        <div className="truncate text-xs text-[var(--muted)]">→ {result?.finalUrl}</div>
                      </div>
                      <button className="btn shrink-0" onClick={() => updateRedirect(b, result!)}>
                        更新地址
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {byStatus['needs-review'].length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-sm font-semibold">待确认（{byStatus['needs-review'].length}）</h2>
              <div className="card divide-y" style={{ borderColor: 'var(--line)' }}>
                {byStatus['needs-review'].map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm">{b.title || b.url}</div>
                      <div className="truncate text-xs text-[var(--muted)]">
                        {b.url} {meta[b.urlKey]?.check?.code ? `· HTTP ${meta[b.urlKey]?.check?.code}` : ''}
                      </div>
                    </div>
                    <button className="btn shrink-0" onClick={() => markUsable(b)}>
                      其实能用
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {byStatus.dead.length + byStatus.redirected.length + byStatus['needs-review'].length === 0 && (
            <p className="mt-6 text-sm text-[var(--muted)]">还没有扫描结果。点右上角「开始扫描」检查一遍。</p>
          )}
        </>
      </ThreeState>
    </div>
  );
}
