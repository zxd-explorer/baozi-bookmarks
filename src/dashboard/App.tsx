import { useEffect } from 'react';
import { useAppStore } from './store/app';
import { useUiStore, parseRoute } from './store/ui';
import { Sidebar } from './components/Sidebar';
import { Toasts } from './components/Toast';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Onboarding } from './components/Onboarding';
import { CommandPalette } from './components/CommandPalette';
import { Overview } from './pages/Overview';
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

export function App() {
  const load = useAppStore((s) => s.load);
  const dark = useAppStore((s) => s.settings.ui.dark);
  const route = useUiStore((s) => s.route);
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);
  useBookmarkWatcher();

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    const onHash = () => {
      const next = parseRoute(location.hash);
      if (next !== useUiStore.getState().route) useUiStore.setState({ route: next });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="flex items-center justify-between border-b px-6 py-3"
          style={{ borderColor: 'var(--line)', background: 'var(--paper)' }}
        >
          <div className="text-sm text-[var(--muted)]">
            {new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}
          </div>
          <button
            onClick={() => setPaletteOpen(true)}
            className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs text-[var(--muted)]"
            style={{ borderColor: 'var(--line)', background: 'var(--card)' }}
          >
            搜书签 / 跳页
            <span className="rounded border px-1 text-[10px]" style={{ borderColor: 'var(--line)' }}>
              Ctrl K
            </span>
          </button>
        </header>
        <main className="flex-1 overflow-auto p-6">
          {route === 'overview' && <Overview />}
          {route === 'scan' && <ScanPage />}
          {route === 'duplicates' && <Duplicates />}
          {route === 'folders' && <Folders />}
          {route === 'tags' && <TagsPage />}
          {route === 'distribution' && <Distribution />}
          {route === 'timeline' && <Timeline />}
          {route === 'rules' && <RulesPage />}
          {route === 'smartfolders' && <SmartFolders />}
          {route === 'transfer' && <Transfer />}
          {route === 'settings' && <SettingsPage />}
        </main>
      </div>
      <Toasts />
      <ConfirmDialog />
      <Onboarding />
      <CommandPalette />
    </div>
  );
}
