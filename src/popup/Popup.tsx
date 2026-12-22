import { useEffect, useState } from 'react';
import { ChevronRight, Play, Save, X } from 'lucide-react';
import { localeTag, resolveLang, setLang, t } from '../core/i18n';
import { STORAGE_KEYS, getStored, getSynced, setStored } from '../core/storage';
import { DEFAULT_SETTINGS, type MetaMap, type Settings, type Snapshot } from '../core/types';
import { flattenTree } from '../core/tree';
import { computeTaskCounts } from '../core/tasks';
import { barTopLevelCount, BAR_LIMIT } from '../core/pollute';
import { addSnapshot, snapshotFromIndex } from '../core/snapshots';
import { buildHash } from '../core/hash';
import { loadTree } from '../dashboard/lib/chrome-bookmarks';

interface PopupStats {
  dead: number;
  dup: number;
  empty: number;
  over: number;
  bookmarks: number;
}

const DASHBOARD_TAB_KEY = 'baozi.dashboardTabId';

function openDashboard(route: string, params: Record<string, string | undefined> = {}): void {
  const url = `${chrome.runtime.getURL('dashboard.html')}${buildHash(route, params)}`;
  void (async () => {
    try {
      const stored = await chrome.storage.session?.get(DASHBOARD_TAB_KEY);
      const tabId = stored?.[DASHBOARD_TAB_KEY];
      if (typeof tabId === 'number') {
        try {
          const tab = await chrome.tabs.get(tabId);
          if (tab?.id !== undefined) {
            await chrome.tabs.update(tab.id, { url, active: true });
            if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
            window.close();
            return;
          }
        } catch {
          // 标签页已关闭，下面新建
        }
      }
    } catch {
      // storage.session 不可用时新建
    }
    try {
      const created = await chrome.tabs.create({ url });
      if (created.id !== undefined) {
        await chrome.storage.session?.set({ [DASHBOARD_TAB_KEY]: created.id }).catch(() => {});
      }
    } catch {
      // ignore
    }
    window.close();
  })();
}

export function Popup() {
  const [stats, setStats] = useState<PopupStats | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let disposed = false;
    const load = async () => {
      try {
        const [localSettings, localMeta, tree] = await Promise.all([
          getStored<Partial<Settings>>(STORAGE_KEYS.settings, {}),
          getStored<MetaMap>(STORAGE_KEYS.meta, {}),
          loadTree(),
        ]);
        const syncedSettings = localSettings.sync
          ? await getSynced<Partial<Settings> | null>(STORAGE_KEYS.settings, null)
          : null;
        const settings: Settings = {
          ...DEFAULT_SETTINGS,
          ...localSettings,
          ai: {
            ...DEFAULT_SETTINGS.ai,
            ...(localSettings.ai ?? {}),
            ...(syncedSettings?.ai ?? {}),
            apiKey: localSettings.ai?.apiKey ?? '',
          },
          scan: { ...DEFAULT_SETTINGS.scan, ...(localSettings.scan ?? {}), ...(syncedSettings?.scan ?? {}) },
          ui: { ...DEFAULT_SETTINGS.ui, ...(localSettings.ui ?? {}), ...(syncedSettings?.ui ?? {}) },
          sync: localSettings.sync ?? false,
          customTags: syncedSettings?.customTags ?? localSettings.customTags ?? [],
        };
        let meta: MetaMap = localMeta;
        if (localSettings.sync) {
          const syncedMeta = await getSynced<MetaMap | null>(STORAGE_KEYS.meta, null);
          if (syncedMeta) meta = syncedMeta;
        }
        const pref = settings.ui?.lang ?? 'auto';
        setLang(resolveLang(pref, navigator.language));
        document.documentElement.lang = localeTag();
        const theme = settings.ui?.theme ?? 'system';
        const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        document.documentElement.classList.toggle('dark', dark);
        const index = flattenTree(tree);
        const counts = computeTaskCounts(index, meta);
        const bar = barTopLevelCount(index);
        if (disposed) return;
        setStats({
          dead: counts.broken,
          dup: counts.duplicates,
          empty: counts.emptyFolders,
          over: Math.max(0, bar - BAR_LIMIT),
          bookmarks: index.bookmarks.length,
        });
      } catch {
        if (!disposed) setMsg(t('读取书签失败'));
      }
    };
    void load();
    const onChanged = () => void load();
    chrome.storage?.onChanged?.addListener(onChanged);
    return () => {
      disposed = true;
      chrome.storage?.onChanged?.removeListener(onChanged);
    };
  }, []);

  const createSnapshot = async () => {
    setBusy(true);
    try {
      const [tree, localSettings, localMeta, snapshots] = await Promise.all([
        loadTree(),
        getStored<Partial<Settings>>(STORAGE_KEYS.settings, {}),
        getStored<MetaMap>(STORAGE_KEYS.meta, {}),
        getStored<Snapshot[]>(STORAGE_KEYS.snapshots, []),
      ]);
      let meta = localMeta;
      if (localSettings.sync) {
        const syncedMeta = await getSynced<MetaMap | null>(STORAGE_KEYS.meta, null);
        if (syncedMeta) meta = syncedMeta;
      }
      const index = flattenTree(tree);
      if (index.bookmarks.length === 0) {
        setMsg(t('还没有书签，无法创建恢复点'));
        return;
      }
      const summary = '弹窗手动创建';
      const snap = snapshotFromIndex(index, meta, tree, summary, [summary]);
      const ok = await setStored(STORAGE_KEYS.snapshots, addSnapshot(snapshots, snap));
      if (!ok) throw new Error('storage failed');
      setMsg(t('已创建恢复点'));
    } catch {
      setMsg(t('创建恢复点失败'));
    } finally {
      setBusy(false);
    }
  };

  const tiles: { key: keyof PopupStats; label: string; tone: string; onClick: () => void }[] = stats
    ? [
        { key: 'dead', label: t('失效'), tone: 'var(--danger)', onClick: () => openDashboard('scan') },
        { key: 'dup', label: t('重复'), tone: 'var(--accent-ink)', onClick: () => openDashboard('duplicates') },
        { key: 'empty', label: t('空文件夹'), tone: 'var(--warn)', onClick: () => openDashboard('folders') },
        {
          key: 'over',
          label: t('顶层超标'),
          tone: 'var(--accent-ink)',
          onClick: () => openDashboard('folders', stats.over > 0 ? { focus: '__bar__' } : {}),
        },
      ]
    : [];

  return (
    <div className="min-h-full p-3.5" style={{ background: 'var(--bg)', color: 'var(--text)', width: 320 }}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-bold">{t('包子书签整理')}</div>
          <div className="text-[11px] text-[var(--text-3)]">
            {stats ? t('书签总数 {v0}', { v0: stats.bookmarks }) : t('正在读取书签…')}
          </div>
        </div>
        <button type="button" className="icon-btn" aria-label={t('关闭')} onClick={() => window.close()}>
          <X size={14} aria-hidden />
        </button>
      </div>

      {stats ? (
        <div className="grid grid-cols-2 gap-2">
          {tiles.map((tile) => (
            <button
              key={tile.key}
              type="button"
              onClick={tile.onClick}
              className="stat-tile flex min-h-[88px] !flex-col !items-stretch !justify-between !p-2.5 text-left"
              style={{ border: '1px solid var(--border)' }}
            >
              <div className="label min-h-8 leading-tight">{tile.label}</div>
              <div className="mt-1 flex items-center justify-between gap-1">
                <span className="text-xl font-bold leading-none tabular-nums" style={{ color: stats[tile.key] > 0 ? tile.tone : 'var(--text-3)' }}>
                  {stats[tile.key]}
                </span>
                <ChevronRight size={14} className="text-[var(--text-3)]" aria-hidden />
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="panel p-4 text-center text-xs text-[var(--text-3)]">{t('正在读取书签…')}</div>
      )}

      <div className="mt-3 grid grid-cols-1 gap-1.5">
        <button type="button" className="btn btn-primary justify-center" onClick={() => openDashboard('overview')}>
          {t('打开整理')}
        </button>
        <button type="button" className="btn justify-center" onClick={() => openDashboard('scan')}>
          <Play size={13} aria-hidden />
          {t('开始扫描')}
        </button>
        <button type="button" className="btn justify-center" disabled={busy} onClick={() => void createSnapshot()}>
          <Save size={13} aria-hidden />
          {busy ? t('创建中…') : t('创建恢复点')}
        </button>
      </div>

      {msg && <div className="mt-2 text-center text-xs text-[var(--text-3)]" role="status" aria-live="polite">{msg}</div>}
    </div>
  );
}
