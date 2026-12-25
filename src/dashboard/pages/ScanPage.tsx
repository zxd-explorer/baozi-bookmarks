import { t, tn } from '../../core/i18n';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronRight, Pencil, Play, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useScanStore } from '../store/scan';
import { useUiStore } from '../store/ui';
import { requestScanPermissions } from '../lib/permissions';
import { deleteBookmarksWithRecord, updateBookmarkUrlWithRecord, updateBookmarkWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { reasonHint, reasonLabel, statusLabel } from '../../core/scanner/classify';
import { hostOf, parseHttpUrl, urlKey } from '../../core/url';
import { nextEditedChanges } from '../../core/edited';
import { newOpId } from '../../core/undo';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { ProgressBar } from '../components/Progress';
import { BulkBar, type BulkAction } from '../components/BulkBar';
import { BookmarkSearchButton, openBookmarkSearch } from '../components/BookmarkSearchButton';
import { BookmarkEditedBox } from '../components/BookmarkEditedBox';
import { EditedBookmarksSection } from '../components/EditedBookmarksSection';
import { BatchProgress } from '../components/BatchProgress';
import { EmptyState } from '../components/EmptyState';
import { reportBatchFailures, runBatch } from '../lib/batch';
import { useNavProgress } from '../lib/nav-progress';
import { undoAll } from '../lib/undo-many';
import { bulkActionsFor } from '../../core/bulk-actions';
import { formatEta } from '../../core/scan-eta';
import { countExcludedHosts, deselectId, isHostExcluded, isManualUsableCheck, selectStaleBookmarks } from '../../core/scan-select';
import type { CheckStatus, FlatBookmark, MetaMap } from '../../core/types';

type Group = 'dead' | 'redirected' | 'needs-review';

export function ScanPage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const settings = useAppStore((s) => s.settings);
  const updateMetaEntry = useAppStore((s) => s.updateMetaEntry);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const setMeta = useAppStore((s) => s.setMeta);
  const reload = useAppStore((s) => s.reload);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const undo = useAppStore((s) => s.undo);
  const setRoute = useUiStore((s) => s.setRoute);

  const scan = useScanStore();
  const hydrate = useScanStore((s) => s.hydrate);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
  const [expandedSites, setExpandedSites] = useState<Set<string>>(new Set());
  const [otherOpen, setOtherOpen] = useState(false);
  const [editing, setEditing] = useState<{ id: string; title: string; url: string } | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [batch, setBatch] = useState<{ label: string; done: number; total: number; controller: AbortController } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useNavProgress('scan', batch ? { done: batch.done, total: batch.total } : null);
  const focus = useUiStore((s) => s.focus);
  const setFocus = useUiStore((s) => s.setFocus);

  const idToKey = useMemo(() => new Map(index.bookmarks.map((b) => [b.id, b.urlKey])), [index]);
  const excludedHosts = settings.scan.excludedHosts ?? [];
  const excludedCount = useMemo(() => countExcludedHosts(index, meta, excludedHosts), [index, meta, excludedHosts]);

  useEffect(() => {
    if (scan.status !== 'running') return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [scan.status]);

  // 扫描进行中/暂停时把已返回的结果叠加到 meta，让统计和列表实时更新
  const liveMeta = useMemo(() => {
    const entries = Object.entries(scan.results);
    if (entries.length === 0) return meta;
    let next: MetaMap | null = null;
    for (const [id, result] of entries) {
      const key = idToKey.get(id);
      if (!key) continue;
      if (!next) next = { ...meta };
      next[key] = { ...(next[key] ?? {}), check: result };
    }
    return next ?? meta;
  }, [meta, idToKey, scan.results]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const onOffline = () => {
      if (useScanStore.getState().status === 'running') {
        useScanStore.getState().pause();
        pushToast(t('网络断开了，扫描已暂停'));
      }
    };
    window.addEventListener('offline', onOffline);
    return () => window.removeEventListener('offline', onOffline);
  }, [pushToast]);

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

  // 手动「其实能用」写入的 ok 没有 HTTP code：不再算待确认，集中放到底部「已标记能用」区可取消
  const markedItems = useMemo(
    () => index.bookmarks.filter((b) => !liveMeta[b.urlKey]?.ignored && isManualUsableCheck(liveMeta[b.urlKey]?.check)),
    [index, liveMeta],
  );

  const groupItems = (g: Group): FlatBookmark[] => byStatus[g];

  useEffect(() => {
    if (!focus || focus.kind !== 'scan-group') return;
    const g = focus.group;
    const items = byStatus[g];
    const keys = new Set<string>();
    for (const b of items) keys.add(`${g}:${hostOf(b.url) || t('其他网站')}`);
    setExpandedSites((prev) => {
      const next = new Set(prev);
      for (const k of keys) next.add(k);
      return next;
    });
    setHighlight(`scan-${g}`);
    requestAnimationFrame(() => {
      document.getElementById(`scan-${g}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    setFocus(null);
  }, [focus, byStatus, setFocus]);

  useEffect(() => {
    if (!highlight) return;
    const timer = window.setTimeout(() => setHighlight(null), 1400);
    return () => window.clearTimeout(timer);
  }, [highlight]);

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

  const scanItems = async (items: FlatBookmark[]) => {
    const valid = items.filter((b) => b.urlKey);
    const currentMeta = useAppStore.getState().meta;
    const before: Record<string, CheckStatus | undefined> = {};
    for (const b of valid) before[b.id] = currentMeta[b.urlKey]?.check?.status;
    await scan.start(
      valid.map((b) => ({ id: b.id, url: b.url })),
      config,
      before,
    );
  };

  const beginScan = async () => {
    const perm = await requestScanPermissions();
    const ok = perm.host;
    if (!ok) {
      pushToast(t('没有拿到访问网站的权限，扫描没法开始'));
      return;
    }
    const eligible = index.bookmarks.filter(
      (b) => !meta[b.urlKey]?.ignored && !isHostExcluded(hostOf(b.url), excludedHosts),
    );
    const pending = eligible.filter((b) => !meta[b.urlKey]?.check || meta[b.urlKey]?.check?.status === 'pending');
    const items = pending.length > 0 ? pending : eligible;
    if (items.length === 0) {
      pushToast(t('没有可以扫描的书签'));
      return;
    }
    if (excludedCount > 0) pushToast(tn(excludedCount, '已跳过 {v0} 个域名'));
    await scanItems(items);
  };

  const scanStale = async () => {
    const perm = await requestScanPermissions();
    if (!perm.host) {
      pushToast(t('没有拿到访问网站的权限，扫描没法开始'));
      return;
    }
    const items = selectStaleBookmarks(index, meta, 50, excludedHosts);
    if (items.length === 0) {
      pushToast(t('没有可以扫描的书签'));
      return;
    }
    if (excludedCount > 0) pushToast(tn(excludedCount, '已跳过 {v0} 个域名'));
    await scanItems(items);
  };

  useEffect(() => {
    if (lastSelectedId && selected.has(lastSelectedId)) return;
    setLastSelectedId(selected.size ? [...selected][0] : null);
  }, [selected, lastSelectedId]);

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else {
      next.add(id);
      setLastSelectedId(id);
    }
    setSelected(next);
  };

  const deselect = (id: string) => setSelected((prev) => deselectId(prev, id));
  const deselectMany = (ids: string[]) => setSelected((prev) => ids.reduce((acc, id) => deselectId(acc, id), prev));

  const toggleMany = (ids: string[], off: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (off) next.delete(id);
      else next.add(id);
    }
    if (!off && ids.length > 0) setLastSelectedId(ids[0]);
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

  const expandSite = (key: string) => {
    setExpandedSites((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  };

  const selectedBookmarks = (g: Group) => groupItems(g).filter((b) => selected.has(b.id));
  const selectedProblemBookmarks = () => [
    ...selectedBookmarks('dead'),
    ...selectedBookmarks('redirected'),
    ...selectedBookmarks('needs-review'),
  ];

  const removeTargets = (targets: FlatBookmark[]) => {
    if (targets.length === 0 || batch) return;
    const names = targets.slice(0, 3).map((b) => `「${b.title || b.url}」`).join('、') + (targets.length > 3 ? t('等 {v0} 条', { v0: targets.length }) : '');
    askConfirm(
      t('删除 {v0}？删除前会自动创建恢复点，删错了可到左侧「备份与恢复」点撤销。', { v0: names }),
      () => {
        void (async () => {
          await snapshotBeforeChange('删除书签前');
          const controller = new AbortController();
          setBatch({ label: t('正在删除书签'), done: 0, total: targets.length, controller });
          const res = await runBatch(targets, {
            concurrency: 4,
            signal: controller.signal,
            onProgress: (done, total) => setBatch({ label: t('正在删除书签'), done, total, controller }),
            worker: async (b) => {
              const rec = await deleteBookmarksWithRecord([b]);
              await pushOp(rec);
              return rec.id;
            },
          });
          reportBatchFailures(res.failed, res.processed, pushToast);
          const opIds = res.results.filter((x): x is string => typeof x === 'string');
          await pushAudit({ at: Date.now(), action: 'delete', count: res.processed, summary: t('删除 {v0} 条书签', { v0: res.processed }) });
          deselectMany(targets.map((b) => b.id));
          setBatch(null);
          await reload();
          if (res.cancelled) {
            pushToast(
              t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: targets.length }),
              opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
              t('已自动创建恢复点，可在「备份与恢复」还原'),
            );
          } else {
            pushToast(
              t('已删除 {v0} 条', { v0: res.processed }),
              opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
              t('已自动创建恢复点，可在「备份与恢复」还原'),
            );
          }
        })();
      },
      true,
      {
        bullets: [t('共 {v0} 条失效/问题书签将被删除', { v0: targets.length }), t('执行前自动创建恢复点，可撤销')],
        sample: targets.slice(0, 3).map((b) => b.title || b.url),
      },
    );
  };
  const removeSelected = () => removeTargets(selectedProblemBookmarks());

  /** 更新书签标题/网址；网址变了就清理旧 urlKey 的检查结果（否则同一 urlKey 会一直留在问题列表）。 */
  const applyUpdate = async (b: FlatBookmark, changes: { title?: string; url?: string }, verifiedOk: boolean) => {
    let rec;
    const opIds: string[] = [];
    const beforeMeta = useAppStore.getState().meta;
    if (changes.url !== undefined) {
      const currentMeta = beforeMeta;
      const res = await updateBookmarkUrlWithRecord(b, changes.url, { meta: currentMeta, verifiedOk, title: changes.title });
      rec = res.updateRec;
      if (res.metaRec) {
        await setMeta(res.meta);
        await pushOp(res.metaRec);
        opIds.push(res.metaRec.id);
      }
    } else {
      rec = await updateBookmarkWithRecord(b, changes);
    }
    await pushOp(rec);
    opIds.push(rec.id);
    await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: rec.summary });
    const editedKey = changes.url !== undefined ? (urlKey(changes.url) ?? b.urlKey) : b.urlKey;
    if (editedKey) {
      const prevChanges =
        (editedKey !== b.urlKey ? beforeMeta[editedKey]?.editedChanges : undefined) ?? beforeMeta[b.urlKey]?.editedChanges;
      const editedChanges = nextEditedChanges(prevChanges, { title: b.title, url: b.url }, changes);
      await updateMetaEntry(editedKey, {
        editedAt: Date.now(),
        editedTitle: changes.title !== undefined ? changes.title : b.title,
        editedChanges,
      });
    }
    return { rec, opIds };
  };

  const saveEdit = async (b: FlatBookmark) => {
    if (!editing || batch) return;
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
    const { opIds } = await applyUpdate(b, { title, url }, false);
    setEditing(null);
    await reload();
    pushToast(t('已保存修改'), opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined);
  };

  const updateTargets = (targets: FlatBookmark[]) => {
    if (batch) return;
    const updatable = targets.filter((b) => !!liveMeta[b.urlKey]?.check?.finalUrl);
    if (updatable.length === 0) {
      pushToast(t('选中的书签没有可更新的新地址'));
      return;
    }
    askConfirm(
      t('把 {v0} 个网址更新为新地址？', { v0: updatable.length }),
      () => {
        void (async () => {
          await snapshotBeforeChange('更新网址前');
          const controller = new AbortController();
          setBatch({ label: t('正在更新网址'), done: 0, total: updatable.length, controller });
          const res = await runBatch(updatable, {
            concurrency: 1,
            signal: controller.signal,
            onProgress: (done, total) => setBatch({ label: t('正在更新网址'), done, total, controller }),
            worker: async (b) => {
              const finalUrl = liveMeta[b.urlKey]?.check?.finalUrl;
              if (!finalUrl) return [] as string[];
              const { opIds: ids } = await applyUpdate(b, { url: finalUrl }, true);
              return ids;
            },
          });
          reportBatchFailures(res.failed, res.processed, pushToast);
          const opIds = res.results.flatMap((x) => x ?? []);
          await pushAudit({ at: Date.now(), action: 'update', count: res.processed, summary: t('更新重定向网址 {v0} 条', { v0: res.processed }) });
          deselectMany(targets.map((b) => b.id));
          setBatch(null);
          await reload();
          if (res.cancelled) {
            pushToast(
              t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: updatable.length }),
              opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
              t('已自动创建恢复点，可在「备份与恢复」还原'),
            );
          } else {
            pushToast(
              t('已更新 {v0} 个网址', { v0: res.processed }),
              opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
              t('已自动创建恢复点，可在「备份与恢复」还原'),
            );
          }
        })();
      },
      false,
      {
        bullets: [t('共 {v0} 条书签的网址将改为跳转后的新地址', { v0: updatable.length }), t('执行前自动创建恢复点，可撤销')],
        sample: updatable.slice(0, 3).map((b) => liveMeta[b.urlKey]?.check?.finalUrl ?? b.url),
      },
    );
  };
  const updateSelected = () => updateTargets(selectedProblemBookmarks());

  const markUsable = async (b: FlatBookmark, notify = true) => {
    const prevCheck = liveMeta[b.urlKey]?.check ?? null;
    const nextCheck = { status: 'ok' as const, checkedAt: Date.now() };
    const rec = {
      id: newOpId(),
      at: Date.now(),
      action: 'meta' as const,
      summary: t('标记为其实能用「{v0}」', { v0: b.title || b.url }),
      affected: [{ before: { urlKey: b.urlKey, check: prevCheck }, after: { urlKey: b.urlKey, check: nextCheck } }],
    };
    await updateMetaEntry(b.urlKey, { check: nextCheck });
    await pushOp(rec);
    await pushAudit({ at: Date.now(), action: 'meta', count: 1, summary: t('标记为其实能用：{v0}', { v0: b.title || b.url }) });
    if (notify) pushToast(t('已标记为能用，下次扫描不会再判失效'));
  };

  const markUsableTargets = (targets: FlatBookmark[]) => {
    if (targets.length === 0 || batch) return;
    void (async () => {
      const controller = new AbortController();
      setBatch({ label: t('正在标记为能用'), done: 0, total: targets.length, controller });
      try {
        const res = await runBatch(targets, {
          concurrency: 1,
          signal: controller.signal,
          onProgress: (done, total) => setBatch({ label: t('正在标记为能用'), done, total, controller }),
          worker: async (b) => {
            await markUsable(b, false);
            return b.id;
          },
        });
        reportBatchFailures(res.failed, res.processed, pushToast);
        const doneIds = res.results.filter((x): x is string => typeof x === 'string');
        deselectMany(doneIds);
        pushToast(
          res.cancelled
            ? t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: targets.length })
            : t('已标记为能用，下次扫描不会再判失效'),
        );
      } finally {
        setBatch(null);
      }
    })();
  };

  const unmarkUsable = (b: FlatBookmark) => {
    void (async () => {
      const app = useAppStore.getState();
      const currentCheck = app.meta[b.urlKey]?.check;
      const op = app.ops.find(
        (o) =>
          !o.undone &&
          o.action === 'meta' &&
          o.affected.some((item) => {
            const after = item.after as { urlKey?: string; check?: { status?: string; checkedAt?: number } } | null;
            return (
              after?.urlKey === b.urlKey &&
              after.check?.status === 'ok' &&
              after.check?.checkedAt === currentCheck?.checkedAt
            );
          }),
      );
      if (!op) {
        pushToast(t('找不到对应的标记记录，可在「备份与恢复」操作记录里撤销'));
        return;
      }
      try {
        await undo(op.id);
        pushToast(t('已取消标记，恢复为待确认'));
      } catch (err) {
        pushToast(t('撤销失败：{v0}', { v0: err instanceof Error ? err.message : String(err) }));
      }
    })();
  };

  const ignoreTargets = (targets: FlatBookmark[]) => {
    if (targets.length === 0 || batch) return;
    const nextMeta = { ...useAppStore.getState().meta };
    const affected: { before: { urlKey: string; ignored: boolean }; after: { urlKey: string; ignored: boolean } }[] = [];
    for (const b of targets) {
      if (!b.urlKey) continue;
      const prev = nextMeta[b.urlKey] ?? {};
      const prevIgnored = prev.ignored ?? false;
      if (prevIgnored) continue;
      nextMeta[b.urlKey] = { ...prev, ignored: true };
      affected.push({ before: { urlKey: b.urlKey, ignored: false }, after: { urlKey: b.urlKey, ignored: true } });
    }
    if (affected.length === 0) return;
    const rec = {
      id: newOpId(),
      at: Date.now(),
      action: 'meta' as const,
      summary: t('已忽略 {v0} 条，可在设置页取消', { v0: affected.length }),
      affected,
    };
    void (async () => {
      await setMeta(nextMeta);
      await pushOp(rec);
      await pushAudit({ at: Date.now(), action: 'ignore', count: affected.length, summary: rec.summary });
      deselectMany(targets.map((b) => b.id));
      pushToast(rec.summary, { label: t('撤销'), run: () => void undo(rec.id) });
    })();
  };
  const ignoreSelected = () => ignoreTargets(selectedProblemBookmarks());

  const recheckSelected = async () => {
    const targets = selectedProblemBookmarks();
    if (targets.length === 0 || batch) return;
    const perm = await requestScanPermissions();
    if (!perm.host) {
      pushToast(t('没有获得访问网站的权限，无法重新检测'));
      return;
    }
    await scanItems(targets);
    deselectMany(targets.map((b) => b.id));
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

  const isManualOk = (b: FlatBookmark): boolean => isManualUsableCheck(liveMeta[b.urlKey]?.check);
  const normalItems = byStatus.ok.filter((b) => !isManualOk(b));
  const problemTotal = byStatus.dead.length + byStatus.redirected.length + byStatus['needs-review'].length;
  const problemIds = new Set(
    [...groupItems('dead'), ...groupItems('redirected'), ...groupItems('needs-review')].map((b) => b.id),
  );
  const markedIds = new Set(markedItems.map((b) => b.id));
  const editedOutsideProblems = index.bookmarks.filter((b) => !problemIds.has(b.id) && !markedIds.has(b.id));

  const jumps = [
    { key: 'dead' as const, label: t('打不开'), count: byStatus.dead.length },
    { key: 'redirected' as const, label: t('网址已搬家'), count: byStatus.redirected.length },
    { key: 'needs-review' as const, label: t('待确认'), count: groupItems('needs-review').length },
    { key: 'other' as const, label: t('正常/跳过'), count: normalItems.length + byStatus.skipped.length },
  ].filter((j) => j.count > 0);

  const renderRow = (g: Group, b: FlatBookmark, extra?: ReactNode) => {
    const result = liveMeta[b.urlKey]?.check;
    const editedEntry = liveMeta[b.urlKey];
    const edited = !!editedEntry?.editedAt && (!editedEntry.editedTitle || editedEntry.editedTitle === b.title);
    if (editing?.id === b.id) {
      return (
        <Fragment key={b.id}>
        <div className="row !items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <input
              className="input w-full text-sm"
              value={editing.title}
              placeholder={t('标题')}
              aria-label={t('标题')}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            />
            <input
              className="input w-full text-sm"
              value={editing.url}
              placeholder={t('网址')}
              aria-label={t('网址')}
              onChange={(e) => setEditing({ ...editing, url: e.target.value })}
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-sm btn-primary" disabled={!!batch} onClick={() => void saveEdit(b)}>
                {t('保存')}</button>
              <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>
                {t('取消')}</button>
            </div>
          </div>
        </div>
        {extra}
        </Fragment>
      );
    }
    return (
      <Fragment key={b.id}>
      <div
        className="row !items-start cursor-pointer"
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest('button, a, input, select, textarea, label, summary')) return;
          toggle(b.id);
        }}
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-start gap-3">
          <input
            type="checkbox"
            className="mt-1.5 accent-[var(--accent)]"
            checked={selected.has(b.id)}
            onChange={() => toggle(b.id)}
            aria-label={t('选择 {v0}', { v0: b.title || b.url })}
          />
          <span className="min-w-0 flex-1 basis-56">
            <span className="flex flex-wrap items-center gap-2">
              <a
                href={b.url}
                target="_blank"
                rel="noopener noreferrer"
                title={t('在新标签页打开看看')}
                className="inline-flex h-7 min-w-0 items-center truncate text-sm font-medium leading-7 hover:text-[var(--accent-ink)] hover:underline"
                onClick={() => deselect(b.id)}
                onAuxClick={(e) => {
                  if (e.button === 1) deselect(b.id);
                }}
              >
                {b.title || b.url}
              </a>
            </span>
            <span className="meta-sep mt-0.5 block truncate text-xs text-[var(--text-3)]">
              <span title={b.url}>{b.url}</span>
              {g === 'redirected' ? <span>{t('网址已搬家')}</span> : result?.reasonCode ? <span>{reasonLabel(result.reasonCode)}</span> : null}
              {g === 'dead' && (result?.reasonCode === 'dns' || result?.reasonCode === 'refused') ? <span>{t('可能需要 VPN')}</span> : null}
              {result?.code ? <span>HTTP {result.code}</span> : null}
              {g === 'redirected' && result?.finalUrl ? <span>{t('新地址：')}{result.finalUrl}</span> : null}
            </span>
            {g !== 'redirected' && reasonHint(result?.reasonCode) && (
              <span className="mt-0.5 block truncate text-xs text-[var(--text-3)]">{reasonHint(result?.reasonCode)}</span>
            )}
            {result?.redirectChain && result.redirectChain.length > 1 && (
              <span className="mt-0.5 block break-all text-xs text-[var(--text-3)]">
                {t('跳转链：')}{result.redirectChain.join(' → ')}
              </span>
            )}
            <div>
              <BookmarkEditedBox
                changes={liveMeta[b.urlKey]?.editedChanges}
                title={b.title}
                url={b.url}
                tags={liveMeta[b.urlKey]?.tags}
                note={liveMeta[b.urlKey]?.note}
                alias={liveMeta[b.urlKey]?.alias}
              />
            </div>
          </span>
          {!selected.has(b.id) && (
            <span className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              {g === 'redirected' && result?.finalUrl && (
                <button
                  type="button"
                  disabled={!!batch}
                  className="btn btn-sm !h-7 !min-h-0 !py-0"
                  onClick={() => {
                    askConfirm(t('把「{v0}」的地址改成 {v1}？', { v0: b.title || b.url, v1: result.finalUrl ?? '' }), () => {
                      void (async () => {
                        const { opIds } = await applyUpdate(b, { url: result.finalUrl! }, true);
                        await reload();
                        pushToast(t('已更新为新地址'), opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined);
                      })();
                    });
                  }}
                >
                  {t('更新')}</button>
              )}
              {g === 'needs-review' && (
                <button type="button" disabled={!!batch} className="btn btn-sm !h-7 !min-h-0 !py-0" onClick={() => markUsable(b)}>
                  {t('其实能用')}</button>
              )}
              <BookmarkSearchButton title={b.title} url={b.url} edited={edited} disabled={!!batch} onOpen={() => deselect(b.id)} />
              <button
                type="button"
                disabled={!!batch}
                className="btn btn-sm !h-7 !min-h-0 !py-0"
                onClick={() => setEditing({ id: b.id, title: b.title, url: b.url })}
              >
                <Pencil size={13} aria-hidden />
                {t('编辑')}</button>
              <button
                type="button"
                disabled={!!batch}
                className="btn btn-sm !h-7 !min-h-0 !py-0"
                onClick={() => ignoreTargets([b])}
              >
                {t('忽略')}</button>
              <button
                type="button"
                disabled={!!batch}
                className="btn btn-danger btn-sm !h-7 !min-h-0 !py-0"
                onClick={() => removeTargets([b])}
              >
                <Trash2 size={13} aria-hidden />
                {t('删除')}</button>
            </span>
          )}
        </div>
      </div>
      {extra}
      </Fragment>
    );
  };

  const renderGroup = (g: Group, title: string) => {
    const items = groupItems(g);
    if (items.length === 0) return null;
    const ids = items.map((b) => b.id);
    const allSelected = ids.every((id) => selected.has(id));

    const sites = new Map<string, FlatBookmark[]>();
    for (const b of items) {
      const host = hostOf(b.url) || t('其他网站');
      const list = sites.get(host) ?? [];
      list.push(b);
      sites.set(host, list);
    }
    const siteEntries = [...sites.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));

    return (
      <div key={g} id={`scan-${g}`} className={`scroll-mt-4 ${highlight === `scan-${g}` ? 'row-highlight' : ''}`}>
        <Section
          title={t('{v0} {v1} 条', { v0: title, v1: items.length })}
          action={
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                if (!allSelected) {
                  setExpandedSites((prev) => {
                    const next = new Set(prev);
                    for (const [host] of siteEntries) next.add(`${g}:${host}`);
                    return next;
                  });
                }
                toggleMany(ids, allSelected);
              }}
            >
              {allSelected ? t('取消全选') : t('全选')}
            </button>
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
                      onClick={() => {
                        if (open) deselectMany(siteIds);
                        toggleSite(key);
                      }}
                    >
                      {open ? (
                        <ChevronDown size={15} strokeWidth={1.75} className="shrink-0 text-[var(--text-3)]" aria-hidden />
                      ) : (
                        <ChevronRight size={15} strokeWidth={1.75} className="shrink-0 text-[var(--text-3)]" aria-hidden />
                      )}
                      <span className="truncate text-sm font-medium">{host}</span>
                      <span className="badge shrink-0">{tn(list.length, '{v0} 条')}</span>
                      {siteSelected > 0 && <span className="badge badge-accent shrink-0">{t('已选 {v0}', { v0: siteSelected })}</span>}
                    </button>
                    <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-[var(--text-2)]">
                      <input
                        type="checkbox"
                        className="accent-[var(--accent)]"
                        checked={allSiteSelected}
                        onChange={() => {
                          if (!allSiteSelected) expandSite(key);
                          toggleMany(siteIds, allSiteSelected);
                        }}
                      />
                      {t('全选该网站')}</label>
                  </div>
                  {open && (
                    <div className="border-t" style={{ borderColor: 'var(--border)' }}>
                      {list.map((b) =>
                        renderRow(
                          g,
                          b,
                          b.id === lastSelectedId && selected.has(b.id) ? (
                            <div className="border-t" style={{ borderColor: 'var(--border)' }}>
                              {inlineBulkBar()}
                            </div>
                          ) : undefined,
                        ),
                      )}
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

  const selectedTargets = selectedProblemBookmarks();
  const selectedProblemCount = selectedTargets.length;
  const singleSelected = selectedProblemCount === 1 ? selectedTargets[0] : null;
  const singleEntry = singleSelected ? liveMeta[singleSelected.urlKey] : undefined;
  const singleEdited =
    !!singleEntry?.editedAt && (!singleEntry.editedTitle || singleEntry.editedTitle === singleSelected?.title);
  const hasUpdateTarget = selectedTargets.some((b) => !!liveMeta[b.urlKey]?.check?.finalUrl);
  const bulkActions: BulkAction[] = [];
  for (const actionId of bulkActionsFor('dead', selectedProblemCount)) {
    if (actionId === 'edit') {
      bulkActions.push({
        id: 'edit',
        label: t('编辑'),
        icon: <Pencil size={13} aria-hidden />,
        disabled: !singleSelected || !!batch,
        onClick: () => {
          if (singleSelected) setEditing({ id: singleSelected.id, title: singleSelected.title, url: singleSelected.url });
        },
      });
    } else if (actionId === 'search') {
      bulkActions.push({
        id: 'search',
        label: singleEdited ? t('已编辑') : t('搜索'),
        icon: singleEdited ? <Check size={13} aria-hidden /> : <Search size={13} aria-hidden />,
        ok: singleEdited,
        disabled: !singleSelected,
        onClick: () => {
          if (singleSelected) {
            openBookmarkSearch(
              settings.ui.searchEngine,
              settings.ui.customSearchUrl,
              singleSelected.title,
              singleSelected.url,
            );
            deselect(singleSelected.id);
          }
        },
      });
    } else if (actionId === 'ok') {
      bulkActions.push({
        id: 'ok',
        label: t('其实能用'),
        disabled: !!batch || scan.status === 'running',
        onClick: () => markUsableTargets(selectedTargets),
      });
    } else if (actionId === 'update') {
      bulkActions.push({
        id: 'update',
        label: t('更新所选 {v0}', { v0: selectedProblemCount }),
        icon: <RefreshCw size={13} aria-hidden />,
        disabled: !hasUpdateTarget || !!batch || scan.status === 'running',
        onClick: updateSelected,
      });
    } else if (actionId === 'recheck') {
      bulkActions.push({
        id: 'recheck',
        label: t('重新检测 {v0}', { v0: selectedProblemCount }),
        disabled: !!batch || scan.status === 'running',
        onClick: () => void recheckSelected(),
      });
    } else if (actionId === 'ignore') {
      bulkActions.push({
        id: 'ignore',
        label: t('忽略 {v0}', { v0: selectedProblemCount }),
        disabled: !!batch || scan.status === 'running',
        onClick: ignoreSelected,
      });
    } else if (actionId === 'delete') {
      bulkActions.push({
        id: 'delete',
        label: t('删除所选 {v0}', { v0: selectedProblemCount }),
        icon: <Trash2 size={13} aria-hidden />,
        danger: true,
        disabled: !!batch || scan.status === 'running',
        onClick: removeSelected,
      });
    }
  }

  const inlineBulkBar = () =>
    selectedProblemCount > 0 ? (
      <BulkBar inline count={selectedProblemCount} actions={bulkActions} onClear={() => setSelected(new Set())} />
    ) : null;

  return (
    <div className="page">
      <PageHeader title={t('链接检查')} subtitle={t('扫描书签网址，结果实时更新')}>
        {(scan.status === 'idle' || scan.status === 'done') && (
          <>
            <button type="button" className="btn btn-primary" onClick={() => void beginScan()} disabled={index.bookmarks.length === 0}>
              <Play size={14} strokeWidth={1.75} aria-hidden />
              {t('开始扫描')}</button>
            <button type="button" className="btn" onClick={() => void scanStale()} disabled={index.bookmarks.length === 0}>
              {t('抽查最久没查的 50 条')}</button>
          </>
        )}
        {running && (
          <button type="button" className="btn" onClick={scan.pause}>
            {t('暂停')}</button>
        )}
        {paused && (
          <button type="button" className="btn btn-primary" onClick={scan.resume}>
            {t('继续扫描')}</button>
        )}
        {(running || paused) && (
          <button type="button" className="btn btn-danger" onClick={scan.cancel}>
            {t('放弃本次')}</button>
        )}
      </PageHeader>

      {excludedCount > 0 && (
        <div className="notice text-xs">
          {tn(excludedCount, '已跳过 {v0} 个域名')}
        </div>
      )}

      {batch && (
        <BatchProgress
          done={batch.done}
          total={batch.total}
          label={batch.label}
          onCancel={() => batch.controller.abort()}
        />
      )}

      <ThreeState loading={loading} error={error} empty={index.bookmarks.length === 0} emptyText={t('还没有书签可以扫描')} onRetry={() => void reload()}>
        <>
          {(running || paused || scan.status === 'done') && (
            <div className="card">
              <div className="card-body" aria-live="polite">
                <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-3)]">
                  <span>
                    {paused ? t('上次的检查还没做完：') : ''}{t('已检查 {v0} / {v1}', { v0: scan.done, v1: scan.total })}
                  </span>
                  <span>{pct}%</span>
                </div>
                <ProgressBar percent={pct} />
                {running && (() => {
                  const elapsed = scan.elapsedMs + (scan.startedAt ? Math.max(0, now - scan.startedAt) : 0);
                  const eta = formatEta(scan.done, scan.total, elapsed);
                  return eta ? (
                    <div className="mt-1.5 text-xs text-[var(--text-3)]">{t('预计剩余 {v0}', { v0: eta })}</div>
                  ) : null;
                })()}
                {running && scan.currentUrl && (
                  <div className="mt-2 truncate text-xs text-[var(--text-3)]">{t('正在检查：')}{scan.currentUrl}</div>
                )}
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--text-3)]">
                  <span>{t('并发 {v0}', { v0: config.concurrency })}</span>
                  <span>{t('超时 {v0} 秒', { v0: Math.round(config.timeout / 1000) })}</span>
                  <span>{config.checkIntranet ? t('检查内网') : t('跳过内网')}</span>
                  <span>{config.followRedirects ? t('跟随跳转') : t('不跟随跳转')}</span>
                </div>
              </div>
            </div>
          )}

          {scan.lastDiff && scan.lastDiffIds && (
            <div className="card">
              <div className="card-body flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-[var(--text-3)]">{t('本次扫描结果')}</div>
                  <div className="text-sm font-semibold">
                    {t('新增失效 {v0} · 网址已搬家 {v1} · 待确认 {v2} · 已恢复 {v3}', {
                      v0: scan.lastDiff.newDead,
                      v1: scan.lastDiff.newRedirected,
                      v2: scan.lastDiff.newNeedsReview,
                      v3: scan.lastDiff.recovered,
                    })}
                  </div>
                </div>
                {scan.lastDiffIds.dead.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => removeTargets(scan.lastDiffIds!.dead.map((id) => index.bookmarksById.get(id)).filter((b): b is FlatBookmark => !!b))}
                  >
                    {t('删除 {v0} 条打不开', { v0: scan.lastDiffIds.dead.length })}</button>
                )}
                {scan.lastDiffIds.redirected.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => updateTargets(scan.lastDiffIds!.redirected.map((id) => index.bookmarksById.get(id)).filter((b): b is FlatBookmark => !!b))}
                  >
                    {t('更新 {v0} 条搬家', { v0: scan.lastDiffIds.redirected.length })}</button>
                )}
                {scan.lastDiffIds.needsReview.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => ignoreTargets(scan.lastDiffIds!.needsReview.map((id) => index.bookmarksById.get(id)).filter((b): b is FlatBookmark => !!b))}
                  >
                    {t('忽略 {v0} 条待确认', { v0: scan.lastDiffIds.needsReview.length })}</button>
                )}
                <button type="button" className="btn btn-sm" onClick={() => scrollToGroup(scan.lastDiffIds!.dead.length > 0 ? 'dead' : scan.lastDiffIds!.redirected.length > 0 ? 'redirected' : scan.lastDiffIds!.needsReview.length > 0 ? 'needs-review' : 'other')}>
                  {t('查看详情')}</button>
              </div>
            </div>
          )}

          <div className="scan-stats grid grid-cols-2 gap-3 sm:grid-cols-5">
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

          <div className={jumps.length > 0 ? 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[168px_minmax(0,1fr)]' : undefined}>
            {jumps.length > 0 && (
              <nav className="card flex flex-wrap gap-1 p-2 lg:sticky lg:top-0 lg:flex-col" aria-label={t('跳到分组')}>
                {jumps.map((j) => (
                  <button
                    key={j.key}
                    type="button"
                    className="nav-item !min-h-8 !py-1.5 text-xs"
                    onClick={() => scrollToGroup(j.key)}
                  >
                    <span className="min-w-0 flex-1 text-left">{j.label}</span>
                    <span className="shrink-0 tabular-nums text-[var(--text-3)]">{j.count}</span>
                  </button>
                ))}
              </nav>
            )}
            <div className="flex min-w-0 flex-col gap-5">
              {siteDown.length > 0 && (
                <div className="notice !border-[var(--danger)] text-xs">
                  <span>
                    {t('整个网站当前无法访问：')}{siteDown.map((s) => `${s.host}（${s.dead}/${s.total}）`).join('、')}
                  </span>
                </div>
              )}

              {renderGroup('dead', t('打不开的书签'))}
              {renderGroup('redirected', t('网址已搬家'))}
              {renderGroup('needs-review', t('需要你确认是否可用'))}

              {problemTotal === 0 && (
                <EmptyState
                  icon={Check}
                  title={running || paused ? t('正在检查，结果会实时显示在这里') : t('还没有需要处理的链接')}
                  action={
                    running || paused
                      ? undefined
                      : { label: t('去总览'), onClick: () => setRoute('overview') }
                  }
                />
              )}

              {(normalItems.length > 0 || byStatus.skipped.length > 0) && (
                <div id="scan-other" className="scroll-mt-4">
                  <Section title={t('其他结果')}>
                    <details open={otherOpen} onToggle={(e) => setOtherOpen(e.currentTarget.open)}>
                      <summary className="cursor-pointer text-sm text-[var(--text-2)]">
                        {t('正常 {v0} 条，已跳过 {v1} 条', { v0: normalItems.length, v1: byStatus.skipped.length })}</summary>
                      <div className="panel mt-3">
                        {normalItems.slice(0, 100).map((b) => (
                          <div key={b.id} className="row !py-1.5 text-xs">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{b.title || b.url}</span>
                              <span className="block truncate text-[var(--text-3)]" title={b.url}>{b.url}</span>
                            </span>
                            <span className="shrink-0 text-[var(--text-3)]">{t('正常')}</span>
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

              <EditedBookmarksSection bookmarks={editedOutsideProblems} />
              {markedItems.length > 0 && (
                <Section title={tn(markedItems.length, '已标记能用 {v0} 条')}>
                  <div className="panel max-h-72 overflow-y-auto">
                    {markedItems.map((b) => (
                      <div key={b.id} className="row !items-start">
                        <span className="min-w-0 flex-1 text-xs">
                          <a
                            href={b.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block truncate text-sm font-medium hover:text-[var(--accent-ink)] hover:underline"
                          >
                            {b.title || b.url}
                          </a>
                          <span className="block truncate text-xs text-[var(--text-3)]" title={b.url}>
                            {b.url}
                          </span>
                          <div>
                            <BookmarkEditedBox
                              changes={liveMeta[b.urlKey]?.editedChanges}
                              title={b.title}
                              url={b.url}
                              tags={liveMeta[b.urlKey]?.tags}
                              note={liveMeta[b.urlKey]?.note}
                              alias={liveMeta[b.urlKey]?.alias}
                            />
                          </div>
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm !h-7 !min-h-0 !py-0"
                          disabled={!!batch}
                          title={t('点击取消标记')}
                          onClick={() => unmarkUsable(b)}
                        >
                          {t('已标记能用（取消）')}
                        </button>
                      </div>
                    ))}
                  </div>
                </Section>
              )}
            </div>
          </div>
        </>
      </ThreeState>
    </div>
  );
}
