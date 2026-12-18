export type CheckStatus = 'ok' | 'redirected' | 'dead' | 'needs-review' | 'pending' | 'skipped';

export interface CheckResult {
  status: CheckStatus;
  code?: number;
  finalUrl?: string;
  checkedAt: number;
  reason?: string;
}

export interface MetaEntry {
  tags?: string[];
  note?: string;
  alias?: string;
  check?: CheckResult;
  lastVisit?: number;
  visits?: number;
}

export type MetaMap = Record<string, MetaEntry>;

export interface Settings {
  ai: { baseUrl: string; apiKey: string; model: string; privacy: boolean };
  scan: { concurrency: number; timeout: number };
  ui: { onboarded: boolean; dark: boolean; theme: 'paper' | 'plain' };
}

export const DEFAULT_SETTINGS: Settings = {
  ai: { baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: '', privacy: true },
  scan: { concurrency: 4, timeout: 10_000 },
  ui: { onboarded: false, dark: false, theme: 'paper' },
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
  match: { domain?: string; keyword?: string };
  action: { tag?: string; folder?: string };
  enabled: boolean;
}

export interface SmartFolder {
  id: string;
  name: string;
  query: string;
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
  tree: TreeNode[];
  meta: MetaMap;
}
