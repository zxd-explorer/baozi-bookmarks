import { getLang, localeTag, t, tn } from '../../core/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Folder, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { BulkBar, type BulkAction } from '../components/BulkBar';
import { BookmarkEditedBox } from '../components/BookmarkEditedBox';
import { nextEditedChanges } from '../../core/edited';
import { TabStrip } from '../components/TabStrip';
import { BatchProgress } from '../components/BatchProgress';
import { reportBatchFailures, runBatch } from '../lib/batch';
import { bookmarksInFolder, displayTitle, matchesStatusFilter, type BookmarkStatusFilter } from '../../core/bookmarks-view';
import { deleteBookmarksWithRecord, moveBookmarksWithRecord, tagBookmarksWithRecord, updateBookmarkWithRecord, updateBookmarkUrlWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { createBookmark, firstRootFolderId, moveBookmark } from '../lib/chrome-bookmarks';
import { hostOf, parseHttpUrl, urlKey } from '../../core/url';
import { buildBookmarkHash, parseBookmarkQuery } from '../../core/bookmark-query';
import { parseRoute } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';
import { pushRecent } from '../../core/recent';
import { undoAll } from '../lib/undo-many';
import { tagColorClass } from '../../core/tags';
import { groupDuplicates } from '../../core/dedupe';
import { newOpId } from '../../core/undo';
import { PageHeader } from '../components/PageHeader';
import { ThreeState } from '../components/ThreeState';
import { EmptyState } from '../components/EmptyState';
import { Dialog } from '../components/Dialog';
import type { FlatBookmark, FlatFolder } from '../../core/types';

const MODES: { id: 'title' | 'title_domain' | 'title_url'; label: string }[] = [
  { id: 'title', label: '仅标题' },
  { id: 'title_domain', label: '标题 + 域名' },
  { id: 'title_url', label: '标题 + 网址' },
];

const STATUS_OPTIONS: BookmarkStatusFilter[] = ['all', 'ok', 'dead', 'review', 'unscanned', 'dup', 'untagged'];

const LEGACY_STATUS_FILTER: Record<string, BookmarkStatusFilter> = {
  全部: 'all',
  正常: 'ok',
  失效: 'dead',
  待确认: 'review',
  未扫描: 'unscanned',
  重复: 'dup',
  未归类: 'untagged',
};

function normalizeStatusFilter(value?: string): BookmarkStatusFilter {
  if (value && (STATUS_OPTIONS as string[]).includes(value)) return value as BookmarkStatusFilter;
  return (value && LEGACY_STATUS_FILTER[value]) || 'all';
}

function modeLabel(m: (typeof MODES)[number]): string {
  if (m.id === 'title') return t('仅标题');
  if (m.id === 'title_domain') return t('标题 + 域名');
  return t('标题 + 网址');
}

function filterStatusLabel(s: BookmarkStatusFilter): string {
  switch (s) {
    case 'all':
      return t('全部状态');
    case 'ok':
      return t('正常');
    case 'dead':
      return t('失效');
    case 'review':
      return t('待确认');
    case 'unscanned':
      return t('未扫描');
    case 'dup':
      return t('重复');
    case 'untagged':
      return t('未归类');
  }
}

export function BookmarksPage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setMeta = useAppStore((s) => s.setMeta);
  const updateMetaEntry = useAppStore((s) => s.updateMetaEntry);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const undo = useAppStore((s) => s.undo);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const pendingFilter = useUiStore((s) => s.bookmarkFilter);
  const setBookmarkFilter = useUiStore((s) => s.setBookmarkFilter);
  const focus = useUiStore((s) => s.focus);
  const setFocus = useUiStore((s) => s.setFocus);
  const setRoute = useUiStore((s) => s.setRoute);

  const initialQuery = useMemo(() => {
    const hash = typeof location !== 'undefined' ? location.hash : '';
    const parsed = parseBookmarkQuery(hash);
    const hasQuery =
      parseRoute(hash) === 'bookmarks' &&
      (parsed.folderId !== null ||
        parsed.search !== '' ||
        parsed.domain !== '' ||
        parsed.tag !== '' ||
        parsed.status !== 'all' ||
        parsed.focus !== null);
    return { parsed, fromUrl: hasQuery };
  }, []);
  const [folderId, setFolderId] = useState<string | null>(() =>
    initialQuery.fromUrl ? initialQuery.parsed.folderId : null,
  );
  const [search, setSearch] = useState(() =>
    initialQuery.fromUrl ? initialQuery.parsed.search : pendingFilter?.search ?? '',
  );
  const [domainFilter, setDomainFilter] = useState(() =>
    initialQuery.fromUrl ? initialQuery.parsed.domain : pendingFilter?.domain ?? '',
  );
  const [tagFilter, setTagFilter] = useState(() =>
    initialQuery.fromUrl ? initialQuery.parsed.tag : pendingFilter?.tag ?? '',
  );
  const [statusFilter, setStatusFilter] = useState<BookmarkStatusFilter>(() =>
    initialQuery.fromUrl
      ? (initialQuery.parsed.status as BookmarkStatusFilter)
      : normalizeStatusFilter(pendingFilter?.status),
  );
  const [urlFocus, setUrlFocus] = useState<string | null>(() => initialQuery.parsed.focus);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchorVisible, setAnchorVisible] = useState(true);
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; title: string; url: string; tags: string } | null>(null);
  const [moving, setMoving] = useState<{ id: string; to: string } | null>(null);
  const [batchTag, setBatchTag] = useState('');
  const [creating, setCreating] = useState<{ title: string; url: string; folderId: string } | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [showRecent, setShowRecent] = useState(false);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [batch, setBatch] = useState<{ label: string; done: number; total: number; controller: AbortController } | null>(null);
  useNavProgress('bookmarks', batch ? { done: batch.done, total: batch.total } : null);
  const parentRef = useRef<HTMLDivElement>(null);

  // 一次性跳转筛选已用于初始化后立即消费，后续回到 #/bookmarks 不再复活旧筛选
  useEffect(() => {
    if (useUiStore.getState().bookmarkFilter) setBookmarkFilter(null);
  }, [setBookmarkFilter]);

  // 筛选状态同步进 URL（replaceState 不触发路由跳转，刷新后保持）
  useEffect(() => {
    if (typeof history === 'undefined' || typeof location === 'undefined') return;
    if (parseRoute(location.hash) !== 'bookmarks') return;
    const hash = buildBookmarkHash({
      folderId,
      search,
      domain: domainFilter,
      tag: tagFilter,
      status: statusFilter,
      focus: urlFocus,
    });
    if (location.hash !== hash) history.replaceState(null, '', hash);
  }, [folderId, search, domainFilter, tagFilter, statusFilter, urlFocus]);

  // 前进/后退时还原筛选状态
  useEffect(() => {
    const apply = () => {
      if (typeof location === 'undefined' || parseRoute(location.hash) !== 'bookmarks') return;
      const q = parseBookmarkQuery(location.hash);
      const hasQuery =
        q.folderId !== null || q.search !== '' || q.domain !== '' || q.tag !== '' || q.status !== 'all' || q.focus !== null;
      if (!hasQuery) {
        const pf = useUiStore.getState().bookmarkFilter;
        if (pf) {
          setSearch(pf.search ?? '');
          setDomainFilter(pf.domain ?? '');
          setTagFilter(pf.tag ?? '');
          setStatusFilter(normalizeStatusFilter(pf.status));
          setFolderId(null);
          setUrlFocus(null);
          useUiStore.getState().setBookmarkFilter(null);
          return;
        }
      }
      setFolderId(q.folderId);
      setSearch(q.search);
      setDomainFilter(q.domain);
      setTagFilter(q.tag);
      setStatusFilter(q.status as BookmarkStatusFilter);
      setUrlFocus(q.focus);
    };
    window.addEventListener('popstate', apply);
    window.addEventListener('hashchange', apply);
    return () => {
      window.removeEventListener('popstate', apply);
      window.removeEventListener('hashchange', apply);
    };
  }, []);

  // 右键菜单/外部跳转带来的 focus=<bookmarkId>
  useEffect(() => {
    if (!urlFocus || index.bookmarks.length === 0) return;
    const b = index.bookmarksById.get(urlFocus);
    if (b) {
      setFolderId(b.folderId);
      setSearch('');
      setDomainFilter('');
      setTagFilter('');
      setStatusFilter('all');
      setHighlightId(b.id);
    }
    setUrlFocus(null);
  }, [urlFocus, index]);

  const commitRecentSearch = (value = search) => {
    const q = value.trim();
    if (!q) return;
    void useAppStore.getState().updateSettings((current) => {
      const next = pushRecent(current.ui.recentSearches ?? [], q, 10);
      if (JSON.stringify(next) === JSON.stringify(current.ui.recentSearches ?? [])) return current;
      return { ...current, ui: { ...current.ui, recentSearches: next } };
    });
  };
  const recentSearches = settings.ui.recentSearches ?? [];

  useEffect(() => {
    setSelected((prev) => (prev.size === 0 ? prev : new Set()));
    setMoving((prev) => (prev ? null : prev));
  }, [folderId, search, domainFilter, tagFilter, statusFilter]);
  const mode = settings.ui.displayMode;

  const dupKeys = useMemo(() => new Set(groupDuplicates(index, meta).map((g) => g.key)), [index, meta]);
  const domains = useMemo(() => {
    const set = new Set<string>();
    for (const b of index.bookmarks) set.add(hostOf(b.url) || t('其他'));
    return [...set].sort();
  }, [index, getLang()]);
  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const e of Object.values(meta)) for (const t of e.tags ?? []) set.add(t);
    return [...set].sort();
  }, [meta]);

  const list = useMemo(() => {
    const base = bookmarksInFolder(index, folderId);
    const q = search.trim().toLowerCase();
    return base.filter((b) => {
      if (q && !`${b.title} ${b.url} ${b.folderPath}`.toLowerCase().includes(q)) return false;
      if (domainFilter && (hostOf(b.url) || t('其他')) !== domainFilter) return false;
      const entry = meta[b.urlKey];
      if (tagFilter === '__none__') {
        if ((entry?.tags?.length ?? 0) > 0) return false;
      } else if (tagFilter && !(entry?.tags ?? []).includes(tagFilter)) return false;
      if (!matchesStatusFilter(statusFilter, b, meta, dupKeys)) return false;
      return true;
    });
  }, [index, folderId, search, domainFilter, tagFilter, statusFilter, meta, dupKeys, getLang()]);

  const virtualizer = useVirtualizer({
    count: list.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 76,
    overscan: 8,
  });

  useEffect(() => {
    if (!focus || focus.kind !== 'bookmark') return;
    const b = index.bookmarksById.get(focus.id);
    if (b) {
      setFolderId(b.folderId);
      setSearch('');
      setDomainFilter('');
      setTagFilter('');
      setStatusFilter('all');
      setHighlightId(b.id);
    }
    setFocus(null);
  }, [focus, index, setFocus]);

  useEffect(() => {
    if (!highlightId) return;
    const idx = list.findIndex((b) => b.id === highlightId);
    if (idx >= 0) virtualizer.scrollToIndex(idx, { align: 'center' });
    const timer = window.setTimeout(() => setHighlightId(null), 1400);
    return () => window.clearTimeout(timer);
  }, [highlightId, list, virtualizer]);

  const folders = index.folders;
  const currentFolder = folderId ? (index.foldersById.get(folderId) ?? null) : null;
  const crumbs = useMemo(() => {
    if (!currentFolder) return [] as typeof index.folders;
    const chain: typeof index.folders = [];
    const seen = new Set<string>();
    let cur: (typeof index.folders)[number] | undefined = currentFolder;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur);
      cur = index.foldersById.get(cur.parentId);
    }
    return chain;
  }, [currentFolder, index]);
  const goUp = () => {
    if (!currentFolder) return;
    const parent = index.foldersById.get(currentFolder.parentId);
    setFolderId(parent ? parent.id : null);
  };

  const moveFolderTo = async (src: FlatFolder, target: FlatFolder) => {
    if (src.id === target.id || target.id === src.parentId || target.path.startsWith(`${src.path}/`)) return;
    await moveBookmark(src.id, target.id);
    const rec = {
      id: newOpId(),
      at: Date.now(),
      action: 'move' as const,
      summary: t('移动文件夹「{v0}」到「{v1}」', { v0: src.title, v1: target.path }),
      affected: [
        { bookmarkId: src.id, parentId: src.parentId, before: { parentId: src.parentId }, after: { parentId: target.id } },
      ],
    };
    await pushOp(rec);
    await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: t('移动文件夹「{v0}」到「{v1}」', { v0: src.title, v1: target.path }) });
    await reload();
    pushToast(t('已移动文件夹到「{v0}」', { v0: target.path }), { label: t('撤销'), run: () => void undo(rec.id) });
  };

  const askMoveFolder = (src: FlatFolder) => {
    const targets = index.folders.filter(
      (f) => f.id !== src.id && f.id !== src.parentId && !f.path.startsWith(`${src.path}/`),
    );
    if (targets.length === 0) {
      pushToast(t('没有其他文件夹'));
      return;
    }
    let targetId = targets[0].id;
    askConfirm(
      t('把「{v0}」移到所选文件夹？', { v0: src.title || t('未命名') }),
      () => {
        const target = index.foldersById.get(targetId);
        if (target) void moveFolderTo(src, target);
      },
      false,
      {
        select: {
          label: t('选择目标文件夹…'),
          value: targetId,
          options: targets.map((f) => ({ value: f.id, label: f.path || f.title })),
          onChange: (v) => {
            targetId = v;
          },
        },
      },
    );
  };

  const handleDrop = (targetFolderId: string) => (e: React.DragEvent) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('application/x-baozi');
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as { type: 'bookmark' | 'folder'; id: string };
      const target = index.foldersById.get(targetFolderId);
      if (!target) return;
      if (data.type === 'bookmark') {
        const b = index.bookmarksById.get(data.id);
        if (!b || b.parentId === targetFolderId) return;
        void (async () => {
          const rec = await moveBookmarksWithRecord([b], targetFolderId);
          await pushOp(rec);
          await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: t('拖拽移动「{v0}」到「{v1}」', { v0: b.title || b.url, v1: target.path }) });
          await reload();
          pushToast(t('已移动到「{v0}」', { v0: target.path }));
        })();
      } else if (data.type === 'folder') {
        const src = index.foldersById.get(data.id);
        if (!src || data.id === targetFolderId || target.path.startsWith(`${src.path}/`)) return;
        void moveFolderTo(src, target);
      }
    } catch {
      // ignore malformed drag data
    }
  };

  useEffect(() => {
    if (lastSelectedId && selected.has(lastSelectedId)) return;
    setLastSelectedId(selected.size ? [...selected][0] : null);
  }, [selected, lastSelectedId]);

  useEffect(() => {
    if (selected.size === 0 || !lastSelectedId) {
      setAnchorVisible(true);
      return;
    }
    const scroller = parentRef.current;
    if (!scroller) {
      setAnchorVisible(true);
      return;
    }
    const check = () => {
      const idx = list.findIndex((b) => b.id === lastSelectedId);
      if (idx < 0) {
        setAnchorVisible(false);
        return;
      }
      const row = scroller.querySelector<HTMLElement>(`[data-index="${idx}"]`);
      if (!row) {
        setAnchorVisible(false);
        return;
      }
      const r = row.getBoundingClientRect();
      const host = scroller.getBoundingClientRect();
      setAnchorVisible(r.bottom > host.top && r.top < host.bottom);
    };
    check();
    scroller.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(scroller);
    return () => {
      scroller.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      ro?.disconnect();
    };
  }, [selected, lastSelectedId, list, editing, moving, batch]);

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else {
      next.add(id);
      setLastSelectedId(id);
    }
    setSelected(next);
  };

  const toggleAll = () => {
    const all = list.every((b) => selected.has(b.id));
    if (all) setSelected(new Set());
    else {
      setSelected(new Set(list.map((b) => b.id)));
      setLastSelectedId(list[0]?.id ?? null);
    }
  };

  const selectedBookmarks = () => index.bookmarks.filter((b) => selected.has(b.id));

  const saveEdit = (b: FlatBookmark) => {
    if (!editing) return;
    const rawTitle = editing.title.trim();
    const rawUrl = editing.url.trim();
    const changes: { title?: string; url?: string } = {};
    if (rawTitle !== b.title) changes.title = rawTitle;
    if (rawUrl !== b.url) changes.url = rawUrl;
    if (changes.url !== undefined && !parseHttpUrl(rawUrl)) {
      pushToast(t('网址无效，需要以 http:// 或 https:// 开头'));
      return;
    }
    const targetKey = changes.url !== undefined ? (urlKey(rawUrl) ?? b.urlKey) : b.urlKey;
    const tags = editing.tags
      .split(/[，,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    askConfirm(
      t('保存修改？可在「备份与恢复」里撤销。'),
      () => {
        void (async () => {
          const opIds: string[] = [];
          const beforeMeta = useAppStore.getState().meta;
          const beforeEntry = beforeMeta[b.urlKey] ?? {};
          const beforeTags = beforeEntry.tags ?? [];
          const tagsChanged = JSON.stringify(beforeTags) !== JSON.stringify(tags);
          if (changes.url !== undefined) {
            const currentMeta = useAppStore.getState().meta;
            const res = await updateBookmarkUrlWithRecord(b, rawUrl, { meta: currentMeta, verifiedOk: false, title: changes.title });
            await pushOp(res.updateRec);
            opIds.push(res.updateRec.id);
            if (res.metaRec) {
              await setMeta(res.meta);
              await pushOp(res.metaRec);
              opIds.push(res.metaRec.id);
            }
            await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: res.updateRec.summary });
          } else if (changes.title !== undefined) {
            const rec = await updateBookmarkWithRecord(b, { title: changes.title });
            await pushOp(rec);
            opIds.push(rec.id);
            await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: rec.summary });
          }
          if (targetKey) {
            const currentMeta = useAppStore.getState().meta;
            const prevTags = currentMeta[targetKey]?.tags ?? [];
            if (JSON.stringify(prevTags) !== JSON.stringify(tags)) {
              const nextMeta = { ...currentMeta, [targetKey]: { ...(currentMeta[targetKey] ?? {}), tags } };
              await setMeta(nextMeta);
              const tagRec = {
                id: newOpId(),
                at: Date.now(),
                action: 'tag' as const,
                summary: t('修改「{v0}」的标签', { v0: b.title || b.url }),
                affected: [
                  {
                    bookmarkId: b.id,
                    before: { urlKey: targetKey, tags: prevTags },
                    after: { urlKey: targetKey, tags },
                  },
                ],
              };
              await pushOp(tagRec);
              opIds.push(tagRec.id);
              await pushAudit({ at: Date.now(), action: 'tag', count: 1, summary: tagRec.summary });
            }
          }
          if (changes.title !== undefined || changes.url !== undefined || tagsChanged) {
            const editedKey = changes.url !== undefined ? (urlKey(rawUrl) ?? b.urlKey) : b.urlKey;
            if (editedKey) {
              const prevChanges =
                (editedKey !== b.urlKey ? beforeMeta[editedKey]?.editedChanges : undefined) ??
                beforeMeta[b.urlKey]?.editedChanges;
              const editedInput = { ...changes, ...(tagsChanged ? { tags } : {}) };
              await updateMetaEntry(editedKey, {
                editedAt: Date.now(),
                editedTitle: changes.title ?? b.title,
                editedChanges: nextEditedChanges(
                  prevChanges,
                  {
                    title: b.title,
                    url: b.url,
                    tags: beforeTags,
                    note: beforeEntry.note ?? '',
                    alias: beforeEntry.alias ?? '',
                  },
                  editedInput,
                ),
              });
            }
          }
          await reload();
          setEditing(null);
          pushToast(t('已保存修改'), opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined);
        })();
      },
    );
  };

  const doMove = (b: FlatBookmark) => {
    if (!moving || !moving.to || moving.id !== b.id) return;
    const target = index.foldersById.get(moving.to);
    if (!target) return;
    askConfirm(t('把「{v0}」移到「{v1}」？', { v0: b.title || b.url, v1: target.path }), () => {
      void (async () => {
        const rec = await moveBookmarksWithRecord([b], target.id);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: rec.summary });
        await reload();
        setMoving(null);
        pushToast(t('已移动到「{v0}」', { v0: target.path }), { label: t('撤销'), run: () => void undo(rec.id) });
        const domain = hostOf(b.url);
        if (domain) {
          askConfirm(t('要把「{v0} → {v1}」保存为规则吗？下次自动归类。', { v0: domain, v1: target.title }), () => {
            void (async () => {
              const rules = useAppStore.getState().rules;
              await useAppStore.getState().setRules([
                ...rules,
                { id: `rule-${Date.now()}`, match: { domain }, action: { folder: target.path }, enabled: true },
              ]);
              pushToast(t('已保存为规则'));
            })();
          });
        }
      })();
    });
  };

  const doDelete = (b: FlatBookmark) => {
    askConfirm(t('删除「{v0}」？删除前会自动创建恢复点，可在操作记录里撤销。', { v0: b.title || b.url }), () => {
      void (async () => {
        await snapshotBeforeChange('删除书签前');
        const rec = await deleteBookmarksWithRecord([b]);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: 1, summary: rec.summary });
        await reload();
        pushToast(t('已删除'), { label: t('撤销'), run: () => void undo(rec.id) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
      })();
    }, true);
  };

  const runBatchToast = (cancelled: boolean, done: number, total: number, opIds: string[], okText: string) => {
    if (cancelled) {
      pushToast(
        t('已取消，完成 {v0}/{v1}，可撤销', { v0: done, v1: total }),
        opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
        t('已自动创建恢复点，可在「备份与恢复」还原'),
      );
    } else if (opIds.length > 0) {
      pushToast(okText, { label: t('撤销'), run: () => void undoAll(opIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
    }
  };

  const batchMove = () => {
    if (!moving || !moving.to) return;
    const target = index.foldersById.get(moving.to);
    const targets = selectedBookmarks();
    if (!target || targets.length === 0) return;
    askConfirm(
      t('把 {v0} 条书签移到「{v1}」？', { v0: targets.length, v1: target.path }),
      () => {
        void (async () => {
          await snapshotBeforeChange('批量移动书签前');
          const controller = new AbortController();
          setBatch({ label: t('正在移动书签'), done: 0, total: targets.length, controller });
          const res = await runBatch(targets, {
            concurrency: 4,
            signal: controller.signal,
            onProgress: (done, total) => setBatch({ label: t('正在移动书签'), done, total, controller }),
            worker: async (b) => {
              const rec = await moveBookmarksWithRecord([b], target.id);
              await pushOp(rec);
              return rec.id;
            },
          });
          reportBatchFailures(res.failed, res.processed, pushToast);
          const opIds = res.results.filter((x): x is string => typeof x === 'string');
          await pushAudit({ at: Date.now(), action: 'move', count: res.processed, summary: t('批量移动书签 {v0} 条到「{v1}」', { v0: res.processed, v1: target.path }) });
          setSelected(new Set());
          setMoving(null);
          setBatch(null);
          await reload();
          runBatchToast(res.cancelled, res.processed, targets.length, opIds, tn(res.processed, '已移动 {v0} 条'));
        })();
      },
      false,
      {
        bullets: [t('移到的目标文件夹：{v0}', { v0: target.path }), t('执行前自动创建恢复点，可撤销')],
        sample: targets.slice(0, 3).map((b) => b.title || b.url),
      },
    );
  };

  const batchTagApply = () => {
    const tag = batchTag.trim();
    const targets = selectedBookmarks();
    if (!tag || targets.length === 0) return;
    void (async () => {
      await snapshotBeforeChange('批量打标签前');
      const controller = new AbortController();
      setBatch({ label: t('正在给书签打标签'), done: 0, total: targets.length, controller });
      const res = await runBatch(targets, {
        concurrency: 1,
        signal: controller.signal,
        onProgress: (done, total) => setBatch({ label: t('正在给书签打标签'), done, total, controller }),
        worker: async (b) => {
          const currentMeta = useAppStore.getState().meta;
          const r = await tagBookmarksWithRecord([b], currentMeta, tag);
          if (r.record.affected.length === 0) return null;
          await setMeta(r.meta);
          await pushOp(r.record);
          return r.record.id;
        },
      });
      reportBatchFailures(res.failed, res.processed, pushToast);
      const opIds = res.results.filter((x): x is string => typeof x === 'string');
      await pushAudit({ at: Date.now(), action: 'tag', count: res.processed, summary: t('给 {v0} 个书签打标签「{v1}」', { v0: res.processed, v1: tag }) });
      setBatchTag('');
      setBulkEditOpen(false);
      setSelected(new Set());
      setBatch(null);
      runBatchToast(res.cancelled, res.processed, targets.length, opIds, t('已给 {v0} 条书签打标签「{v1}」', { v0: res.processed, v1: tag }));
    })();
  };

  const batchDelete = () => {
    const targets = selectedBookmarks();
    if (targets.length === 0) return;
    askConfirm(
      tn(targets.length, '删除 {v0} 条书签？删除前会自动创建恢复点。'),
      () => {
        void (async () => {
          await snapshotBeforeChange('批量删除书签前');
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
          await pushAudit({ at: Date.now(), action: 'delete', count: res.processed, summary: t('批量删除书签 {v0} 条', { v0: res.processed }) });
          setSelected(new Set());
          setBatch(null);
          await reload();
          runBatchToast(res.cancelled, res.processed, targets.length, opIds, tn(res.processed, '已删除 {v0} 条'));
        })();
      },
      true,
      {
        bullets: [t('共 {v0} 条书签将被删除', { v0: targets.length }), t('执行前自动创建恢复点，可撤销')],
        sample: targets.slice(0, 3).map((b) => b.title || b.url),
      },
    );
  };

  const batchMakeRule = () => {
    const targets = selectedBookmarks();
    const domain = targets[0] ? hostOf(targets[0].url) : '';
    const folder = targets[0]?.folderPath;
    if (!domain || !folder) {
      pushToast(t('选中的书签没有可用域名或目录'));
      return;
    }
    askConfirm(t('保存规则：域名 {v0} → 移到「{v1}」？', { v0: domain, v1: folder }), () => {
      void (async () => {
        const rules = useAppStore.getState().rules;
        await useAppStore.getState().setRules([
          ...rules,
          { id: `rule-${Date.now()}`, match: { domain }, action: { folder }, enabled: true },
        ]);
        pushToast(t('已保存为规则'));
      })();
    });
  };

  const statusLabelOf = (b: FlatBookmark): { text: string; tone: 'ok' | 'danger' | 'accent' | 'muted' | 'purple' } => {
    const entry = meta[b.urlKey];
    if (dupKeys.has(b.urlKey)) return { text: t('重复'), tone: 'purple' };
    const st = entry?.check?.status;
    if (st === 'dead') return { text: t('失效'), tone: 'danger' };
    if (st === 'needs-review' || st === 'redirected') return { text: t('待确认'), tone: 'accent' };
    if (st === 'ok') return { text: t('正常'), tone: 'ok' };
    if (!st) return { text: t('未扫描'), tone: 'muted' };
    return { text: t('已跳过'), tone: 'muted' };
  };

  const clearFilters = () => {
    setFolderId(null);
    setSearch('');
    setDomainFilter('');
    setTagFilter('');
    setStatusFilter('all');
    setBookmarkFilter(null);
  };

  const bulkActions: BulkAction[] = [
    { label: t('移动 {v0}', { v0: selected.size }), onClick: batchMove, disabled: !moving?.to || !!batch },
    { label: t('打标签 {v0}', { v0: selected.size }), onClick: batchTagApply, disabled: !batchTag.trim() || !!batch },
    { label: t('生成规则 {v0}', { v0: selected.size }), onClick: batchMakeRule, disabled: !!batch },
    { label: t('批量编辑 {v0}', { v0: selected.size }), onClick: () => setBulkEditOpen(true), disabled: !!batch },
    {
      label: t('删除所选 {v0}', { v0: selected.size }),
      icon: <Trash2 size={13} aria-hidden />,
      danger: true,
      onClick: batchDelete,
      disabled: !!batch,
    },
  ];

  const selectionBar = (inline = true) =>
    selected.size > 0 ? (
      <BulkBar
        inline={inline}
        count={selected.size}
        onClear={() => setSelected(new Set())}
        extra={
          <>
            <select
              className="input !w-40 shrink-0 text-sm"
              value={moving?.to ?? ''}
              onChange={(e) => setMoving({ id: '', to: e.target.value })}
              aria-label={t('批量移动到')}
            >
              <option value="">{t('选择目标文件夹…')}</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
            </select>
            <input
              className="input min-w-0 flex-1 basis-24 text-sm sm:w-28 sm:flex-none"
              placeholder={t('标签名')}
              aria-label={t('标签名')}
              value={batchTag}
              onChange={(e) => setBatchTag(e.target.value)}
            />
          </>
        }
        actions={bulkActions}
      />
    ) : null;

  const saveNewBookmark = () => {
    if (!creating) return;
    const title = creating.title.trim();
    const url = creating.url.trim();
    if (!urlKey(url)) {
      pushToast(t('请输入以 http 或 https 开头的网址'));
      return;
    }
    void (async () => {
      const parentId = creating.folderId || folderId || (await firstRootFolderId());
      const id = await createBookmark(parentId, title || url, url);
      const rec = {
        id: newOpId(),
        at: Date.now(),
        action: 'create' as const,
        summary: t('新建书签「{v0}」', { v0: title || url }),
        affected: [{ bookmarkId: id, before: null, after: { parentId, title: title || url, url } }],
      };
      await pushOp(rec);
      await pushAudit({ at: Date.now(), action: 'create', count: 1, summary: rec.summary });
      await reload();
      setCreating(null);
      pushToast(t('已新建书签'), { label: t('撤销'), run: () => void undo(rec.id) });
    })().catch((err) => pushToast(t('新建失败：{v0}', { v0: err instanceof Error ? err.message : String(err) })));
  };

  return (
    <div className="page">
      <PageHeader title={t('全部书签')} subtitle={t('浏览、筛选、批量编辑')}>
        <TabStrip label={t('显示方式')}>
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => void updateSettings((cur) => ({ ...cur, ui: { ...cur.ui, displayMode: m.id } }))}
            >
              {modeLabel(m)}
            </button>
          ))}
        </TabStrip>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            setCreating({
              title: '',
              url: '',
              folderId: folderId ?? folders.find((f) => f.depth === 0)?.id ?? folders[0]?.id ?? '',
            })
          }
        >
          <Plus size={14} strokeWidth={1.75} aria-hidden />
          {t('新建书签')}</button>
      </PageHeader>

      {currentFolder && (
        <div className="card">
          <div className="card-body flex flex-wrap items-center gap-1.5 !py-2 text-xs">
            <button type="button" className="btn btn-sm btn-ghost !min-h-0 !px-1.5 !py-0.5" onClick={() => setFolderId(null)}>
              {t('全部书签')}
            </button>
            {crumbs.map((c) => (
              <span key={c.id} className="flex items-center gap-1.5">
                <span className="text-[var(--text-3)]">/</span>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost !min-h-0 !max-w-44 !truncate !px-1.5 !py-0.5"
                  title={c.path}
                  onClick={() => setFolderId(c.id)}
                >
                  {c.title || t('未命名')}
                </button>
              </span>
            ))}
            <button type="button" className="btn btn-sm ml-auto" onClick={goUp}>
              {t('返回上一级')}
            </button>
          </div>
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

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <div className="grid grid-cols-1 gap-5 lg:h-[calc(100vh-202px)] lg:grid-cols-[232px_minmax(0,1fr)]">
          <aside className="card flex min-h-0 flex-col overflow-hidden">
            <div className="flex shrink-0 items-center justify-between border-b px-3 py-2.5 text-xs text-[var(--text-3)]" style={{ borderColor: 'var(--border)' }}>
              <span>{t('文件夹')}</span>
              <span className="tabular-nums">{t('{v0} 个', { v0: folders.length })}</span>
            </div>
            <div className="p-2 max-h-[38vh] min-h-0 flex-1 overflow-y-auto overflow-x-hidden lg:max-h-none">
              <button
                type="button"
                className="nav-item !min-h-8 !py-1.5 text-[13px]"
                aria-current={folderId === null ? 'page' : undefined}
                onClick={() => setFolderId(null)}
              >
                <Folder size={14} strokeWidth={1.75} className="shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate" title={t('全部书签')}>{t('全部书签')}</span>
                <span className="shrink-0 text-xs tabular-nums text-[var(--text-3)]">{index.bookmarks.length}</span>
              </button>
              {folders.map((f) => (
                <div key={f.id} className="flex items-center gap-0.5">
                  <button
                    type="button"
                    className="nav-item !min-h-8 min-w-0 flex-1 !py-1.5 text-[13px]"
                    style={{ paddingLeft: 12 + Math.min(f.depth, 3) * 12 }}
                    draggable={f.depth > 0}
                    onDragStart={(e) => e.dataTransfer.setData('application/x-baozi', JSON.stringify({ type: 'folder', id: f.id }))}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleDrop(f.id)}
                    aria-current={folderId === f.id ? 'page' : undefined}
                    title={f.path}
                    onClick={() => setFolderId(f.id)}
                  >
                    <Folder size={14} strokeWidth={1.75} className="shrink-0 text-[var(--text-3)]" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{f.title || t('未命名')}</span>
                  </button>
                  {f.depth > 0 && (
                    <button
                      type="button"
                      className="icon-btn !h-8 !w-8 shrink-0"
                      aria-label={t('移动')}
                      title={t('移动')}
                      onClick={() => askMoveFolder(f)}
                    >
                      <span className="text-xs">{t('移')}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </aside>

          <div className="flex min-h-0 min-w-0 flex-col gap-4">
            <div className="card shrink-0">
              <div className="card-body flex flex-wrap items-center gap-2 !py-3">
                <div className="relative min-w-0 flex-1 basis-48" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) { setShowRecent(false); commitRecentSearch(); } }}>
                  <input
                    className="input w-full text-sm"
                    placeholder={t('搜索标题、网址、目录…')}
                    aria-label={t('搜索标题、网址、目录…')}
                    role="combobox"
                    aria-expanded={showRecent && recentSearches.length > 0}
                    aria-controls="recent-search-list"
                    value={search}
                    onFocus={() => setShowRecent(true)}
                    onBlur={(e) => {
                      if (e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) return;
                      setShowRecent(false);
                      commitRecentSearch();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRecentSearch();
                      if (e.key === 'ArrowDown' && showRecent && recentSearches.length > 0) {
                        e.preventDefault();
                        document.getElementById('recent-search-0')?.focus();
                      }
                      if (e.key === 'Escape') setShowRecent(false);
                    }}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {showRecent && recentSearches.length > 0 && (
                    <div id="recent-search-list" role="listbox" aria-label={t('最近搜索')} className="card card-sub absolute left-0 top-full z-30 mt-1 w-64 max-w-[80vw] p-1 shadow-lg">
                      <div className="px-2 py-1 text-[11px] text-[var(--text-3)]">{t('最近搜索')}</div>
                      {recentSearches.slice(0, 6).map((q, i) => (
                        <button
                          id={`recent-search-${i}`}
                          key={q}
                          role="option"
                          aria-selected={false}
                          type="button"
                          className="flex w-full items-center rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--sub)]"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setSearch(q);
                            setShowRecent(false);
                            commitRecentSearch(q);
                          }}
                        >
                          <span className="truncate">{q}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <select className="input min-w-0 flex-1 basis-28 text-sm sm:w-32 sm:flex-none" value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)} aria-label={t('按域名筛选')}>
                  <option value="">{t('全部域名')}</option>
                  {domains.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select className="input min-w-0 flex-1 basis-24 text-sm sm:w-28 sm:flex-none" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} aria-label={t('按标签筛选')}>
                  <option value="">{t('全部标签')}</option>
                  <option value="__none__">{t('无标签')}</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  className="input min-w-0 flex-1 basis-24 text-sm sm:w-28 sm:flex-none"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(normalizeStatusFilter(e.target.value))}
                  aria-label={t('按状态筛选')}
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {filterStatusLabel(s)}
                    </option>
                  ))}
                </select>
                {pendingFilter || folderId || search || domainFilter || tagFilter || statusFilter !== 'all' ? (
                  <button
                    type="button"
                    className="btn h-[42px]"
                    onClick={() => {
                      setFolderId(null);
                      setSearch('');
                      setDomainFilter('');
                      setTagFilter('');
                      setStatusFilter('all');
                      setBookmarkFilter(null);
                    }}
                  >
                    {t('清除筛选')}</button>
                ) : null}
                <span className="ml-auto shrink-0 text-xs tabular-nums text-[var(--text-3)]">{tn(list.length, '{v0} 条')}</span>
              </div>
            </div>

            <div className="card flex min-h-0 flex-1 flex-col overflow-hidden">
              {list.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={Pencil}
                    title={index.bookmarks.length === 0 ? t('还没有书签') : t('没有符合条件的书签')}
                    action={
                      index.bookmarks.length === 0
                        ? { label: t('导入书签备份'), onClick: () => setRoute('transfer') }
                        : { label: t('清除筛选'), onClick: clearFilters }
                    }
                  />
                </div>
              ) : (
                <>
                  <div
                    className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b bg-[var(--sub)] px-4 py-2 text-xs text-[var(--text-3)] md:grid-cols-[minmax(0,1fr)_112px_104px_72px_100px]"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="accent-[var(--accent)]"
                        checked={list.length > 0 && list.every((b) => selected.has(b.id))}
                        onChange={toggleAll}
                        aria-label={t('全选')}
                      />
                      {t('标题')}</label>
                    <span className="hidden md:block">{t('文件夹')}</span>
                    <span className="hidden md:block">{t('标签')}</span>
                    <span className="hidden md:block">{t('状态')}</span>
                    <span className="hidden text-right md:block">{t('操作')}</span>
                  </div>
                  <div ref={parentRef} className="min-h-0 flex-1 overflow-auto max-h-[calc(100vh-325px)] lg:max-h-none">
                    <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                      {virtualizer.getVirtualItems().map((vi) => {
                        const b = list[vi.index];
                        const entry = meta[b.urlKey] ?? {};
                        const isEditing = editing?.id === b.id;
                        const st = statusLabelOf(b);
                        return (
                          <div
                            key={b.id}
                            data-index={vi.index}
                            ref={virtualizer.measureElement}
                            draggable={!isEditing}
                            onDragStart={(e) => e.dataTransfer.setData('application/x-baozi', JSON.stringify({ type: 'bookmark', id: b.id }))}
                            onClick={
                              isEditing
                                ? undefined
                                : (e) => {
                                    const target = e.target as HTMLElement;
                                    if (target.closest('button, a, input, select, textarea, label, summary')) return;
                                    toggle(b.id);
                                  }
                            }
                            className={`bookmark-row grid items-start gap-3 px-4 py-2.5 ${isEditing ? '' : 'cursor-pointer'} ${highlightId === b.id ? 'row-highlight' : ''} ${
                              isEditing
                                ? 'grid-cols-1'
                                : 'grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_112px_104px_72px_100px]'
                            }`}
                            style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${vi.start}px)` }}
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <input
                                type="checkbox"
                                className="mt-1 accent-[var(--accent)]"
                                aria-label={t('选择 {v0}', { v0: b.title || b.url })}
                                checked={selected.has(b.id)}
                                onChange={() => toggle(b.id)}
                              />
                              {isEditing ? (
                                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                  <input
                                    className="input min-w-0 flex-1 basis-40 sm:max-w-52"
                                    aria-label={t('标题')}
                                    value={editing.title}
                                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                                    placeholder={t('标题')}
                                  />
                                  <input
                                    className="input min-w-0 flex-1 basis-48 sm:max-w-72"
                                    aria-label={t('网址')}
                                    value={editing.url}
                                    onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                                    placeholder={t('网址')}
                                  />
                                  <input
                                    className="input min-w-0 flex-1 basis-32 sm:max-w-40"
                                    aria-label={t('标签，用逗号分隔')}
                                    value={editing.tags}
                                    onChange={(e) => setEditing({ ...editing, tags: e.target.value })}
                                    placeholder={t('标签，用逗号分隔')}
                                  />
                                  <button type="button" className="btn btn-sm btn-primary" onClick={() => saveEdit(b)}>
                                    {t('保存')}</button>
                                  <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>
                                    {t('取消')}</button>
                                </div>
                              ) : (
                                <div className="min-w-0 flex-1">
                                  <a
                                    href={b.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block truncate text-sm font-medium hover:text-[var(--accent-ink)] hover:underline"
                                  >
                                    {displayTitle(b, mode)}
                                  </a>
                                  <div className="meta-sep mt-0.5 overflow-hidden text-xs text-[var(--text-3)]">
                                    <span>{b.url}</span>
                                    {b.dateAdded && <span>{new Date(b.dateAdded).toLocaleDateString(localeTag())}</span>}
                                  </div>
                                  <div>
                                    <BookmarkEditedBox changes={entry.editedChanges} title={b.title} url={b.url} tags={entry.tags} note={entry.note} alias={entry.alias} />
                                  </div>
                                  <div className="mt-1.5 flex flex-wrap items-center gap-1 md:hidden">
                                    <span className="tag-chip">{b.folderPath || t('根目录')}</span>
                                    {(entry.tags ?? []).map((t) => (
                                      <span key={t} className={`tag-chip ${tagColorClass(t)}`}>
                                        {t}
                                      </span>
                                    ))}
                                    <span className={`badge ${st.tone === 'ok' ? 'badge-ok' : st.tone === 'accent' ? 'badge-accent' : st.tone === 'purple' ? 'badge-purple' : ''}`}>
                                      {st.text}
                                    </span>
                                  </div>
                                </div>
                              )}
                            </div>

                            {!isEditing && (
                              <>
                                <div className="hidden min-w-0 md:block">
                                  <span className="block truncate text-xs leading-5 text-[var(--text-2)]" title={b.folderPath || t('根目录')}>
                                    {b.folderPath || t('根目录')}
                                  </span>
                                </div>
                                <div className="hidden min-w-0 flex-wrap content-start gap-1 md:flex">
                                  {(entry.tags ?? []).map((t) => (
                                    <span key={t} className={`tag-chip ${tagColorClass(t)}`}>
                                      {t}
                                    </span>
                                  ))}
                                </div>
                                <div className="hidden md:block">
                                  <span
                                    className={`badge ${st.tone === 'ok' ? 'badge-ok' : st.tone === 'accent' ? 'badge-accent' : st.tone === 'danger' ? 'badge-danger' : st.tone === 'purple' ? 'badge-purple' : ''}`}
                                    title={st.text === t('未扫描') ? t('未扫描') + ' · ' + t('还没检查过') : undefined}
                                  >
                                    {st.text}
                                  </span>
                                </div>
                                <div className="flex items-center justify-end gap-0.5">
                                  <button
                                    type="button"
                                    className="icon-btn !h-8 !w-8"
                                    aria-label={t('编辑')}
                                    title={t('编辑')}
                                    onClick={() =>
                                      setEditing({ id: b.id, title: b.title, url: b.url, tags: (entry.tags ?? []).join('，') })
                                    }
                                  >
                                    <Pencil size={15} strokeWidth={1.75} aria-hidden />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn !h-8 !w-8"
                                    aria-label={t('移动')}
                                    title={t('移动')}
                                    onClick={() => setMoving({ id: b.id, to: b.parentId })}
                                  >
                                    <span className="text-xs">{t('移')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn !h-8 !w-8 hover:!text-[var(--danger)]"
                                    aria-label={t('删除')}
                                    title={t('删除')}
                                    onClick={() => doDelete(b)}
                                  >
                                    <Trash2 size={15} strokeWidth={1.75} aria-hidden />
                                  </button>
                                </div>
                              </>
                            )}

                            {selected.has(b.id) && b.id === lastSelectedId && anchorVisible && (
                              <div className="col-span-full">{selectionBar()}</div>
                            )}

                            {moving?.id === b.id && !isEditing && selected.size === 0 && (
                              <div
                                className="col-span-2 flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] p-2 md:col-span-5"
                                style={{ background: 'var(--sub)' }}
                              >
                                <select
                                  className="input min-w-0 flex-1 text-sm sm:max-w-64"
                                  aria-label={t('批量移动到')}
                                  value={moving.to}
                                  onChange={(e) => setMoving({ ...moving, to: e.target.value })}
                                >
                                  {folders.map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.path}
                                    </option>
                                  ))}
                                </select>
                                <button type="button" className="btn btn-sm btn-primary" onClick={() => doMove(b)}>
                                  {t('移动')}</button>
                                <button type="button" className="btn btn-sm" onClick={() => setMoving(null)}>
                                  {t('取消')}</button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </ThreeState>

      {selected.size > 0 && lastSelectedId && !anchorVisible && selectionBar(false)}

      <Dialog open={bulkEditOpen} onClose={() => setBulkEditOpen(false)} label={t('批量编辑')}>
        <div className="space-y-4 p-6">
          <h2 className="text-base font-bold">{t('批量编辑')}</h2>
          <p className="text-xs text-[var(--text-3)]">{tn(selected.size, '已选 {v0} 条')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="input !w-40 max-w-full text-sm"
              placeholder={t('标签名')}
              aria-label={t('标签名')}
              value={batchTag}
              onChange={(e) => setBatchTag(e.target.value)}
            />
            <button type="button" className="btn btn-primary btn-sm" disabled={!batchTag.trim() || !!batch} onClick={batchTagApply}>
              {t('批量设置标签')}
            </button>
          </div>
          <div className="border-t pt-3" style={{ borderColor: 'var(--border)' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setBulkEditOpen(false);
                setSelected(new Set());
                setRoute('url-clean');
              }}
            >
              {t('批量替换网址')}
            </button>
          </div>
          <div className="flex justify-end">
            <button type="button" className="btn" onClick={() => setBulkEditOpen(false)}>
              {t('取消')}
            </button>
          </div>
        </div>
      </Dialog>

      <Dialog open={creating !== null} onClose={() => setCreating(null)} label={t('新建书签')}>
        {creating && (
          <div className="space-y-4 p-6">
            <h2 className="text-base font-bold">{t('新建书签')}</h2>
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('标题')}</span>
              <input
                className="input"
                value={creating.title}
                placeholder={t('例如 React 官方文档')}
                onChange={(e) => setCreating({ ...creating, title: e.target.value })}
                autoFocus
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('网址')}</span>
              <input
                className="input"
                value={creating.url}
                placeholder="https://..."
                onChange={(e) => setCreating({ ...creating, url: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('文件夹')}</span>
              <select
                className="input"
                value={creating.folderId}
                onChange={(e) => setCreating({ ...creating, folderId: e.target.value })}
              >
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.path}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn" onClick={() => setCreating(null)}>
                {t('取消')}</button>
              <button type="button" className="btn btn-primary" disabled={!creating.url.trim()} onClick={saveNewBookmark}>
                {t('创建')}</button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
