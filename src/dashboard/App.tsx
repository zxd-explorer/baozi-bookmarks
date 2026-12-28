import { localeTag, resolveLang, setLang, t, tn } from '../core/i18n';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Menu, Pause, Play, Search } from 'lucide-react';
import { mergeSettings, useAppStore } from './store/app';
import { useScanStore } from './store/scan';
import { useUiStore, parseRoute, type Route } from './store/ui';
import { syncKeepAlive, type KeepAliveState } from './lib/keep-alive';
import { computeOverviewData } from '../core/overview';
import { startFullScan } from './lib/scan-start';
import { Sidebar } from './components/Sidebar';
import { TabStrip } from './components/TabStrip';
import { Toasts } from './components/Toast';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Onboarding } from './components/Onboarding';
import { CommandPalette } from './components/CommandPalette';
const Overview = lazy(() => import('./pages/Overview').then((m) => ({ default: m.Overview })));
const LauncherPage = lazy(() => import('./pages/LauncherPage').then((m) => ({ default: m.LauncherPage })));
const BookmarksPage = lazy(() => import('./pages/BookmarksPage').then((m) => ({ default: m.BookmarksPage })));
const OrganizePage = lazy(() => import('./pages/OrganizePage').then((m) => ({ default: m.OrganizePage })));
const ScanPage = lazy(() => import('./pages/ScanPage').then((m) => ({ default: m.ScanPage })));
const Duplicates = lazy(() => import('./pages/Duplicates').then((m) => ({ default: m.Duplicates })));
const Folders = lazy(() => import('./pages/Folders').then((m) => ({ default: m.Folders })));
const TagsPage = lazy(() => import('./pages/TagsPage').then((m) => ({ default: m.TagsPage })));
const Distribution = lazy(() => import('./pages/Distribution').then((m) => ({ default: m.Distribution })));
const Timeline = lazy(() => import('./pages/Timeline').then((m) => ({ default: m.Timeline })));
const RulesPage = lazy(() => import('./pages/RulesPage').then((m) => ({ default: m.RulesPage })));
const SmartFolders = lazy(() => import('./pages/SmartFolders').then((m) => ({ default: m.SmartFolders })));
const Transfer = lazy(() => import('./pages/Transfer').then((m) => ({ default: m.Transfer })));
const SharePage = lazy(() => import('./pages/SharePage').then((m) => ({ default: m.SharePage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const GuidePage = lazy(() => import('./pages/GuidePage').then((m) => ({ default: m.GuidePage })));
const AiPage = lazy(() => import('./pages/AiPage').then((m) => ({ default: m.AiPage })));
const UrlCleanPage = lazy(() => import('./pages/UrlCleanPage').then((m) => ({ default: m.UrlCleanPage })));
import { THEMES } from './lib/theme';
import type { BookmarkChangeEvent } from '../core/incremental';
import { pushRecent } from '../core/recent';
import { STORAGE_KEYS, getSynced, isSelfWrite, setStored } from '../core/storage';
import type { AuditEntry } from '../core/audit';
import type { Rule, Settings, SmartFolder, Snapshot } from '../core/types';
import type { OpRecord } from '../core/undo';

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
    type ExtraEvent = { addListener: (fn: () => void) => void; removeListener: (fn: () => void) => void };
    const extraEvents = chrome.bookmarks as unknown as Record<string, ExtraEvent | undefined>;
    const onImportEnded = extraEvents['onImportEnded'];
    const onChildrenReordered = extraEvents['onChildrenReordered'];
    chrome.bookmarks.onCreated.addListener(onCreated);
    chrome.bookmarks.onRemoved.addListener(onRemoved);
    chrome.bookmarks.onChanged.addListener(onChanged);
    chrome.bookmarks.onMoved.addListener(onMoved);
    onImportEnded?.addListener(onForceFull);
    onChildrenReordered?.addListener(onForceFull);
    return () => {
      window.clearTimeout(timer);
      chrome.bookmarks.onCreated.removeListener(onCreated);
      chrome.bookmarks.onRemoved.removeListener(onRemoved);
      chrome.bookmarks.onChanged.removeListener(onChanged);
      chrome.bookmarks.onMoved.removeListener(onMoved);
      onImportEnded?.removeListener(onForceFull);
      onChildrenReordered?.removeListener(onForceFull);
    };
  }, [applyBookmarkEvents, reload]);
}

function useScanCompletion() {
  const status = useScanStore((s) => s.status);
  useEffect(() => {
    if (status !== 'done') return;
    const scanState = useScanStore.getState();
    const appState = useAppStore.getState();
    const checked = Object.keys(scanState.results).length;
    const nextMeta = scanState.applyResults(appState.meta);
    const saved = appState.setMeta(nextMeta);
    void saved.then(() => {
      // 落盘完成后才清空扫描结果；期间若已开始新一轮扫描则不清理
      if (useScanStore.getState().status !== 'done') return;
      useScanStore.getState().acknowledge();
      useUiStore.getState().pushToast(tn(checked, '扫描完成，共检查 {v0} 个链接'));
    });
  }, [status]);
}

function useLang(): void {
  const pref = useAppStore((s) => s.settings.ui.lang ?? 'auto');
  const lang = resolveLang(pref, typeof navigator !== 'undefined' ? navigator.language : undefined);
  setLang(lang);
  useEffect(() => {
    document.documentElement.lang = localeTag();
  }, [lang]);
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
  const updateSettings = useAppStore((s) => s.updateSettings);
  return (
    <TabStrip label={t('主题')}>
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
            onClick={() => void updateSettings((cur) => ({ ...cur, ui: { ...cur.ui, theme: th.id } }))}
            className="inline-flex items-center gap-1"
          >
            <TIcon size={14} strokeWidth={1.75} aria-hidden />
          </button>
        );
      })}
    </TabStrip>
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
      <button type="button" className="btn btn-sm" onClick={pause} aria-label={t('暂停扫描 {v0}/{v1}', { v0: done, v1: total })}>
        <Pause size={13} strokeWidth={1.75} aria-hidden />
        <span className="topbar-scan-label">{t('暂停扫描 {v0}/{v1}', { v0: done, v1: total })}</span>
      </button>
    );
  }
  if (status === 'paused') {
    return (
      <button type="button" className="btn btn-sm btn-primary" onClick={resume} aria-label={t('继续扫描 {v0}/{v1}', { v0: done, v1: total })}>
        <Play size={13} strokeWidth={1.75} aria-hidden />
        <span className="topbar-scan-label">{t('继续扫描 {v0}/{v1}', { v0: done, v1: total })}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      className="btn btn-sm btn-primary"
      disabled={index.bookmarks.length === 0}
      onClick={() => void begin()}
      aria-label={t('开始扫描')}
    >
      <Play size={13} strokeWidth={1.75} aria-hidden />
      <span className="topbar-scan-label">{t('开始扫描')}</span>
    </button>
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
      <b className="tabular-nums text-[var(--text)]">{index.bookmarks.length === 0 ? '--' : score}</b>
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

function RoutePage({ route }: { route: Route }) {
  return (
    <Suspense fallback={<div className="p-2 text-xs text-[var(--text-3)]">{t('加载中…')}</div>}>
      <RoutePageInner route={route} />
    </Suspense>
  );
}

function RoutePageInner({ route }: { route: Route }) {
  switch (route) {
    case 'overview':
      return <Overview />;
    case 'launcher':
      return <LauncherPage />;
    case 'bookmarks':
      return <BookmarksPage />;
    case 'organize':
      return <OrganizePage />;
    case 'scan':
      return <ScanPage />;
    case 'duplicates':
      return <Duplicates />;
    case 'folders':
      return <Folders />;
    case 'tags':
      return <TagsPage />;
    case 'url-clean':
      return <UrlCleanPage />;
    case 'distribution':
      return <Distribution />;
    case 'timeline':
      return <Timeline />;
    case 'rules':
      return <RulesPage />;
    case 'smartfolders':
      return <SmartFolders />;
    case 'transfer':
      return <Transfer />;
    case 'share':
      return <SharePage />;
    case 'settings':
      return <SettingsPage />;
    case 'ai':
      return <AiPage />;
    case 'guide':
      return <GuidePage />;
    default:
      return null;
  }
}

export function App() {
  const load = useAppStore((s) => s.load);
  const route = useUiStore((s) => s.route);
  const navProgress = useUiStore((s) => s.navProgress);
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);
  const [navOpen, setNavOpen] = useState(false);
  const [mounted, setMounted] = useState<Route[]>(() => [route]);
  const keepRef = useRef<KeepAliveState>({ mounted: [route], hadTask: {}, keepUntilVisit: new Set() });
  useEffect(() => {
    const next = syncKeepAlive(keepRef.current, route, navProgress);
    keepRef.current = next;
    setMounted(next.mounted);
    if (next.evicted && next.evicted.length > 0) {
      useUiStore.getState().pushToast(t('后台保留页面超过上限，最早完成的任务结果已释放，请重新执行'));
    }
  }, [navProgress, route]);
  const [compactNav, setCompactNav] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches,
  );
  const navRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const navWasOpen = useRef(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1023px)');
    const onChange = () => setCompactNav(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  useEffect(() => {
    setNavOpen(false);
  }, [route]);
  useEffect(() => {
    const nav = navRef.current;
    const main = document.querySelector<HTMLElement>('.page-main');
    if (!compactNav) {
      nav?.removeAttribute('inert');
      nav?.removeAttribute('aria-hidden');
      main?.removeAttribute('inert');
      document.body.style.overflow = '';
      return;
    }
    if (!navOpen) {
      nav?.setAttribute('inert', '');
      nav?.setAttribute('aria-hidden', 'true');
      main?.removeAttribute('inert');
      document.body.style.overflow = '';
      if (navWasOpen.current) {
        navWasOpen.current = false;
        menuBtnRef.current?.focus();
      }
      return;
    }
    navWasOpen.current = true;
    nav?.removeAttribute('inert');
    nav?.setAttribute('aria-hidden', 'false');
    main?.setAttribute('inert', '');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusables = () =>
      Array.from(
        nav?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((el) => el.getClientRects().length > 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setNavOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const list = focusables();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !nav?.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !nav?.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => focusables()[0]?.focus());
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      main?.removeAttribute('inert');
    };
  }, [navOpen, compactNav]);
  useBookmarkWatcher();
  useTheme();
  useScanCompletion();
  useLang();

  useEffect(() => {
    void load();
  }, [load]);

  // 跨标签页/弹窗/同步存储变化实时反映到内存；自写事件通过 JSON 比对忽略，避免循环
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    let disposed = false;
    let syncQueue: Promise<void> = Promise.resolve();
    const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (disposed) return;
      const state = useAppStore.getState();
      if (area === 'local') {
        const next: Partial<ReturnType<typeof useAppStore.getState>> = {};
        const settingsChange = changes[STORAGE_KEYS.settings];
        if (settingsChange && settingsChange.newValue && !isSelfWrite('local', STORAGE_KEYS.settings, settingsChange.newValue)) {
          const merged = mergeSettings(settingsChange.newValue as Settings);
          if (!same(merged, state.settings)) next.settings = merged;
        }
        const metaChange = changes[STORAGE_KEYS.meta];
        if (
          metaChange &&
          metaChange.newValue !== undefined &&
          !isSelfWrite('local', STORAGE_KEYS.meta, metaChange.newValue) &&
          !same(metaChange.newValue, state.meta)
        ) {
          next.meta = (metaChange.newValue ?? {}) as typeof state.meta;
        }
        const opsChange = changes[STORAGE_KEYS.ops];
        if (
          opsChange &&
          opsChange.newValue !== undefined &&
          !isSelfWrite('local', STORAGE_KEYS.ops, opsChange.newValue) &&
          !same(opsChange.newValue, state.ops)
        ) {
          next.ops = (opsChange.newValue ?? []) as OpRecord[];
        }
        const auditChange = changes[STORAGE_KEYS.audit];
        if (
          auditChange &&
          auditChange.newValue !== undefined &&
          !isSelfWrite('local', STORAGE_KEYS.audit, auditChange.newValue) &&
          !same(auditChange.newValue, state.audit)
        ) {
          next.audit = (auditChange.newValue ?? []) as AuditEntry[];
        }
        const rulesChange = changes[STORAGE_KEYS.rules];
        if (
          rulesChange &&
          rulesChange.newValue !== undefined &&
          !isSelfWrite('local', STORAGE_KEYS.rules, rulesChange.newValue) &&
          !same(rulesChange.newValue, state.rules)
        ) {
          next.rules = (rulesChange.newValue ?? []) as Rule[];
        }
        const smartChange = changes[STORAGE_KEYS.smartFolders];
        if (
          smartChange &&
          smartChange.newValue !== undefined &&
          !isSelfWrite('local', STORAGE_KEYS.smartFolders, smartChange.newValue) &&
          !same(smartChange.newValue, state.smartFolders)
        ) {
          next.smartFolders = (smartChange.newValue ?? []) as SmartFolder[];
        }
        const snapChange = changes[STORAGE_KEYS.snapshots];
        if (
          snapChange &&
          snapChange.newValue !== undefined &&
          !isSelfWrite('local', STORAGE_KEYS.snapshots, snapChange.newValue) &&
          !same(snapChange.newValue, state.snapshots)
        ) {
          next.snapshots = (snapChange.newValue ?? []) as Snapshot[];
        }
        if (Object.keys(next).length > 0) useAppStore.setState(next);
      } else if (area === 'sync' && state.settings.sync) {
        const baseKeys = ['settings', 'meta', 'rules', 'smartFolders'] as const;
        // 分片子键（baozi.<key>.chunk.*）与标记先后到达都按基键归并触发重读
        const changedBases = baseKeys.filter((base) => {
          const key = STORAGE_KEYS[base];
          return Boolean(changes[key]) || Object.keys(changes).some((k) => k.startsWith(`${key}.chunk.`));
        });
        if (changedBases.length === 0) return;
        // 大值在 sync 中按分片保存，读到的是标记对象；统一经 getSynced 还原完整值。
        // 事件串行处理，避免多个异步读取乱序回写旧值。
        syncQueue = syncQueue
          .then(async () => {
            if (disposed) return;
            const next: Partial<ReturnType<typeof useAppStore.getState>> = {};
            if (changedBases.includes('settings')) {
              const synced = await getSynced<Settings | null>(STORAGE_KEYS.settings, null);
              const current = useAppStore.getState();
              if (synced && current.settings.sync && !isSelfWrite('sync', STORAGE_KEYS.settings, synced)) {
                const merged = mergeSettings({
                  ...synced,
                  ai: { ...(synced.ai ?? {}), apiKey: current.settings.ai.apiKey },
                });
                if (!same(merged, current.settings)) {
                  next.settings = merged;
                  void setStored(STORAGE_KEYS.settings, merged);
                }
              }
            }
            if (disposed) return;
            if (changedBases.includes('meta')) {
              const synced = await getSynced<ReturnType<typeof useAppStore.getState>['meta'] | null>(STORAGE_KEYS.meta, null);
              if (
                synced &&
                !isSelfWrite('sync', STORAGE_KEYS.meta, synced) &&
                !same(synced, useAppStore.getState().meta)
              ) {
                next.meta = synced;
                void setStored(STORAGE_KEYS.meta, synced);
              }
            }
            if (disposed) return;
            if (changedBases.includes('rules')) {
              const synced = await getSynced<Rule[] | null>(STORAGE_KEYS.rules, null);
              if (
                synced &&
                !isSelfWrite('sync', STORAGE_KEYS.rules, synced) &&
                !same(synced, useAppStore.getState().rules)
              ) {
                next.rules = synced;
                void setStored(STORAGE_KEYS.rules, synced);
              }
            }
            if (disposed) return;
            if (changedBases.includes('smartFolders')) {
              const synced = await getSynced<SmartFolder[] | null>(STORAGE_KEYS.smartFolders, null);
              if (
                synced &&
                !isSelfWrite('sync', STORAGE_KEYS.smartFolders, synced) &&
                !same(synced, useAppStore.getState().smartFolders)
              ) {
                next.smartFolders = synced;
                void setStored(STORAGE_KEYS.smartFolders, synced);
              }
            }
            if (!disposed && useAppStore.getState().settings.sync && Object.keys(next).length > 0) {
              useAppStore.setState(next);
            }
          })
          .catch(() => {});
      }
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      disposed = true;
      chrome.storage.onChanged.removeListener(onChanged);
    };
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

  // 页面关闭/刷新时保存扫描断点，避免运行中的进度直接丢失
  useEffect(() => {
    const onHide = () => {
      const scan = useScanStore.getState();
      if (scan.status === 'running') scan.pause();
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  return (
    <div className="app-shell flex h-full">
      {compactNav && navOpen && (
        <button
          type="button"
          className="app-nav-backdrop"
          aria-label={t('关闭导航')}
          onClick={() => setNavOpen(false)}
        />
      )}
      <div
        id="app-nav"
        ref={navRef}
        className={`app-nav ${navOpen ? 'app-nav-open' : ''}`}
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
              ref={menuBtnRef}
              type="button"
              className="icon-btn app-menu-btn shrink-0"
              aria-label={t('打开导航菜单')}
              aria-controls="app-nav"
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
        <main className="page-main min-h-0 flex-1 overflow-auto px-4 py-5 lg:px-8 lg:py-8">
          {(mounted.includes(route) ? mounted : [...mounted, route]).map((r) => (
            <div key={r} hidden={r !== route}>
              <RoutePage route={r} />
            </div>
          ))}
        </main>
      </div>
      <Toasts />
      <ConfirmDialog />
      <Onboarding />
      <CommandPalette />
    </div>
  );
}
