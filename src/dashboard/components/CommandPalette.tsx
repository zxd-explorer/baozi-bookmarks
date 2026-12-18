import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { NAV, useUiStore } from '../store/ui';
import { useAppStore } from '../store/app';
import { filterBookmarks, parseQuery } from '../../core/search';
import type { Route } from '../store/ui';

export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen);
  const setOpen = useUiStore((s) => s.setPaletteOpen);
  const setRoute = useUiStore((s) => s.setRoute);
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      }
      if (e.key === 'Escape' && open) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  useEffect(() => {
    if (open) {
      setText('');
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const results = useMemo(() => {
    if (!open) return [];
    const q = parseQuery(text);
    if (!text.trim()) return index.bookmarks.slice(0, 12);
    return filterBookmarks(index, q, meta).slice(0, 20);
  }, [open, text, index, meta]);

  const commands = useMemo(() => {
    const needle = text.trim().toLowerCase();
    return NAV.filter((n) => !needle || n.label.includes(needle) || n.id.includes(needle));
  }, [text]);

  if (!open) return null;

  const go = (r: Route) => {
    setRoute(r);
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-[12vh]" onClick={() => setOpen(false)}>
      <div className="card w-full max-w-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: 'var(--line)' }}>
          <Search size={16} className="text-[var(--muted)]" />
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="搜书签，或输入页面名跳转…"
            className="w-full bg-transparent text-sm outline-none"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (commands[0]) {
                  go(commands[0].id);
                } else if (results[0]) {
                  void chrome.tabs.create({ url: results[0].url });
                  setOpen(false);
                }
              }
            }}
          />
        </div>
        <div className="max-h-80 overflow-auto p-1">
          {commands.length > 0 && (
            <>
              <div className="px-2 py-1 text-xs text-[var(--muted)]">页面</div>
              {commands.map((c) => (
                <button
                  key={c.id}
                  onClick={() => go(c.id)}
                  className="flex w-full items-center justify-between rounded px-2 py-1.5 text-sm hover:bg-[var(--paper-2)]"
                >
                  <span>{c.label}</span>
                  <span className="text-xs text-[var(--muted)]">#/{c.id}</span>
                </button>
              ))}
            </>
          )}
          {results.length > 0 && (
            <>
              <div className="px-2 py-1 text-xs text-[var(--muted)]">书签</div>
              {results.map((b) => (
                <button
                  key={b.id}
                  onClick={() => {
                    void chrome.tabs.create({ url: b.url });
                    setOpen(false);
                  }}
                  className="flex w-full flex-col rounded px-2 py-1.5 text-left hover:bg-[var(--paper-2)]"
                >
                  <span className="truncate text-sm">{b.title || b.url}</span>
                  <span className="truncate text-xs text-[var(--muted)]">{b.folderPath}</span>
                </button>
              ))}
            </>
          )}
          {commands.length === 0 && results.length === 0 && (
            <div className="px-3 py-6 text-center text-sm text-[var(--muted)]">没有匹配的内容</div>
          )}
        </div>
      </div>
    </div>
  );
}
