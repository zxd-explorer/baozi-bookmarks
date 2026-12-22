import { localeTag, t } from '../../core/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Folder, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { bookmarksInFolder, displayTitle, matchesStatusFilter, type BookmarkStatusFilter } from '../../core/bookmarks-view';
import { deleteBookmarksWithRecord, moveBookmarksWithRecord, tagBookmarksWithRecord, updateBookmarkWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { createBookmark, firstRootFolderId, moveBookmark } from '../lib/chrome-bookmarks';
import { hostOf, urlKey } from '../../core/url';
import { tagColorClass } from '../../core/tags';
import { groupDuplicates } from '../../core/dedupe';
import { newOpId } from '../../core/undo';
import { PageHeader } from '../components/PageHeader';
import { ThreeState } from '../components/ThreeState';
import { EmptyState } from '../components/EmptyState';
import { Dialog } from '../components/Dialog';
import type { FlatBookmark } from '../../core/types';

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
  const setSettings = useAppStore((s) => s.setSettings);
  const updateMetaEntry = useAppStore((s) => s.updateMetaEntry);
  const setMeta = useAppStore((s) => s.setMeta);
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

  const [folderId, setFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState(pendingFilter?.search ?? '');
  const [domainFilter, setDomainFilter] = useState(pendingFilter?.domain ?? '');
  const [tagFilter, setTagFilter] = useState(pendingFilter?.tag ?? '');
  const [statusFilter, setStatusFilter] = useState<BookmarkStatusFilter>(() => normalizeStatusFilter(pendingFilter?.status));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; title: string; url: string; tags: string } | null>(null);
  const [moving, setMoving] = useState<{ id: string; to: string } | null>(null);
  const [batchTag, setBatchTag] = useState('');
  const [creating, setCreating] = useState<{ title: string; url: string; folderId: string } | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const parentRef = useRef<HTMLDivElement>(null);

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
  }, [index]);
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
  }, [index, folderId, search, domainFilter, tagFilter, statusFilter, meta, dupKeys]);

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
        void (async () => {
          await moveBookmark(data.id, targetFolderId);
          const rec = {
            id: newOpId(),
            at: Date.now(),
            action: 'move' as const,
            summary: t('移动文件夹「{v0}」到「{v1}」', { v0: src.title, v1: target.path }),
            affected: [{ bookmarkId: data.id, parentId: src.parentId, before: { parentId: src.parentId }, after: { parentId: targetFolderId } }],
          };
          await pushOp(rec);
          await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: t('拖拽移动文件夹「{v0}」到「{v1}」', { v0: src.title, v1: target.path }) });
          await reload();
          pushToast(t('已移动文件夹到「{v0}」', { v0: target.path }));
        })();
      }
    } catch {
      // ignore malformed drag data
    }
  };

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const toggleAll = () => {
    const all = list.every((b) => selected.has(b.id));
    setSelected(all ? new Set() : new Set(list.map((b) => b.id)));
  };

  const selectedBookmarks = () => index.bookmarks.filter((b) => selected.has(b.id));

  const saveEdit = (b: FlatBookmark) => {
    if (!editing) return;
    const changes: { title?: string; url?: string } = {};
    if (editing.title !== b.title) changes.title = editing.title;
    if (editing.url !== b.url) changes.url = editing.url;
    const targetKey = changes.url !== undefined ? urlKey(editing.url) : b.urlKey;
    if (changes.url !== undefined && !targetKey) {
      pushToast(t('请输入以 http 或 https 开头的网址'));
      return;
    }
    const tags = editing.tags
      .split(/[，,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    askConfirm(t('保存修改？可在「导入导出」里撤销。'), () => {
      void (async () => {
        if (Object.keys(changes).length > 0) {
          const rec = await updateBookmarkWithRecord(b, changes);
          await pushOp(rec);
          await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: rec.summary });
        }
        if (targetKey) await updateMetaEntry(targetKey, { tags });
        await reload();
        setEditing(null);
        pushToast(t('已保存'));
      })();
    });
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

  const batchMove = () => {
    if (!moving || !moving.to) return;
    const target = index.foldersById.get(moving.to);
    const targets = selectedBookmarks();
    if (!target || targets.length === 0) return;
    askConfirm(t('把 {v0} 条书签移到「{v1}」？', { v0: targets.length, v1: target.path }), () => {
      void (async () => {
        const rec = await moveBookmarksWithRecord(targets, target.id);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'move', count: targets.length, summary: rec.summary });
        setSelected(new Set());
        setMoving(null);
        await reload();
        pushToast(t('已移动 {v0} 条', { v0: targets.length }), { label: t('撤销'), run: () => void undo(rec.id) });
      })();
    });
  };

  const batchTagApply = () => {
    const tag = batchTag.trim();
    const targets = selectedBookmarks();
    if (!tag || targets.length === 0) return;
    void (async () => {
      const res = await tagBookmarksWithRecord(targets, meta, tag);
      await setMeta(res.meta);
      await pushOp(res.record);
      await pushAudit({ at: Date.now(), action: 'tag', count: res.record.affected.length, summary: res.record.summary });
      setBatchTag('');
      setSelected(new Set());
      pushToast(t('已给 {v0} 条书签打标签「{v1}」', { v0: res.record.affected.length, v1: tag }), { label: t('撤销'), run: () => void undo(res.record.id) });
    })();
  };

  const batchDelete = () => {
    const targets = selectedBookmarks();
    if (targets.length === 0) return;
    askConfirm(t('删除 {v0} 条书签？删除前会自动创建恢复点。', { v0: targets.length }), () => {
      void (async () => {
        await snapshotBeforeChange('批量删除书签前');
        const rec = await deleteBookmarksWithRecord(targets);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: targets.length, summary: rec.summary });
        setSelected(new Set());
        await reload();
        pushToast(t('已删除 {v0} 条', { v0: targets.length }), { label: t('撤销'), run: () => void undo(rec.id) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
      })();
    }, true);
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
        <div className="tab-strip" role="tablist" aria-label={t('显示方式')}>
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => void setSettings({ ...settings, ui: { ...settings.ui, displayMode: m.id } })}
            >
              {modeLabel(m)}
            </button>
          ))}
        </div>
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
                <button
                  key={f.id}
                  type="button"
                  className="nav-item !min-h-8 !py-1.5 text-[13px]"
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
              ))}
            </div>
          </aside>

          <div className="flex min-h-0 min-w-0 flex-col gap-4">
            <div className="card shrink-0">
              <div className="card-body flex flex-wrap items-center gap-2 !py-3">
                <input
                  className="input !w-44 shrink-0 text-sm"
                  placeholder={t('搜索标题、网址、目录…')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select className="input !w-32 shrink-0 text-sm" value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)} aria-label={t('按域名筛选')}>
                  <option value="">{t('全部域名')}</option>
                  {domains.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select className="input !w-28 shrink-0 text-sm" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} aria-label={t('按标签筛选')}>
                  <option value="">{t('全部标签')}</option>
                  <option value="__none__">{t('无标签')}</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  className="input !w-28 shrink-0 text-sm"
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
                {pendingFilter && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setSearch('');
                      setDomainFilter('');
                      setTagFilter('');
                      setStatusFilter('all');
                      setBookmarkFilter(null);
                    }}
                  >
                    {t('清除筛选')}</button>
                )}
                <span className="ml-auto shrink-0 text-xs tabular-nums text-[var(--text-3)]">{t('{v0} 条', { v0: list.length })}</span>
              </div>
            </div>

            {selected.size > 0 && (
              <div className="card card-sub sticky bottom-4 z-20">
                <div className="card-body flex flex-wrap items-center gap-2 !py-3">
                  <span className="text-sm font-medium">{t('已选 {v0} 条', { v0: selected.size })}</span>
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
                  <button type="button" className="btn btn-sm" disabled={!moving?.to} onClick={batchMove}>
                    {t('移动')}</button>
                  <input
                    className="input !w-28 shrink-0 text-sm"
                    placeholder={t('标签名')}
                    value={batchTag}
                    onChange={(e) => setBatchTag(e.target.value)}
                  />
                  <button type="button" className="btn btn-sm" disabled={!batchTag.trim()} onClick={batchTagApply}>
                    {t('打标签')}</button>
                  <button type="button" className="btn btn-sm" onClick={batchMakeRule}>
                    {t('生成规则')}</button>
                  <button type="button" className="btn btn-sm btn-danger" onClick={batchDelete}>
                    <Trash2 size={13} aria-hidden />
                    {t('删除')}</button>
                  <button type="button" className="btn btn-sm btn-ghost ml-auto" onClick={() => setSelected(new Set())}>
                    {t('取消选择')}</button>
                </div>
              </div>
            )}

            <div className="card flex min-h-0 flex-1 flex-col overflow-hidden">
              {list.length === 0 ? (
                <div className="p-4">
                  <EmptyState icon={Pencil} title={t('没有符合条件的书签')} />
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
                            className={`bookmark-row grid items-start gap-3 px-4 py-2.5 ${highlightId === b.id ? 'row-highlight' : ''} ${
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
                                checked={selected.has(b.id)}
                                onChange={() => toggle(b.id)}
                              />
                              {isEditing ? (
                                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                  <input
                                    className="input max-w-52"
                                    value={editing.title}
                                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                                    placeholder={t('标题')}
                                  />
                                  <input
                                    className="input max-w-72"
                                    value={editing.url}
                                    onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                                    placeholder={t('网址')}
                                  />
                                  <input
                                    className="input max-w-40"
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
                                  <div className="meta-sep mt-0.5 truncate text-xs text-[var(--text-3)]">
                                    <span>{b.url}</span>
                                    {b.dateAdded && <span>{new Date(b.dateAdded).toLocaleDateString(localeTag())}</span>}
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

                            {moving?.id === b.id && !isEditing && selected.size === 0 && (
                              <div
                                className="col-span-2 flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] p-2 md:col-span-5"
                                style={{ background: 'var(--sub)' }}
                              >
                                <select
                                  className="input !w-64 text-sm"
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
