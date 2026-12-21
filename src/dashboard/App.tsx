import { useEffect, useMemo, useRef } from 'react';
import { Monitor, Moon, Search, Sun } from 'lucide-react';
import { useAppStore } from './store/app';
import { useUiStore, parseRoute } from './store/ui';
import { Sidebar } from './components/Sidebar';
import { Toasts } from './components/Toast';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Onboarding } from './components/Onboarding';
import { CommandPalette } from './components/CommandPalette';
import { Overview } from './pages/Overview';
import { LauncherPage } from './pages/LauncherPage';
import { BookmarksPage } from './pages/BookmarksPage';
import { OrganizePage } from './pages/OrganizePage';
import { ScanPage } from './pages/ScanPage';
import { Duplicates } from './pages/Duplicates';
import { Folders } from './pages/Folders';
import { TagsPage } from './pages/TagsPage';
import { Distribution } from './pages/Distribution';
import { Timeline } from './pages/Timeline';
import { RulesPage } from './pages/RulesPage';
import { SmartFolders } from './pages/SmartFolders';
import { Transfer } from './pages/Transfer';
import { SettingsPage } from './pages/SettingsPage';
import { GuidePage } from './pages/GuidePage';
import { AiPage } from './pages/AiPage';
import { UrlCleanPage } from './pages/UrlCleanPage';
import { SafetyPage } from './pages/SafetyPage';

const THEMES = [
  { id: 'system' as const, label: '跟随系统', icon: Monitor },
  { id: 'light' as const, label: '浅色', icon: Sun },
  { id: 'dark' as const, label: '深色', icon: Moon },
];

function useBookmarkWatcher() {
  const reload = useAppStore((s) => s.reload);
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.bookmarks?.onCreated) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void reload(), 200);
    };
    chrome.bookmarks.onCreated.addListener(schedule);
    chrome.bookmarks.onRemoved.addListener(schedule);
    chrome.bookmarks.onChanged.addListener(schedule);
    chrome.bookmarks.onMoved.addListener(schedule);
    return () => {
      window.clearTimeout(timer);
      chrome.bookmarks.onCreated.removeListener(schedule);
      chrome.bookmarks.onRemoved.removeListener(schedule);
      chrome.bookmarks.onChanged.removeListener(schedule);
      chrome.bookmarks.onMoved.removeListener(schedule);
    };
  }, [reload]);
}

function useTheme() {
  const theme = useAppStore((s) => s.settings.ui.theme);
  const prevDark = useRef<boolean | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const root = document.documentElement;
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches);
      const changed = prevDark.current !== null && prevDark.current !== dark;
      if (changed && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        root.classList.add('theme-transition');
        void root.offsetWidth;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => root.classList.remove('theme-transition'), 380);
      }
      root.classList.toggle('dark', dark);
      root.style.colorScheme = dark ? 'dark' : 'light';
      prevDark.current = dark;
    };
    apply();
    media.addEventListener('change', apply);
    return () => {
      media.removeEventListener('change', apply);
      window.clearTimeout(timer.current);
    };
  }, [theme]);
}

function ThemeSwitch() {
  const theme = useAppStore((s) => s.settings.ui.theme);
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  return (
    <div className="tab-strip" role="tablist" aria-label="主题">
      {THEMES.map((t) => {
        const TIcon = t.icon;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={theme === t.id}
            title={t.label}
            aria-label={t.label}
            onClick={() => void setSettings({ ...settings, ui: { ...settings.ui, theme: t.id } })}
            className="inline-flex items-center gap-1"
          >
            <TIcon size={14} strokeWidth={1.75} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}

export function App() {
  const load = useAppStore((s) => s.load);
  const meta = useAppStore((s) => s.meta);
  const route = useUiStore((s) => s.route);
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);
  useBookmarkWatcher();
  useTheme();

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onHash = () => {
      const next = parseRoute(location.hash);
      if (next !== useUiStore.getState().route) useUiStore.setState({ route: next });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const lastScan = useMemo(() => {
    let max = 0;
    for (const e of Object.values(meta)) {
      const t = e.check?.checkedAt ?? 0;
      if (t > max) max = t;
    }
    return max;
  }, [meta]);

  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="flex items-center justify-between gap-4 border-b px-8 py-3"
          style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
        >
          <div className="text-xs text-[var(--text-3)]">
            {lastScan > 0 ? `上次扫描 ${new Date(lastScan).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : '还没扫描过'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="打开搜索和跳转面板"
              className="flex min-h-10 w-80 items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-[13px] text-[var(--text-3)]"
              style={{ borderColor: 'var(--border-strong)', background: 'var(--card)' }}
            >
              <span className="flex items-center gap-2">
                <Search size={14} strokeWidth={1.75} aria-hidden />
                搜索书签、页面或动作
              </span>
              <span className="kbd">Ctrl K</span>
            </button>
            <ThemeSwitch />
          </div>
        </header>
        <main className="flex-1 overflow-auto px-8 py-8">
          {route === 'overview' && <Overview />}
          {route === 'launcher' && <LauncherPage />}
          {route === 'bookmarks' && <BookmarksPage />}
          {route === 'organize' && <OrganizePage />}
          {route === 'scan' && <ScanPage />}
          {route === 'duplicates' && <Duplicates />}
          {route === 'folders' && <Folders />}
          {route === 'tags' && <TagsPage />}
          {route === 'url-clean' && <UrlCleanPage />}
          {route === 'distribution' && <Distribution />}
          {route === 'timeline' && <Timeline />}
          {route === 'rules' && <RulesPage />}
          {route === 'smartfolders' && <SmartFolders />}
          {route === 'transfer' && <Transfer />}
          {route === 'settings' && <SettingsPage />}
          {route === 'ai' && <AiPage />}
          {route === 'safety' && <SafetyPage />}
          {route === 'guide' && <GuidePage />}
        </main>
      </div>
      <Toasts />
      <ConfirmDialog />
      <Onboarding />
      <CommandPalette />
    </div>
  );
}
