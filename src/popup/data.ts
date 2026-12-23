import { STORAGE_KEYS, getStored, getSynced } from '../core/storage';
import { DEFAULT_SETTINGS, type BookmarkIndex, type MetaMap, type Settings, type TreeNode } from '../core/types';
import { flattenTree } from '../core/tree';
import { computeTaskCounts } from '../core/tasks';
import { barTopLevelCount, BAR_LIMIT } from '../core/pollute';
import { loadTree } from '../dashboard/lib/chrome-bookmarks';

export interface PopupStats {
  dead: number;
  dup: number;
  empty: number;
  over: number;
  bookmarks: number;
}

export interface PopupData {
  settings: Settings;
  meta: MetaMap;
  tree: TreeNode[];
  index: BookmarkIndex;
  stats: PopupStats;
}

export function popupStatsFrom(index: BookmarkIndex, meta: MetaMap): PopupStats {
  const counts = computeTaskCounts(index, meta);
  const bar = barTopLevelCount(index);
  return {
    dead: counts.broken,
    dup: counts.duplicates,
    empty: counts.emptyFolders,
    over: Math.max(0, bar - BAR_LIMIT),
    bookmarks: index.bookmarks.length,
  };
}

/** 弹窗轻量读取：不加载整个 app store；同步开启时遵守 sync 优先分支（含分片值还原）。 */
export async function loadPopupData(): Promise<PopupData> {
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
  const index = flattenTree(tree);
  return { settings, meta, tree, index, stats: popupStatsFrom(index, meta) };
}
