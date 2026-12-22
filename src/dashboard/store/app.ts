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
  type BookmarkChangeEvent,
} from '../../core/incremental';
import { loadTree } from '../lib/chrome-bookmarks';
import { undoRecord } from '../lib/ops';
import { addSnapshot, snapshotFromIndex } from '../../core/snapshots';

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

  load: () => Promise<void>;
  reload: () => Promise<void>;
  applyBookmarkEvents: (events: BookmarkChangeEvent[]) => Promise<void>;
  setMeta: (meta: MetaMap) => Promise<void>;
  updateMetaEntry: (urlKey: string, patch: Partial<MetaMap[string]>) => Promise<void>;
  setSettings: (settings: Settings) => Promise<void>;
  pushOp: (rec: OpRecord) => Promise<void>;
  pushAudit: (entry: AuditEntry) => Promise<void>;
  undo: (opId: string) => Promise<void>;
  setRules: (rules: Rule[]) => Promise<void>;
  setSmartFolders: (folders: SmartFolder[]) => Promise<void>;
  setSnapshots: (snapshots: Snapshot[]) => Promise<void>;
  setVisits: (visits: Record<string, number>, lastVisit: Record<string, number>) => void;
}

function mergeSettings(raw: Partial<Settings> | undefined): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  return {
    ai: { ...DEFAULT_SETTINGS.ai, ...raw.ai },
    scan: { ...DEFAULT_SETTINGS.scan, ...raw.scan },
    ui: { ...DEFAULT_SETTINGS.ui, ...raw.ui },
    sync: raw.sync ?? false,
    customTags: raw.customTags ?? [],
  };
}

export const useAppStore = create<AppState>((set, get) => ({
  index: EMPTY_INDEX,
  tree: [],
  meta: {},
  settings: DEFAULT_SETTINGS,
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

  load: async () => {
    set({ loading: true, error: null });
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
      }
      const tree = await loadTree();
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
      });
      const today = new Date().toDateString();
      const hasToday = latestSnapshots.some((s) => new Date(s.createdAt).toDateString() === today);
      if (index.bookmarks.length > 0 && !hasToday) {
        const next = addSnapshot(latestSnapshots, snapshotFromIndex(index, mergedMeta, tree, '每日自动恢复点'));
        set({ snapshots: next });
        await setStored(STORAGE_KEYS.snapshots, next);
      }
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : String(err) });
    }
  },

  reload: async () => {
    try {
      const tree = await loadTree();
      set({ tree, index: flattenTree(tree), error: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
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
    set({ index: nextIndex, tree: nextTree, error: null });
  },

  setMeta: async (meta) => {
    set({ meta });
    await setStored(STORAGE_KEYS.meta, meta);
    if (get().settings.sync) await setSynced(STORAGE_KEYS.meta, meta);
  },

  updateMetaEntry: async (urlKey, patch) => {
    const meta = get().meta;
    await get().setMeta({ ...meta, [urlKey]: { ...(meta[urlKey] ?? {}), ...patch } });
  },

  setSettings: async (settings) => {
    if (!get().loaded) return;
    const wasSync = get().settings.sync;
    set({ settings });
    await setStored(STORAGE_KEYS.settings, settings);
    if (settings.sync) {
      await setSynced(STORAGE_KEYS.settings, { ...settings, ai: { ...settings.ai, apiKey: '' } });
      if (!wasSync) {
        const { meta, rules, smartFolders } = get();
        await Promise.all([
          setSynced(STORAGE_KEYS.meta, meta),
          setSynced(STORAGE_KEYS.rules, rules),
          setSynced(STORAGE_KEYS.smartFolders, smartFolders),
        ]);
      }
    }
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
    const { meta, folderIdMap } = await undoRecord(op, get().meta);
    const ops = markUndone(remapFolderIds(get().ops, folderIdMap), opId);
    const nextCustomTags = restoreCustomTags(get().settings.customTags, op);
    const nextSettings =
      nextCustomTags !== undefined ? { ...get().settings, customTags: nextCustomTags } : null;
    set({ ops });
    await Promise.all([
      setStored(STORAGE_KEYS.ops, ops),
      get().setMeta(meta),
      nextSettings ? get().setSettings(nextSettings) : Promise.resolve(),
    ]);
    await get().reload();
  },

  setRules: async (rules) => {
    set({ rules });
    await setStored(STORAGE_KEYS.rules, rules);
    if (get().settings.sync) await setSynced(STORAGE_KEYS.rules, rules);
  },

  setSmartFolders: async (smartFolders) => {
    set({ smartFolders });
    await setStored(STORAGE_KEYS.smartFolders, smartFolders);
    if (get().settings.sync) await setSynced(STORAGE_KEYS.smartFolders, smartFolders);
  },

  setSnapshots: async (snapshots) => {
    set({ snapshots });
    await setStored(STORAGE_KEYS.snapshots, snapshots);
  },

  setVisits: (visits, lastVisit) => set({ visits, lastVisit, historyLoaded: true }),
}));
