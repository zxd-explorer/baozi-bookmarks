import { localeTag, resolveLang, setLang, t } from '../core/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Menu, Pause, Play, Search } from 'lucide-react';
import { useAppStore } from './store/app';
import { useScanStore } from './store/scan';
import { useUiStore, parseRoute } from './store/ui';
import { computeOverviewData } from '../core/overview';
import { startFullScan } from './lib/scan-start';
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
import { SharePage } from './pages/SharePage';
import { SettingsPage } from './pages/SettingsPage';
import { GuidePage } from './pages/GuidePage';
import { AiPage } from './pages/AiPage';
import { UrlCleanPage } from './pages/UrlCleanPage';
import { THEMES } from './lib/theme';
import type { BookmarkChangeEvent } from '../core/incremental';
import { pushRecent } from '../core/recent';
import { STORAGE_KEYS } from '../core/storage';
import type { Snapshot } from '../core/types';

function useBookmarkWatcher() {
  const applyBookmarkEvents = useAppStore((s) => s.applyBookmarkEvents);
  const reload = useAppStore((s) => s.reload);
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.bookmarks?.onCreated) return;
    let timer: number | undefined;
    let queue: BookmarkChangeEvent[] = [];
    let forceFull = false;
    const flush = () => {
      if (forceFull) {
        forceFull = false;
        queue = [];
        void reload();
        return;
      }
      const batch = queue;
      queue = [];
      void applyBookmarkEvents(batch);
    };
    const schedule = (event?: BookmarkChangeEvent) => {
      if (event) queue.push(event);
      else forceFull = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(flush, 200);
    };
    const onCreated = (_id: string, node: chrome.bookmarks.BookmarkTreeNode) => {
      schedule({
        type: 'created',
        node: {
          id: node.id,
          parentId: node.parentId,
          title: node.title,
          ...(node.url !== undefined ? { url: node.url } : { children: [] }),
          ...(node.dateAdded !== undefined ? { dateAdded: node.dateAdded } : {}),
          ...(node.index !== undefined ? { index: node.index } : {}),
        },
      });
    };
    const onRemoved = (id: string) => schedule({ type: 'removed', id });
    const onChanged = (id: string, changeInfo: { title: string; url?: string }) =>
      schedule({
        type: 'changed',
        id,
        ...(changeInfo.title !== undefined ? { title: changeInfo.title } : {}),
        ...(changeInfo.url !== undefined ? { url: changeInfo.url } : {}),
      });
    const onMoved = (id: string, moveInfo: { parentId: string; index: number }) =>
      schedule({ type: 'moved', id, parentId: moveInfo.parentId, index: moveInfo.index });
    const onForceFull = () => schedule();
    chrome.bookmarks.onCreated.addListener(onCreated);
    chrome.bookmarks.onRemoved.addListener(onRemoved);
    chrome.bookmarks.onChanged.addListener(onChanged);
    chrome.bookmarks.onMoved.addListener(onMoved);
    chrome.bookmarks.onImportEnded?.addListener(onForceFull);
    chrome.bookmarks.onChildrenReordered?.addListener(onForceFull);
    return () => {
      window.clearTimeout(timer);
      chrome.bookmarks.onCreated.removeListener(onCreated);
      chrome.bookmarks.onRemoved.removeListener(onRemoved);
      chrome.bookmarks.onChanged.removeListener(onChanged);
      chrome.bookmarks.onMoved.removeListener(onMoved);
      chrome.bookmarks.onImportEnded?.removeListener(onForceFull);
      chrome.bookmarks.onChildrenReordered?.removeListener(onForceFull);
    };
  }, [applyBookmarkEvents, reload]);
}

function useScanCompletion() {
  const status = useScanStore((s) => s.status);
  useEffect(() => {
    if (status !== 'done') return;
    const scanState = useScanStore.getState();
    const appState = useAppStore.getState();
    const idToKey = new Map(appState.index.bookmarks.map((b) => [b.id, b.urlKey]));
    const checked = Object.keys(scanState.results).length;
    const nextMeta = scanState.applyResults(appState.meta, idToKey);
    const saved = appState.setMeta(nextMeta);
    scanState.acknowledge();
    void saved.then(() => {
      useUiStore.getState().pushToast(t('扫描完成，共检查 {v0} 个链接', { v0: checked }));
    });
  }, [status]);
}

function useLang(): string {
  const pref = useAppStore((s) => s.settings.ui.lang ?? 'auto');
  const lang = resolveLang(pref, typeof navigator !== 'undefined' ? navigator.language : undefined);
  setLang(lang);
  useEffect(() => {
    document.documentElement.lang = localeTag();
  }, [lang]);
  return lang;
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
    <div className="tab-strip" role="tablist" aria-label={t('主题')}>
      {THEMES.map((th) => {
        const TIcon = th.icon;
        return (
          <button
            key={th.id}
            type="button"
            role="tab"
            aria-selected={theme === th.id}
            title={t(th.label)}
            aria-label={t(th.label)}
            onClick={() => void setSettings({ ...settings, ui: { ...settings.ui, theme: th.id } })}
            className="inline-flex items-center gap-1"
          >
            <TIcon size={14} strokeWidth={1.75} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}

function TopbarScan() {
  const index = useAppStore((s) => s.index);
  const status = useScanStore((s) => s.status);
  const done = useScanStore((s) => s.done);
  const total = useScanStore((s) => s.total);
  const pause = useScanStore((s) => s.pause);
  const resume = useScanStore((s) => s.resume);

  const begin = async () => {
    await startFullScan();
  };

  if (status === 'running') {
    return (
      <button type="button" className="btn btn-sm" onClick={pause}>
        <Pause size={13} strokeWidth={1.75} aria-hidden />
        {t('暂停扫描 {v0}/{v1}', { v0: done, v1: total })}
      </button>
    );
  }
  if (status === 'paused') {
    return (
      <button type="button" className="btn btn-sm btn-primary" onClick={resume}>
        <Play size={13} strokeWidth={1.75} aria-hidden />
        {t('继续扫描 {v0}/{v1}', { v0: done, v1: total })}
      </button>
    );
  }
  return (
    <button type="button" className="btn btn-sm btn-primary" disabled={index.bookmarks.length === 0} onClick={() => void begin()}>
      <Play size={13} strokeWidth={1.75} aria-hidden />
      {t('开始扫描')}</button>
  );
}

function TopbarScore() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const setRoute = useUiStore((s) => s.setRoute);
  const score = useMemo(() => computeOverviewData(index, meta).score, [index, meta]);
  return (
    <button
      type="button"
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs transition-colors hover:bg-[var(--sub)]"
      style={{ borderColor: 'var(--border)', color: 'var(--text-2)' }}
      title={t('查看总览')}
      onClick={() => setRoute('overview')}
    >
      <Activity size={13} strokeWidth={1.75} aria-hidden />
      <span className="topbar-score-label">{t('整理度')}</span>{' '}
      <b className="tabular-nums text-[var(--text)]">{score}</b>
    </button>
  );
}

function TopbarLastScan() {
  const meta = useAppStore((s) => s.meta);
  const lastScan = useMemo(() => {
    let max = 0;
    for (const e of Object.values(meta)) {
      const t = e.check?.checkedAt ?? 0;
      if (t > max) max = t;
    }
    return max;
  }, [meta]);
  return (
    <div className="topbar-lastscan min-w-0 truncate text-xs text-[var(--text-3)]" title={lastScan > 0 ? new Date(lastScan).toLocaleString(localeTag()) : t('还没扫描过')}>
      {lastScan > 0
        ? t('上次扫描 {v0}', { v0: new Date(lastScan).toLocaleString(localeTag(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) })
        : t('还没扫描过')}
    </div>
  );
}

export function App() {
  const load = useAppStore((s) => s.load);
  const route = useUiStore((s) => s.route);
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => {
    setNavOpen(false);
  }, [route]);
  useBookmarkWatcher();
  useTheme();
  useScanCompletion();
  const lang = useLang();

  useEffect(() => {
    void load();
  }, [load]);

  // 弹窗创建/导入恢复点会直接写 storage；仪表盘打开期间同步到内存，避免后续操作覆盖掉新恢复点
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      const change = changes[STORAGE_KEYS.snapshots];
      if (!change) return;
      const next = Array.isArray(change.newValue) ? (change.newValue as Snapshot[]) : [];
      if (JSON.stringify(next) !== JSON.stringify(useAppStore.getState().snapshots)) {
        useAppStore.setState({ snapshots: next });
      }
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  useEffect(() => {
    const onHash = () => {
      const next = parseRoute(location.hash);
      if (next !== useUiStore.getState().route) useUiStore.setState({ route: next });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const prevRoute = useRef<typeof route | null>(null);
  useEffect(() => {
    const prev = prevRoute.current;
    prevRoute.current = route;
    if (prev === null || prev === route) return;
    const app = useAppStore.getState();
    const cur = app.settings;
    const next = pushRecent(cur.ui.recentRoutes ?? [], route, 5);
    if (JSON.stringify(next) === JSON.stringify(cur.ui.recentRoutes ?? [])) return;
    void app.setSettings({ ...cur, ui: { ...cur.ui, recentRoutes: next } });
  }, [route]);

  return (
    <div key={lang} className="app-shell flex h-full">
      <div
        className={`app-nav ${navOpen ? 'app-nav-open' : ''}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) setNavOpen(false);
        }}
      >
        <Sidebar />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="app-topbar flex items-center justify-between gap-3 border-b px-4 py-3 lg:px-8"
          style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
        >
          <div className="topbar-left flex min-w-0 items-center gap-2">
            <button
              type="button"
              className="icon-btn app-menu-btn shrink-0"
              aria-label={t('打开导航菜单')}
              aria-expanded={navOpen}
              onClick={() => setNavOpen((v) => !v)}
            >
              <Menu size={18} strokeWidth={1.75} aria-hidden />
            </button>
            <TopbarLastScan />
          </div>
          <div className="topbar-right flex min-w-0 flex-wrap items-center justify-end gap-2">
            <div className="topbar-tools flex min-w-0 items-center gap-2">
              <TopbarScore />
              <TopbarScan />
            </div>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label={t('打开搜索和跳转面板')}
              className="topbar-search flex min-h-10 min-w-0 items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-[13px] text-[var(--text-3)]"
              style={{ borderColor: 'var(--border-strong)', background: 'var(--card)' }}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Search size={14} strokeWidth={1.75} aria-hidden />
                <span className="truncate">{t('搜索书签、页面或动作')}</span>
              </span>
              <span className="kbd hidden md:inline-flex">Ctrl K</span>
            </button>
            <ThemeSwitch />
          </div>
        </header>
        <main className="page-main flex-1 overflow-auto px-4 py-5 lg:px-8 lg:py-8">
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
          {route === 'share' && <SharePage />}
          {route === 'settings' && <SettingsPage />}
          {route === 'ai' && <AiPage />}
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
