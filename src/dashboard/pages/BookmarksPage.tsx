import { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ExternalLink, Folder, Pencil, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { bookmarksInFolder, displayTitle } from '../../core/bookmarks-view';
import { deleteBookmarksWithRecord, moveBookmarksWithRecord, tagBookmarksWithRecord, updateBookmarkWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { moveBookmark } from '../lib/chrome-bookmarks';
import { hostOf, urlKey } from '../../core/url';
import { tagColorClass } from '../../core/tags';
import { groupDuplicates } from '../../core/dedupe';
import { isUnclassified } from '../../core/tree';
import { newOpId } from '../../core/undo';
import { PageHeader } from '../components/PageHeader';
import { ThreeState } from '../components/ThreeState';
import { EmptyState } from '../components/EmptyState';
import type { FlatBookmark } from '../../core/types';

const MODES: { id: 'title' | 'title_domain' | 'title_url'; label: string }[] = [
  { id: 'title', label: '仅标题' },
  { id: 'title_domain', label: '标题 + 域名' },
  { id: 'title_url', label: '标题 + 网址' },
];

const STATUS_OPTIONS = ['全部', '正常', '失效', '待确认', '未扫描', '重复', '未归类'] as const;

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
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const pendingFilter = useUiStore((s) => s.bookmarkFilter);
  const setBookmarkFilter = useUiStore((s) => s.setBookmarkFilter);

  const [folderId, setFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState(pendingFilter?.search ?? '');
  const [domainFilter, setDomainFilter] = useState(pendingFilter?.domain ?? '');
  const [tagFilter, setTagFilter] = useState(pendingFilter?.tag ?? '');
  const [statusFilter, setStatusFilter] = useState<string>(pendingFilter?.status ?? '全部');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; title: string; url: string; tags: string } | null>(null);
  const [moving, setMoving] = useState<{ id: string; to: string } | null>(null);
  const [batchTag, setBatchTag] = useState('');
  const parentRef = useRef<HTMLDivElement>(null);
  const mode = settings.ui.displayMode;

  const dupKeys = useMemo(() => new Set(groupDuplicates(index).map((g) => g.key)), [index]);
  const domains = useMemo(() => {
    const set = new Set<string>();
    for (const b of index.bookmarks) set.add(hostOf(b.url) || '其他');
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
      if (domainFilter && (hostOf(b.url) || '其他') !== domainFilter) return false;
      const entry = meta[b.urlKey];
      if (tagFilter === '__none__') {
        if ((entry?.tags?.length ?? 0) > 0) return false;
      } else if (tagFilter && !(entry?.tags ?? []).includes(tagFilter)) return false;
      if (statusFilter !== '全部') {
        const st = entry?.check?.status;
        if (statusFilter === '正常' && st !== 'ok') return false;
        if (statusFilter === '失效' && st !== 'dead') return false;
        if (statusFilter === '待确认' && st !== 'needs-review' && st !== 'redirected') return false;
        if (statusFilter === '未扫描' && st) return false;
        if (statusFilter === '重复' && !dupKeys.has(b.urlKey)) return false;
        if (statusFilter === '未归类' && !isUnclassified(b, meta)) return false;
      }
      return true;
    });
  }, [index, folderId, search, domainFilter, tagFilter, statusFilter, meta, dupKeys]);

  const virtualizer = useVirtualizer({
    count: list.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 76,
    overscan: 8,
  });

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
          await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: `拖拽移动「${b.title || b.url}」到「${target.path}」` });
          await reload();
          pushToast(`已移动到「${target.path}」`);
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
            summary: `移动文件夹「${src.title}」到「${target.path}」`,
            affected: [{ bookmarkId: data.id, parentId: src.parentId, before: { parentId: src.parentId }, after: { parentId: targetFolderId } }],
          };
          await pushOp(rec);
          await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: `拖拽移动文件夹「${src.title}」到「${target.path}」` });
          await reload();
          pushToast(`已移动文件夹到「${target.path}」`);
        })();
      }
    } catch {
      // ignore malformed drag data
    }
  };

  const open = (url: string) => {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) void chrome.tabs.create({ url });
    else window.open(url, '_blank');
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
    const tags = editing.tags
      .split(/[，,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    askConfirm('保存修改？可在「导入导出」里撤销。', () => {
      void (async () => {
        if (Object.keys(changes).length > 0) {
          const rec = await updateBookmarkWithRecord(b, changes);
          await pushOp(rec);
          await pushAudit({ at: Date.now(), action: 'update', count: 1, summary: rec.summary });
        }
        const targetKey = changes.url !== undefined ? urlKey(editing.url) : b.urlKey;
        if (targetKey) await updateMetaEntry(targetKey, { tags });
        await reload();
        setEditing(null);
        pushToast('已保存');
      })();
    });
  };

  const doMove = (b: FlatBookmark) => {
    if (!moving || !moving.to || moving.id !== b.id) return;
    const target = index.foldersById.get(moving.to);
    if (!target) return;
    askConfirm(`把「${b.title || b.url}」移到「${target.path}」？`, () => {
      void (async () => {
        const rec = await moveBookmarksWithRecord([b], target.id);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: rec.summary });
        await reload();
        setMoving(null);
        pushToast(`已移动到「${target.path}」`);
        const domain = hostOf(b.url);
        if (domain) {
          askConfirm(`要把「${domain} → ${target.title}」保存为规则吗？下次自动归类。`, () => {
            void (async () => {
              const rules = useAppStore.getState().rules;
              await useAppStore.getState().setRules([
                ...rules,
                { id: `rule-${Date.now()}`, match: { domain }, action: { folder: target.path }, enabled: true },
              ]);
              pushToast('已保存为规则');
            })();
          });
        }
      })();
    });
  };

  const doDelete = (b: FlatBookmark) => {
    askConfirm(`删除「${b.title || b.url}」？删除前会自动创建恢复点，可在操作记录里撤销。`, () => {
      void (async () => {
        await snapshotBeforeChange('删除书签前');
        const rec = await deleteBookmarksWithRecord([b]);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: 1, summary: rec.summary });
        await reload();
        pushToast('已删除');
      })();
    }, true);
  };

  const batchMove = () => {
    if (!moving || !moving.to) return;
    const target = index.foldersById.get(moving.to);
    const targets = selectedBookmarks();
    if (!target || targets.length === 0) return;
    askConfirm(`把 ${targets.length} 条书签移到「${target.path}」？`, () => {
      void (async () => {
        const rec = await moveBookmarksWithRecord(targets, target.id);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'move', count: targets.length, summary: rec.summary });
        setSelected(new Set());
        setMoving(null);
        await reload();
        pushToast(`已移动 ${targets.length} 条`);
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
      pushToast(`已给 ${res.record.affected.length} 条书签打标签「${tag}」`);
    })();
  };

  const batchDelete = () => {
    const targets = selectedBookmarks();
    if (targets.length === 0) return;
    askConfirm(`删除 ${targets.length} 条书签？删除前会自动创建恢复点。`, () => {
      void (async () => {
        await snapshotBeforeChange('批量删除书签前');
        const rec = await deleteBookmarksWithRecord(targets);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: targets.length, summary: rec.summary });
        setSelected(new Set());
        await reload();
        pushToast(`已删除 ${targets.length} 条`);
      })();
    }, true);
  };

  const batchMakeRule = () => {
    const targets = selectedBookmarks();
    const domain = targets[0] ? hostOf(targets[0].url) : '';
    const folder = targets[0]?.folderPath;
    if (!domain || !folder) {
      pushToast('选中的书签没有可用域名或目录');
      return;
    }
    askConfirm(`保存规则：域名 ${domain} → 移到「${folder}」？`, () => {
      void (async () => {
        const rules = useAppStore.getState().rules;
        await useAppStore.getState().setRules([
          ...rules,
          { id: `rule-${Date.now()}`, match: { domain }, action: { folder }, enabled: true },
        ]);
        pushToast('已保存为规则');
      })();
    });
  };

  const statusLabelOf = (b: FlatBookmark): { text: string; tone: 'ok' | 'danger' | 'accent' | 'muted' | 'purple' } => {
    const entry = meta[b.urlKey];
    if (dupKeys.has(b.urlKey)) return { text: '重复', tone: 'purple' };
    const st = entry?.check?.status;
    if (st === 'dead') return { text: '失效', tone: 'danger' };
    if (st === 'needs-review' || st === 'redirected') return { text: '待确认', tone: 'accent' };
    if (st === 'ok') return { text: '正常', tone: 'ok' };
    if (!st) return { text: '未扫描', tone: 'muted' };
    return { text: '已跳过', tone: 'muted' };
  };

  return (
    <div className="page">
      <PageHeader title="全部书签" subtitle="浏览、筛选、批量编辑" />

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[220px_1fr]">
          <aside className="card h-fit p-2">
            <button
              type="button"
              className="nav-item"
              aria-current={folderId === null ? 'page' : undefined}
              onClick={() => setFolderId(null)}
            >
              全部书签 ({index.bookmarks.length})
            </button>
            <div className="max-h-[520px] overflow-auto">
              {folders.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="nav-item"
                  style={{ paddingLeft: 12 + Math.min(f.depth, 4) * 12, borderLeft: f.depth > 0 ? '1px solid var(--border)' : undefined, marginLeft: f.depth > 0 ? 10 : 0 }}
                  draggable={f.depth > 0}
                  onDragStart={(e) => e.dataTransfer.setData('application/x-baozi', JSON.stringify({ type: 'folder', id: f.id }))}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDrop(f.id)}
                  aria-current={folderId === f.id ? 'page' : undefined}
                  onClick={() => setFolderId(f.id)}
                >
                  <Folder size={14} strokeWidth={1.75} className="shrink-0 text-[var(--text-3)]" aria-hidden />
                  <span className="truncate">{f.title || '未命名'}</span>
                </button>
              ))}
            </div>
          </aside>

          <div className="flex min-w-0 flex-col gap-4">
            <div className="card">
              <div className="card-body flex flex-wrap items-center gap-2">
                <input
                  className="input max-w-56"
                  placeholder="搜索标题、网址、目录…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select className="input max-w-36" value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)} aria-label="按域名筛选">
                  <option value="">全部域名</option>
                  {domains.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select className="input max-w-32" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} aria-label="按标签筛选">
                  <option value="">全部标签</option>
                  <option value="__none__">无标签</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select className="input max-w-32" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="按状态筛选">
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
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
                      setStatusFilter('全部');
                      setBookmarkFilter(null);
                    }}
                  >
                    清除跳转筛选
                  </button>
                )}
                <div className="tab-strip ml-auto" role="tablist" aria-label="显示方式">
                  {MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={mode === m.id}
                      onClick={() => void setSettings({ ...settings, ui: { ...settings.ui, displayMode: m.id } })}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-[var(--text-3)]">{list.length} 条</span>
              </div>
            </div>

            {selected.size > 0 && (
              <div className="card card-sub sticky bottom-4 z-20">
                <div className="card-body flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">已选 {selected.size} 条</span>
                  <select
                    className="input max-w-44"
                    value={moving?.to ?? ''}
                    onChange={(e) => setMoving({ id: '', to: e.target.value })}
                    aria-label="批量移动到"
                  >
                    <option value="">选择目标文件夹…</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.path}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-sm" disabled={!moving?.to} onClick={batchMove}>
                    移动
                  </button>
                  <input
                    className="input max-w-32"
                    placeholder="标签名"
                    value={batchTag}
                    onChange={(e) => setBatchTag(e.target.value)}
                  />
                  <button type="button" className="btn btn-sm" disabled={!batchTag.trim()} onClick={batchTagApply}>
                    打标签
                  </button>
                  <button type="button" className="btn btn-sm" onClick={batchMakeRule}>
                    生成规则
                  </button>
                  <button type="button" className="btn btn-sm btn-danger" onClick={batchDelete}>
                    <Trash2 size={13} aria-hidden />
                    删除
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setSelected(new Set())}>
                    取消选择
                  </button>
                </div>
              </div>
            )}

            <div className="card overflow-hidden">
              {list.length === 0 ? (
                <div className="p-4">
                  <EmptyState icon={Pencil} title="没有符合条件的书签" />
                </div>
              ) : (
                <div className="panel">
                  <div className="row !py-2 text-xs text-[var(--text-3)]">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="accent-[var(--accent)]"
                        checked={list.length > 0 && list.every((b) => selected.has(b.id))}
                        onChange={toggleAll}
                        aria-label="全选"
                      />
                      标题
                    </label>
                    <span className="hidden shrink-0 gap-4 md:flex">
                      <span className="w-28">文件夹</span>
                      <span className="w-24">标签</span>
                      <span className="w-16">状态</span>
                      <span className="w-24 text-right">操作</span>
                    </span>
                  </div>
                  <div ref={parentRef} className="max-h-[calc(100vh-320px)] overflow-auto">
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
                        className="px-4 py-2.5"
                        style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${vi.start}px)` }}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                            <input
                              type="checkbox"
                              className="mt-1 accent-[var(--accent)]"
                              checked={selected.has(b.id)}
                              onChange={() => toggle(b.id)}
                            />
                            <span className="min-w-0 flex-1">
                              {isEditing ? (
                                <span className="flex flex-wrap gap-2">
                                  <input
                                    className="input max-w-56"
                                    value={editing.title}
                                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                                    placeholder="标题"
                                  />
                                  <input
                                    className="input max-w-72"
                                    value={editing.url}
                                    onChange={(e) => setEditing({ ...editing, url: e.target.value })}
                                    placeholder="网址"
                                  />
                                  <input
                                    className="input max-w-48"
                                    value={editing.tags}
                                    onChange={(e) => setEditing({ ...editing, tags: e.target.value })}
                                    placeholder="标签，用逗号分隔"
                                  />
                                  <button type="button" className="btn btn-sm btn-primary" onClick={() => saveEdit(b)}>
                                    保存
                                  </button>
                                  <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>
                                    取消
                                  </button>
                                </span>
                              ) : (
                                <>
                                  <a
                                    href={b.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block max-w-full truncate text-left text-sm font-medium hover:underline"
                                  >
                                    {displayTitle(b, mode)}
                                  </a>
                                  <span className="meta-sep block truncate text-xs text-[var(--text-3)]">
                                    <span>{b.url}</span>
                                    {b.dateAdded && <span>{new Date(b.dateAdded).toLocaleDateString('zh-CN')}</span>}
                                  </span>
                                  <span className="mt-1 flex flex-wrap items-center gap-1 md:hidden">
                                    <span className="tag-chip">{b.folderPath || '根目录'}</span>
                                    {(entry.tags ?? []).map((t) => (
                                      <span key={t} className={`tag-chip ${tagColorClass(t)}`}>
                                        {t}
                                      </span>
                                    ))}
                                    <span className={`badge ${st.tone === 'ok' ? 'badge-ok' : st.tone === 'accent' ? 'badge-accent' : st.tone === 'purple' ? 'badge-purple' : ''}`}>
                                      {st.text}
                                    </span>
                                  </span>
                                </>
                              )}
                            </span>
                            {!isEditing && (
                              <span className="hidden shrink-0 items-start gap-4 text-xs text-[var(--text-3)] md:flex">
                                <span className="w-28 truncate">{b.folderPath || '根目录'}</span>
                                <span className="flex w-24 flex-wrap gap-1">
                                  {(entry.tags ?? []).map((t) => (
                                    <span key={t} className={`tag-chip ${tagColorClass(t)}`}>
                                      {t}
                                    </span>
                                  ))}
                                </span>
                                <span className="w-16">
                                  <span className={`badge ${st.tone === 'ok' ? 'badge-ok' : st.tone === 'accent' ? 'badge-accent' : st.tone === 'danger' ? 'badge-danger' : st.tone === 'purple' ? 'badge-purple' : ''}`}>
                                    {st.text}
                                  </span>
                                </span>
                                <span className="w-24" />
                              </span>
                            )}
                          </label>
                          {!isEditing && (
                            <div className="flex shrink-0 items-center gap-2">
                              <button type="button" className="icon-btn" aria-label="打开" onClick={() => open(b.url)}>
                                <ExternalLink size={15} strokeWidth={1.75} aria-hidden />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label="编辑"
                                onClick={() =>
                                  setEditing({ id: b.id, title: b.title, url: b.url, tags: (entry.tags ?? []).join('，') })
                                }
                              >
                                <Pencil size={15} strokeWidth={1.75} aria-hidden />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label="移动"
                                onClick={() => setMoving({ id: b.id, to: b.parentId })}
                              >
                                <span className="text-xs">移</span>
                              </button>
                              <button type="button" className="icon-btn hover:!text-[var(--danger)]" aria-label="删除" onClick={() => doDelete(b)}>
                                <Trash2 size={15} strokeWidth={1.75} aria-hidden />
                              </button>
                            </div>
                          )}
                        </div>
                        {moving?.id === b.id && !editing && selected.size === 0 && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <select
                              className="input max-w-64"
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
                              移动
                            </button>
                            <button type="button" className="btn btn-sm" onClick={() => setMoving(null)}>
                              取消
                            </button>
                          </div>
                        )}
                      </div>
                    );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </ThreeState>
    </div>
  );
}
