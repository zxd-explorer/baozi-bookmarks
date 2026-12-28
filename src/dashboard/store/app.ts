import { create } from 'zustand';
import type {
  BookmarkIndex,
  MetaMap,
  Rule,
  Settings,
  SmartFolder,
  Snapshot,
  TreeNode,
} from '../../core/types';
import { DEFAULT_SETTINGS } from '../../core/types';
import type { OpRecord } from '../../core/undo';
import { recordOp, markUndone, canUndo, remapFolderIds, restoreCustomTags } from '../../core/undo';
import type { AuditEntry } from '../../core/audit';
import { appendAudit } from '../../core/audit';
import { STORAGE_KEYS, getStored, getSynced, setStored, setSynced } from '../../core/storage';
import { flattenTree } from '../../core/tree';
import {
  INCREMENTAL_INDEX_THRESHOLD,
  applyIndexEvent,
  applyTreeEvent,
  reorderIndex,
  type BookmarkChangeEvent,
} from '../../core/incremental';
import { loadTree } from '../lib/chrome-bookmarks';
import { undoRecord } from '../lib/ops';
import { addSnapshot, snapshotFromIndex } from '../../core/snapshots';
import { normalizeSearchEngine } from '../../core/search-engine';

export const EMPTY_INDEX: BookmarkIndex = {
  bookmarks: [],
  folders: [],
  foldersById: new Map(),
  bookmarksById: new Map(),
};

export interface AppState {
  index: BookmarkIndex;
  tree: TreeNode[];
  meta: MetaMap;
  settings: Settings;
  ops: OpRecord[];
  audit: AuditEntry[];
  rules: Rule[];
  smartFolders: SmartFolder[];
  snapshots: Snapshot[];
  visits: Record<string, number>;
  lastVisit: Record<string, number>;
  historyLoaded: boolean;
  loading: boolean;
  error: string | null;
  loaded: boolean;
  /** 最近一次同步写入失败（配额/离线），设置页据此提示。 */
  syncFailed: boolean;

  load: () => Promise<void>;
  reload: () => Promise<void>;
  applyBookmarkEvents: (events: BookmarkChangeEvent[]) => Promise<void>;
  setMeta: (meta: MetaMap) => Promise<void>;
  updateMeta: (updater: (meta: MetaMap) => MetaMap) => Promise<MetaMap>;
  updateMetaEntry: (urlKey: string, patch: Partial<MetaMap[string]>) => Promise<void>;
  setSettings: (settings: Settings) => Promise<boolean>;
  updateSettings: (updater: (settings: Settings) => Settings) => Promise<boolean>;
  pushOp: (rec: OpRecord) => Promise<void>;
  pushAudit: (entry: AuditEntry) => Promise<void>;
  undo: (opId: string) => Promise<void>;
  setRules: (rules: Rule[]) => Promise<void>;
  setSmartFolders: (folders: SmartFolder[]) => Promise<void>;
  setSnapshots: (snapshots: Snapshot[]) => Promise<void>;
  setVisits: (visits: Record<string, number>, lastVisit: Record<string, number>) => void;
}

export function mergeSettings(raw: Partial<Settings> | undefined): Settings {
  if (!raw) {
    return {
      ...DEFAULT_SETTINGS,
      ai: { ...DEFAULT_SETTINGS.ai },
      scan: { ...DEFAULT_SETTINGS.scan, excludedHosts: [...(DEFAULT_SETTINGS.scan.excludedHosts ?? [])] },
      ui: {
        ...DEFAULT_SETTINGS.ui,
        recentSearches: [...(DEFAULT_SETTINGS.ui.recentSearches ?? [])],
        recentRoutes: [...(DEFAULT_SETTINGS.ui.recentRoutes ?? [])],
      },
      customTags: [...DEFAULT_SETTINGS.customTags],
    };
  }
  return {
    ai: { ...DEFAULT_SETTINGS.ai, ...raw.ai },
    scan: {
      ...DEFAULT_SETTINGS.scan,
      ...raw.scan,
      excludedHosts: [...(raw.scan?.excludedHosts ?? DEFAULT_SETTINGS.scan.excludedHosts ?? [])],
    },
    ui: {
      ...DEFAULT_SETTINGS.ui,
      ...raw.ui,
      recentSearches: [...(raw.ui?.recentSearches ?? DEFAULT_SETTINGS.ui.recentSearches ?? [])],
      recentRoutes: [...(raw.ui?.recentRoutes ?? DEFAULT_SETTINGS.ui.recentRoutes ?? [])],
      searchEngine: normalizeSearchEngine(raw.ui?.searchEngine),
      customSearchUrl: typeof raw.ui?.customSearchUrl === 'string' ? raw.ui.customSearchUrl : '',
    },
    sync: raw.sync ?? false,
    customTags: [...(raw.customTags ?? [])],
  };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export const useAppStore = create<AppState>((set, get) => ({
  index: EMPTY_INDEX,
  tree: [],
  meta: {},
  settings: mergeSettings(undefined),
  ops: [],
  audit: [],
  rules: [],
  smartFolders: [],
  snapshots: [],
  visits: {},
  lastVisit: {},
  historyLoaded: false,
  loading: true,
  error: null,
  loaded: false,
  syncFailed: false,

  load: async () => {
    set({ loading: true, error: null });
    let tree: TreeNode[];
    try {
      tree = await loadTree();
    } catch (err) {
      // 树读取失败时保持 loaded=false，避免空 meta 被后续操作写回覆盖
      set({ loading: false, loaded: false, error: errorText(err) });
      return;
    }
    try {
      const [settingsRaw, meta, ops, audit, rules, smartFolders, snapshots] = await Promise.all([
        getStored<Settings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS),
        getStored<MetaMap>(STORAGE_KEYS.meta, {}),
        getStored<OpRecord[]>(STORAGE_KEYS.ops, []),
        getStored<AuditEntry[]>(STORAGE_KEYS.audit, []),
        getStored<Rule[]>(STORAGE_KEYS.rules, []),
        getStored<SmartFolder[]>(STORAGE_KEYS.smartFolders, []),
        getStored<Snapshot[]>(STORAGE_KEYS.snapshots, []),
      ]);
      const mergedSettings = mergeSettings(settingsRaw);
      let effectiveSettings = mergedSettings;
      let mergedMeta = meta;
      let mergedRules = rules;
      let mergedSmart = smartFolders;
      let syncFailed = false;
      if (mergedSettings.sync) {
        const syncedSettings = await getSynced<Settings | null>(STORAGE_KEYS.settings, null);
        if (syncedSettings) {
          effectiveSettings = mergeSettings({
            ...syncedSettings,
            ai: { ...DEFAULT_SETTINGS.ai, ...(syncedSettings.ai ?? {}), apiKey: mergedSettings.ai.apiKey },
          });
        }
        mergedMeta = await getSynced(STORAGE_KEYS.meta, meta);
        mergedRules = await getSynced(STORAGE_KEYS.rules, rules);
        mergedSmart = await getSynced(STORAGE_KEYS.smartFolders, smartFolders);
        // 同步结果立即落到本地，关闭同步/重启后不丢远端较新的数据
        const writes = await Promise.all([
          setStored(STORAGE_KEYS.settings, effectiveSettings),
          setStored(STORAGE_KEYS.meta, mergedMeta),
          setStored(STORAGE_KEYS.rules, mergedRules),
          setStored(STORAGE_KEYS.smartFolders, mergedSmart),
        ]);
        syncFailed = writes.some((ok) => !ok);
      }
      const index = flattenTree(tree);
      // 加载树期间弹窗可能新增/导入恢复点；读取最新列表再写回，避免旧快照覆盖
      const latestSnapshots = await getStored<Snapshot[]>(STORAGE_KEYS.snapshots, snapshots);
      set({
        tree,
        index,
        meta: mergedMeta,
        settings: effectiveSettings,
        ops,
        audit,
        rules: mergedRules,
        smartFolders: mergedSmart,
        snapshots: latestSnapshots,
        loading: false,
        loaded: true,
        error: null,
        syncFailed,
      });
      const today = new Date().toDateString();
      const hasToday = latestSnapshots.some((s) => new Date(s.createdAt).toDateString() === today);
      if (index.bookmarks.length > 0 && !hasToday) {
        const next = addSnapshot(latestSnapshots, snapshotFromIndex(index, mergedMeta, tree, '每日自动恢复点'));
        set({ snapshots: next });
        await setStored(STORAGE_KEYS.snapshots, next);
      }
    } catch (err) {
      set({ loading: false, loaded: false, error: errorText(err) });
    }
  },

  reload: async () => {
    if (!get().loaded) {
      await get().load();
      return;
    }
    try {
      const tree = await loadTree();
      set({ tree, index: flattenTree(tree), error: null });
    } catch (err) {
      set({ error: errorText(err) });
    }
  },

  applyBookmarkEvents: async (events) => {
    if (events.length === 0) return;
    const { index, tree } = get();
    if (index.bookmarks.length < INCREMENTAL_INDEX_THRESHOLD) {
      await get().reload();
      return;
    }
    let nextIndex = index;
    let nextTree = tree;
    for (const ev of events) {
      const ni = applyIndexEvent(nextIndex, ev);
      const nt = applyTreeEvent(nextTree, ev);
      if (!ni || !nt) {
        await get().reload();
        return;
      }
      nextIndex = ni;
      nextTree = nt;
    }
    const ordered = reorderIndex(nextIndex, nextTree);
    if (!ordered) {
      await get().reload();
      return;
    }
    set({ index: ordered, tree: nextTree, error: null });
  },

  setMeta: async (meta) => {
    set({ meta });
    const localOk = await setStored(STORAGE_KEYS.meta, meta);
    let syncOk = true;
    if (get().settings.sync) syncOk = await setSynced(STORAGE_KEYS.meta, meta);
    if (!localOk || !syncOk) set({ syncFailed: !syncOk });
  },

  updateMeta: async (updater) => {
    const prev = get().meta;
    const next = updater(prev);
    if (next === prev) return prev;
    await get().setMeta(next);
    return next;
  },

  updateMetaEntry: async (urlKey, patch) => {
    await get().updateMeta((meta) => ({
      ...meta,
      [urlKey]: { ...(meta[urlKey] ?? {}), ...patch },
    }));
  },

  setSettings: async (settings) => {
    if (!get().loaded) return false;
    const wasSync = get().settings.sync;
    set({ settings });
    const localOk = await setStored(STORAGE_KEYS.settings, settings);
    if (!localOk) return false;
    if (settings.sync) {
      const payload = { ...settings, ai: { ...settings.ai, apiKey: '' } };
      let syncOk = await setSynced(STORAGE_KEYS.settings, payload);
      if (!wasSync) {
        const { meta, rules, smartFolders } = get();
        const results = await Promise.all([
          setSynced(STORAGE_KEYS.meta, meta),
          setSynced(STORAGE_KEYS.rules, rules),
          setSynced(STORAGE_KEYS.smartFolders, smartFolders),
        ]);
        syncOk = syncOk && results.every(Boolean);
      }
      set({ syncFailed: !syncOk });
    } else {
      if (wasSync) {
        // 关闭同步时把当前内存数据落本地，避免重启回到更旧的本地快照
        const { meta, rules, smartFolders } = get();
        await Promise.all([
          setStored(STORAGE_KEYS.meta, meta),
          setStored(STORAGE_KEYS.rules, rules),
          setStored(STORAGE_KEYS.smartFolders, smartFolders),
        ]);
      }
      set({ syncFailed: false });
    }
    return true;
  },

  updateSettings: async (updater) => {
    const prev = get().settings;
    const next = updater(prev);
    if (next === prev) return false;
    return get().setSettings(next);
  },

  pushOp: async (rec) => {
    const ops = recordOp(get().ops, rec);
    set({ ops });
    await setStored(STORAGE_KEYS.ops, ops);
  },

  pushAudit: async (entry) => {
    const audit = appendAudit(get().audit, entry);
    set({ audit });
    await setStored(STORAGE_KEYS.audit, audit);
  },

  undo: async (opId) => {
    const op = get().ops.find((o) => o.id === opId);
    if (!op || !canUndo(op)) return;
    const { meta, folderIdMap, bookmarkIdMap } = await undoRecord(op, get().meta);
    const ops = markUndone(remapFolderIds(get().ops, folderIdMap, bookmarkIdMap), opId);
    const nextCustomTags = restoreCustomTags(get().settings.customTags, op);
    const nextSettings =
      nextCustomTags !== undefined ? { ...get().settings, customTags: nextCustomTags } : null;
    set({ ops });
    await Promise.all([
      setStored(STORAGE_KEYS.ops, ops),
      get().setMeta(meta),
      nextSettings ? get().setSettings(nextSettings) : Promise.resolve(true),
    ]);
    await get().reload();
  },

  setRules: async (rules) => {
    set({ rules });
    await setStored(STORAGE_KEYS.rules, rules);
    if (get().settings.sync) {
      const ok = await setSynced(STORAGE_KEYS.rules, rules);
      set({ syncFailed: !ok });
    }
  },

  setSmartFolders: async (smartFolders) => {
    set({ smartFolders });
    await setStored(STORAGE_KEYS.smartFolders, smartFolders);
    if (get().settings.sync) {
      const ok = await setSynced(STORAGE_KEYS.smartFolders, smartFolders);
      set({ syncFailed: !ok });
    }
  },

  setSnapshots: async (snapshots) => {
    set({ snapshots });
    await setStored(STORAGE_KEYS.snapshots, snapshots);
  },

  setVisits: (visits, lastVisit) => set({ visits, lastVisit, historyLoaded: true }),
}));
