import { getLang, t } from '../../core/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { NAV, navLabel, useUiStore } from '../store/ui';
import { startFullScan } from '../lib/scan-start';
import { useAppStore } from '../store/app';
import { snapshotFromIndex, addSnapshot } from '../../core/snapshots';
import { filterBookmarks, parseQuery } from '../../core/search';
import { Dialog } from './Dialog';
import type { Route } from '../store/ui';

export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen);
  const setOpen = useUiStore((s) => s.setPaletteOpen);
  const setRoute = useUiStore((s) => s.setRoute);
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const pushToast = useUiStore((s) => s.pushToast);
  const settings = useAppStore((s) => s.settings);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  useEffect(() => {
    if (open) {
      setText('');
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo(() => {
    if (!open || !text.trim()) return [];
    return filterBookmarks(index, parseQuery(text), meta).slice(0, 20);
  }, [open, text, index, meta]);

  const recentRoutes = settings.ui.recentRoutes ?? [];
  const commands = useMemo(() => {
    const needle = text.trim().toLowerCase();
    const recentSet = needle ? new Set<string>() : new Set(recentRoutes);
    return NAV.filter(
      (n) =>
        !recentSet.has(n.id) &&
        (!needle || navLabel(n.id).toLowerCase().includes(needle) || n.id.includes(needle)),
    );
  }, [text, recentRoutes, getLang()]);

  const go = (r: Route) => {
    setRoute(r);
    setOpen(false);
  };

  const actions = [
    {
      label: t('开始扫描'),
      hint: t('扫描'),
      run: () => {
        void startFullScan();
        setOpen(false);
      },
    },
    {
      label: t('创建恢复点'),
      hint: t('备份'),
      run: () => {
        const st = useAppStore.getState();
        const snap = snapshotFromIndex(st.index, st.meta, st.tree, '命令面板创建');
        void st.setSnapshots(addSnapshot(st.snapshots, snap)).then(() => pushToast(t('已创建恢复点')));
        setOpen(false);
      },
    },
    {
      label: t('切换主题'),
      hint: t('外观'),
      run: () => {
        const st = useAppStore.getState();
        const cur = st.settings.ui.theme;
        const next = cur === 'system' ? 'light' : cur === 'light' ? 'dark' : 'system';
        void st.updateSettings((cur) => ({ ...cur, ui: { ...cur.ui, theme: next } }));
        pushToast(t('主题：{v0}', { v0: next === 'system' ? t('跟随系统') : next === 'dark' ? t('深色') : t('浅色') }));
        setOpen(false);
      },
    },
    { label: t('新建规则'), hint: t('规则'), run: () => go('rules') },
  ].filter((a) => !text.trim() || a.label.toLowerCase().includes(text.trim().toLowerCase()));

  const recentEntries = text.trim()
    ? []
    : recentRoutes
        .map((id) => NAV.find((n) => n.id === id))
        .filter((n): n is (typeof NAV)[number] => !!n)
        .map((n) => ({
          kind: t('最近'),
          label: navLabel(n.id),
          sub: '',
          hint: `#/${n.id}`,
          run: () => go(n.id),
        }));
  const entries = [
    ...recentEntries,
    ...commands.map((c) => ({ kind: t('页面'), label: navLabel(c.id), sub: '', hint: `#/${c.id}`, run: () => go(c.id) })),
    ...actions.map((a) => ({ kind: t('动作'), label: a.label, sub: '', hint: a.hint, run: a.run })),
    ...results.map((b) => ({
      kind: t('书签'),
      label: b.title || b.url,
      sub: b.url,
      hint: b.folderPath,
      run: () => {
        void chrome.tabs.create({ url: b.url });
        setOpen(false);
      },
    })),
  ];
  const selected = Math.min(active, Math.max(0, entries.length - 1));

  useEffect(() => {
    if (!open) return;
    document.getElementById(`palette-option-${selected}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, selected, text]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const count = Math.max(1, entries.length);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((selected + 1) % count);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((selected - 1 + count) % count);
    } else if (e.key === 'Enter') {
      entries[selected]?.run();
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  let lastKind = '';

  return (
    <Dialog open={open} onClose={() => setOpen(false)} label={t('搜索和跳转')}>
      <div className="flex items-center gap-2.5 border-b px-4 py-2" style={{ borderColor: 'var(--border)' }}>
        <Search size={18} className="shrink-0 text-[var(--text-3)]" aria-hidden />
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder={t('搜索书签、页面或动作…')}
          role="combobox"
          aria-expanded={open}
          aria-controls="palette-listbox"
          aria-activedescendant={entries.length > 0 ? `palette-option-${selected}` : undefined}
          aria-label={t('搜索书签、页面或动作')}
          className="h-11 w-full bg-transparent text-[15px] outline-none"
        />
      </div>
      <div id="palette-listbox" className="max-h-80 overflow-auto p-2" role="listbox" aria-label={t('结果')}>
        {entries.length === 0 && <div className="px-3 py-6 text-center text-sm text-[var(--text-3)]">{t('没有匹配的内容')}</div>}
        {entries.map((entry, i) => {
          const showHeader = entry.kind !== lastKind;
          lastKind = entry.kind;
          return (
            <div key={`${entry.kind}-${i}`}>
              {showHeader && <div className="px-2 pb-1 pt-2 text-xs text-[var(--text-3)]">{entry.kind}</div>}
              <button
                id={`palette-option-${i}`}
                type="button"
                role="option"
                aria-selected={i === selected}
                onMouseEnter={() => setActive(i)}
                onClick={entry.run}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm"
                style={{ background: i === selected ? 'var(--sub)' : 'transparent' }}
              >
                <span className="min-w-0">
                  <span className="block truncate">{entry.label}</span>
                  {entry.sub && <span className="block truncate text-xs text-[var(--text-3)]">{entry.sub}</span>}
                </span>
                <span className="max-w-[40%] shrink-0 truncate text-xs text-[var(--text-3)]" title={entry.hint}>{entry.hint}</span>
              </button>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
