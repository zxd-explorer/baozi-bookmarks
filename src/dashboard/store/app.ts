import { create } from 'zustand';
import type {
  BookmarkIndex,
  MetaMap,
  Rule,
  Settings,
  SmartFolder,
  Snapshot,
  TrendPoint,
  TreeNode,
} from '../../core/types';
import { DEFAULT_SETTINGS } from '../../core/types';
import type { OpRecord } from '../../core/undo';
import { recordOp, markUndone, canUndo } from '../../core/undo';
import type { AuditEntry } from '../../core/audit';
import { appendAudit } from '../../core/audit';
import { STORAGE_KEYS, getStored, setStored } from '../../core/storage';
import { flattenTree } from '../../core/tree';
import { loadTree } from '../lib/chrome-bookmarks';
import { undoRecord } from '../lib/ops';
import { addTrendPoint } from '../../core/trend';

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
  trend: TrendPoint[];
  snapshots: Snapshot[];
  visits: Record<string, number>;
  lastVisit: Record<string, number>;
  loading: boolean;
  error: string | null;
  loaded: boolean;

  load: () => Promise<void>;
  reload: () => Promise<void>;
  setMeta: (meta: MetaMap) => Promise<void>;
  updateMetaEntry: (urlKey: string, patch: Partial<MetaMap[string]>) => Promise<void>;
  setSettings: (settings: Settings) => Promise<void>;
  pushOp: (rec: OpRecord) => Promise<void>;
  pushAudit: (entry: AuditEntry) => Promise<void>;
  undo: (opId: string) => Promise<void>;
  setRules: (rules: Rule[]) => Promise<void>;
  setSmartFolders: (folders: SmartFolder[]) => Promise<void>;
  addTrend: (score: number, bookmarkCount: number) => Promise<void>;
  setSnapshots: (snapshots: Snapshot[]) => Promise<void>;
  setVisits: (visits: Record<string, number>, lastVisit: Record<string, number>) => void;
}

function mergeSettings(raw: Partial<Settings> | undefined): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  return {
    ai: { ...DEFAULT_SETTINGS.ai, ...raw.ai },
    scan: { ...DEFAULT_SETTINGS.scan, ...raw.scan },
    ui: { ...DEFAULT_SETTINGS.ui, ...raw.ui },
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
  trend: [],
  snapshots: [],
  visits: {},
  lastVisit: {},
  loading: false,
  error: null,
  loaded: false,

  load: async () => {
    set({ loading: true, error: null });
    try {
      const [settingsRaw, meta, ops, audit, rules, smartFolders, trend, snapshots] = await Promise.all([
        getStored<Settings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS),
        getStored<MetaMap>(STORAGE_KEYS.meta, {}),
        getStored<OpRecord[]>(STORAGE_KEYS.ops, []),
        getStored<AuditEntry[]>(STORAGE_KEYS.audit, []),
        getStored<Rule[]>(STORAGE_KEYS.rules, []),
        getStored<SmartFolder[]>(STORAGE_KEYS.smartFolders, []),
        getStored<TrendPoint[]>(STORAGE_KEYS.trend, []),
        getStored<Snapshot[]>(STORAGE_KEYS.snapshots, []),
      ]);
      const tree = await loadTree();
      const index = flattenTree(tree);
      set({
        tree,
        index,
        meta,
        settings: mergeSettings(settingsRaw),
        ops,
        audit,
        rules,
        smartFolders,
        trend,
        snapshots,
        loading: false,
        loaded: true,
      });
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

  setMeta: async (meta) => {
    set({ meta });
    await setStored(STORAGE_KEYS.meta, meta);
  },

  updateMetaEntry: async (urlKey, patch) => {
    const meta = get().meta;
    const next = { ...meta, [urlKey]: { ...(meta[urlKey] ?? {}), ...patch } };
    set({ meta: next });
    await setStored(STORAGE_KEYS.meta, next);
  },

  setSettings: async (settings) => {
    set({ settings });
    await setStored(STORAGE_KEYS.settings, settings);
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
    const meta = await undoRecord(op, get().meta);
    const ops = markUndone(get().ops, opId);
    set({ ops, meta });
    await Promise.all([setStored(STORAGE_KEYS.ops, ops), setStored(STORAGE_KEYS.meta, meta)]);
    await get().reload();
  },

  setRules: async (rules) => {
    set({ rules });
    await setStored(STORAGE_KEYS.rules, rules);
  },

  setSmartFolders: async (smartFolders) => {
    set({ smartFolders });
    await setStored(STORAGE_KEYS.smartFolders, smartFolders);
  },

  addTrend: async (score, bookmarkCount) => {
    const trend = addTrendPoint(get().trend, { at: Date.now(), score, bookmarkCount });
    set({ trend });
    await setStored(STORAGE_KEYS.trend, trend);
  },

  setSnapshots: async (snapshots) => {
    set({ snapshots });
    await setStored(STORAGE_KEYS.snapshots, snapshots);
  },

  setVisits: (visits, lastVisit) => set({ visits, lastVisit }),
}));
