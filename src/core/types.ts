export type CheckStatus = 'ok' | 'redirected' | 'dead' | 'needs-review' | 'pending' | 'skipped';

export interface CheckResult {
  status: CheckStatus;
  code?: number;
  finalUrl?: string;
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
}

export type MetaMap = Record<string, MetaEntry>;

export interface Settings {
  ai: { baseUrl: string; apiKey: string; model: string; privacy: boolean; categories: string[] };
  scan: { concurrency: number; timeout: number; checkIntranet: boolean; followRedirects: boolean };
  ui: { onboarded: boolean; theme: 'system' | 'light' | 'dark'; displayMode: 'title' | 'title_domain' | 'title_url' };
  sync: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  ai: { baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: '', privacy: true, categories: ['开发', '设计', '阅读', '工具', '学习', '待看'] },
  scan: { concurrency: 4, timeout: 10_000, checkIntranet: false, followRedirects: true },
  ui: { onboarded: false, theme: 'system', displayMode: 'title_domain' },
  sync: false,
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
  pinned?: boolean;
}

export interface TrendPoint {
  at: number;
  score: number;
  bookmarkCount: number;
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
