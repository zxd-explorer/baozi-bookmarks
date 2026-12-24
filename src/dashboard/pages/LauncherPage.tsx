import { launcherSearchTarget } from '../../core/search-engine';
import { t, tn } from '../../core/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { groupByFolder } from '../../core/bookmarks-view';
import { filterBookmarks, parseQuery } from '../../core/search';
import { moveBookmarksWithRecord } from '../lib/ops';
import { PageHeader } from '../components/PageHeader';
import { ThreeState } from '../components/ThreeState';
import { Favicon } from '../components/Favicon';
import type { FlatBookmark } from '../../core/types';

function openBookmark(url: string) {
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
    void chrome.tabs.create({ url });
  } else {
    window.open(url, '_blank');
  }
}

function webSearch(q: string, engine: Parameters<typeof launcherSearchTarget>[1], customUrl?: string) {
  const target = launcherSearchTarget(
    typeof chrome !== 'undefined' && Boolean(chrome.search?.query),
    engine,
    q,
    customUrl,
  );
  if (target.kind === 'native') {
    void chrome.search.query({ text: q, disposition: 'NEW_TAB' });
  } else {
    window.open(target.url, '_blank');
  }
}

function Tile({
  b,
  dead,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  b: FlatBookmark;
  dead?: boolean;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onMove?: () => void;
}) {
  return (
    <div className="group flex items-center gap-1 rounded-[var(--radius)] transition-colors hover:bg-[var(--sub)]">
      <a
        href={b.url}
        target="_blank"
        rel="noopener noreferrer"
        draggable={Boolean(onDragStart)}
        onDragStart={(e) => {
          if (!onDragStart) return;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('application/x-baozi-bookmark', b.id);
          onDragStart();
        }}
        onDragEnd={() => onDragEnd?.()}
        className="flex min-w-0 flex-1 cursor-grab items-center gap-3 px-3 py-2.5 text-left"
        title={b.url}
      >
        <Favicon url={b.url} size={20} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium">{b.title || b.url}</span>
            {dead && <span className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] leading-none text-[var(--text-3)]" style={{ background: 'var(--sub)' }}>{t('已失效')}</span>}
          </span>
          <span className="block truncate text-xs text-[var(--text-3)]">{b.url}</span>
        </span>
      </a>
      {onMove && (
        <button
          type="button"
          className="icon-btn !h-8 !w-8 shrink-0"
          aria-label={t('移动')}
          title={t('移动')}
          onClick={() => onMove()}
        >
          <span className="text-xs">{t('移')}</span>
        </button>
      )}
    </div>
  );
}

export function LauncherPage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const undo = useAppStore((s) => s.undo);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const settings = useAppStore((s) => s.settings);
  const [text, setText] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropFolderId, setDropFolderId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches) {
      inputRef.current?.focus();
    }
  }, []);

  const results = useMemo(() => {
    if (!text.trim()) return null;
    return filterBookmarks(index, parseQuery(text), meta).slice(0, 60);
  }, [text, index, meta]);

  const isDead = (b: FlatBookmark) => meta[b.urlKey]?.check?.status === 'dead';

  const groups = useMemo(() => groupByFolder(index).sort((a, b) => a.path.localeCompare(b.path)), [index]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = text.trim();
    if (!q) return;
    if (results && results.length > 0) {
      openBookmark(results[0].url);
      return;
    }
    webSearch(q, settings.ui.searchEngine, settings.ui.customSearchUrl);
    pushToast(t('在网上搜索「{v0}」', { v0: q }));
  };

  const moveToFolder = async (bookmarkId: string, folderId: string) => {
    const b = index.bookmarksById.get(bookmarkId);
    const target = index.foldersById.get(folderId);
    if (!b || !target || b.parentId === folderId) return;
    const rec = await moveBookmarksWithRecord([b], folderId);
    await pushOp(rec);
    await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: rec.summary });
    await reload();
    pushToast(t('已移到「{v0}」', { v0: target.title }), { label: t('撤销'), run: () => void undo(rec.id) });
  };

  const askMove = (b: FlatBookmark) => {
    const targets = index.folders.filter((f) => f.id !== b.parentId);
    if (targets.length === 0) {
      pushToast(t('没有其他文件夹'));
      return;
    }
    let targetId = targets[0].id;
    askConfirm(
      t('把「{v0}」移到所选文件夹？', { v0: b.title || b.url }),
      () => {
        void moveToFolder(b.id, targetId);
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

  return (
    <div className="page">
      <PageHeader title={t('书签导航')} subtitle={t('按目录浏览，点击在新标签页打开')} />
      <ThreeState loading={loading} error={error} empty={index.bookmarks.length === 0} emptyText={t('还没有书签')} onRetry={() => void reload()}>
        <div className="search-field">
          <Search size={18} className="shrink-0 text-[var(--text-3)]" aria-hidden />
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('搜索书签，回车搜网页')}
            aria-label={t('搜索书签，回车搜网页')}
          />
          <span className="kbd shrink-0">{t('回车')}</span>
        </div>

        {results !== null ? (
          <section className="card">
            <div className="card-head">
              <h2 className="text-[15px] font-semibold">{t('搜索结果')}</h2>
              <span className="text-xs text-[var(--text-3)]">
                {results.length > 0 ? tn(results.length, '找到 {v0} 个，按回车打开第一个') : t('没有匹配的书签，按回车在网上搜索「{v0}」', { v0: text.trim() })}
              </span>
            </div>
            <div className="card-body grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((b) => (
                <Tile key={b.id} b={b} dead={isDead(b)} onMove={() => askMove(b)} />
              ))}
            </div>
          </section>
        ) : (
          groups.map((g) => {
            const isDropTarget = dropFolderId === g.folderId;
            return (
              <section
                key={g.folderId}
                className="card transition-colors"
                style={
                  isDropTarget
                    ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 2px var(--accent-soft)', background: 'var(--accent-soft)' }
                    : undefined
                }
                onDragOver={(e) => {
                  if (!draggingId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropFolderId !== g.folderId) setDropFolderId(g.folderId);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDropFolderId((prev) => (prev === g.folderId ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData('application/x-baozi-bookmark') || draggingId;
                  if (id) void moveToFolder(id, g.folderId);
                  setDraggingId(null);
                  setDropFolderId(null);
                }}
              >
                <div className="card-head">
                  <h2 className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{g.path.split('/').pop()}</span>
                    {g.path.includes('/') && <span className="block truncate text-xs font-normal text-[var(--text-3)]">{g.path}</span>}
                  </h2>
                  <span className="shrink-0 text-xs text-[var(--text-3)]">{t('{v0} 个', { v0: g.bookmarks.length })}</span>
                </div>
                <div className="card-body grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
                  {[...g.bookmarks]
                    .sort((a, b) => Number(isDead(a)) - Number(isDead(b)))
                    .slice(0, 30)
                    .map((b) => (
                      <Tile
                        key={b.id}
                        b={b}
                        dead={isDead(b)}
                        onDragStart={() => setDraggingId(b.id)}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDropFolderId(null);
                        }}
                        onMove={() => askMove(b)}
                      />
                    ))}
                  {g.bookmarks.length > 30 && (
                    <span className="px-3 py-2 text-xs text-[var(--text-3)]">{tn(g.bookmarks.length - 30, '还有 {v0} 个未显示')}</span>
                  )}
                </div>
              </section>
            );
          })
        )}
      </ThreeState>
    </div>
  );
}

