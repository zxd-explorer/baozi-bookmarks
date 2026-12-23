import type { SearchEngine } from './search-engine';
import type { EditedChanges } from './edited';

export type CheckStatus = 'ok' | 'redirected' | 'dead' | 'needs-review' | 'pending' | 'skipped';

export interface CheckResult {
  status: CheckStatus;
  code?: number;
  finalUrl?: string;
  /** 由 optional webRequest 捕获的真实跳转链（含原地址与各跳）；拿不到权限时省略。 */
  redirectChain?: string[];
  checkedAt: number;
  reason?: string;
  reasonCode?: string;
}

export interface MetaEntry {
  tags?: string[];
  note?: string;
  alias?: string;
  check?: CheckResult;
  lastVisit?: number;
  visits?: number;
  ignored?: boolean;
  /** 用户手动编辑过该地址的书签（问题页用于把搜索按钮标为已编辑）。 */
  editedAt?: number;
  editedTitle?: string;
  editedChanges?: EditedChanges;
}

export type MetaMap = Record<string, MetaEntry>;

export interface Settings {
  ai: { baseUrl: string; apiKey: string; model: string; privacy: boolean; reasoningEffort?: 'low' | 'medium' | 'high' };
  scan: { concurrency: number; timeout: number; checkIntranet: boolean; followRedirects: boolean; excludedHosts?: string[] };
  ui: {
    onboarded: boolean;
    theme: 'system' | 'light' | 'dark';
    displayMode: 'title' | 'title_domain' | 'title_url';
    perfect100?: boolean;
    lang?: 'auto' | 'zh' | 'en' | 'es' | 'ja';
    recentSearches?: string[];
    recentRoutes?: string[];
    searchEngine?: SearchEngine;
    customSearchUrl?: string;
  };
  sync: boolean;
  customTags: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  ai: { baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: '', privacy: true, reasoningEffort: 'low' },
  scan: { concurrency: 4, timeout: 10_000, checkIntranet: false, followRedirects: true, excludedHosts: [] },
  ui: { onboarded: false, theme: 'system', displayMode: 'title_domain', perfect100: false, lang: 'auto', recentSearches: [], recentRoutes: [], searchEngine: 'bing', customSearchUrl: '' },
  sync: false,
  customTags: [],
};

export interface TreeNode {
  id: string;
  parentId?: string;
  title: string;
  url?: string;
  dateAdded?: number;
  children?: TreeNode[];
}

export interface FlatBookmark {
  id: string;
  parentId: string;
  title: string;
  url: string;
  urlKey: string;
  folderId: string;
  folderPath: string;
  folderDepth: number;
  dateAdded?: number;
}

export interface FlatFolder {
  id: string;
  parentId: string;
  title: string;
  path: string;
  depth: number;
}

export interface BookmarkIndex {
  bookmarks: FlatBookmark[];
  folders: FlatFolder[];
  foldersById: Map<string, FlatFolder>;
  bookmarksById: Map<string, FlatBookmark>;
}

export interface Rule {
  id: string;
  match: { domain?: string; keyword?: string; urlContains?: string };
  action: { tag?: string; folder?: string };
  enabled: boolean;
}

export interface SmartFolder {
  id: string;
  name: string;
  query: string;
}

export interface Snapshot {
  id: string;
  createdAt: number;
  bookmarkCount: number;
  summary?: string;
  changes?: string[];
  tree: TreeNode[];
  meta: MetaMap;
}
