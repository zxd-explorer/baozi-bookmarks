/**
 * Dev-only mock: runs only when `npm run dev` (import.meta.env.DEV) and there is no real chrome.bookmarks.
 * Never included in the extension build.
 */
import type { MetaMap, Rule, Settings, SmartFolder, Snapshot, TrendPoint, TreeNode } from '../core/types';
import type { OpRecord } from '../core/undo';

interface MockNode {
  id: string;
  parentId?: string;
  title: string;
  url?: string;
  dateAdded?: number;
  children?: MockNode[];
}

function buildTree(): MockNode {
  let seq = 100;
  const day = 24 * 60 * 60 * 1000;
  const base = Date.now() - 400 * day;
  const bm = (title: string, url: string, added = base + seq * day): MockNode => ({
    id: `b${seq++}`,
    title,
    url,
    dateAdded: added,
  });
  const folder = (title: string, children: MockNode[]): MockNode => ({
    id: `f${seq++}`,
    title,
    children,
  });
  return {
    id: '0',
    title: '',
    children: [
      {
        id: '1',
        title: '书签栏',
        parentId: '0',
        children: [
          folder('开发', [
            folder('前端', [
              bm('React 官方文档', 'https://react.dev/learn'),
              bm('Vite 指南', 'https://vite.dev/guide/'),
              bm('TypeScript 手册', 'https://www.typescriptlang.org/docs/'),
              bm('MDN Web 文档', 'https://developer.mozilla.org/zh-CN/'),
              bm('Tailwind CSS', 'https://tailwindcss.com/docs'),
            ]),
            folder('后端', [
              bm('Node.js 文档', 'https://nodejs.org/docs/latest/api/'),
              bm('Rust 程序设计语言', 'https://doc.rust-lang.org/book/'),
              bm('Go by Example', 'https://gobyexample.com/'),
              bm('PostgreSQL 文档', 'https://www.postgresql.org/docs/'),
            ]),
            folder('工程化', [
              bm('Git 手册', 'https://git-scm.com/docs'),
              bm('Docker 入门', 'https://docs.docker.com/get-started/'),
              bm('GitHub', 'https://github.com/'),
            ]),
          ]),
          folder('设计', [
            bm('Figma 社区', 'https://www.figma.com/community'),
            bm('Dribbble', 'https://dribbble.com/'),
            bm('Coolors 配色', 'https://coolors.co/'),
          ]),
          folder('阅读', [
            bm('Hacker News', 'https://news.ycombinator.com/'),
            bm('少数派', 'https://sspai.com/'),
            bm('阮一峰的网络日志', 'https://www.ruanyifeng.com/blog/'),
          ]),
          folder('工具', [
            bm('Excalidraw', 'https://excalidraw.com/'),
            bm('Carbon 代码截图', 'https://carbon.now.sh/'),
            bm('TinyPNG', 'https://tinypng.com/'),
          ]),
          folder('空文件夹', []),
          folder('单条书签文件夹', [bm('只收藏了一个', 'https://example.com/only-one')]),
          folder('深层目录', [
            folder('第二层', [
              folder('第三层', [
                bm('很深的书签', 'https://example.com/deep/one'),
                bm('另一个很深的书签', 'https://example.com/deep/two'),
              ]),
            ]),
          ]),
          bm('GitHub 重复收藏', 'https://www.github.com/'),
          bm('散落在书签栏的书签', 'https://example.org/loose'),
        ],
      },
      {
        id: '2',
        title: '其他书签',
        parentId: '0',
        children: [
          folder('待看', [
            bm('MDN 重复', 'https://developer.mozilla.org/zh-CN/?utm_source=newsletter'),
            bm('一个失效的页面', 'https://example.com/not-found'),
            bm('另一个失效页面', 'https://old-blog.example.com/2015/post'),
            bm('网址已搬家', 'https://example.com/old-address'),
            bm('需要登录的页面', 'https://example.com/private'),
            bm('公司内网工具', 'http://192.168.1.20:8080/dashboard'),
          ]),
        ],
      },
    ],
  };
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function walk(node: MockNode, fn: (n: MockNode, parent?: MockNode) => void, parent?: MockNode): void {
  fn(node, parent);
  for (const child of node.children ?? []) walk(child, fn, node);
}

function findNode(root: MockNode, id: string): MockNode | null {
  let found: MockNode | null = null;
  walk(root, (n) => {
    if (n.id === id) found = n;
  });
  return found;
}

function findParent(root: MockNode, id: string): MockNode | null {
  let found: MockNode | null = null;
  walk(root, (n, p) => {
    if (n.id === id) found = p ?? null;
  });
  return found;
}

function installMock(): void {
  const root = buildTree();
  let seq = 5000;
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const storage: Record<string, unknown> = {};

  const meta: MetaMap = {
    'github.com': { tags: ['开发', '工具'] },
    'vite.dev/guide': { tags: ['开发', '工具'] },
    'developer.mozilla.org/zh-CN': { tags: ['开发', '学习'] },
    'typescriptlang.org/docs': { tags: ['开发'] },
    'tailwindcss.com/docs': { tags: ['开发', '设计'] },
    'nodejs.org/docs/latest/api': { tags: ['开发'] },
    'doc.rust-lang.org/book': { tags: ['开发', '学习'] },
    'gobyexample.com': { tags: ['开发', '学习'] },
    'postgresql.org/docs': { tags: ['开发'] },
    'git-scm.com/docs': { tags: ['开发', '工具'] },
    'docs.docker.com/get-started': { tags: ['开发', '工具'] },
    'figma.com/community': { tags: ['设计'] },
    'dribbble.com': { tags: ['设计'] },
    'coolors.co': { tags: ['设计', '工具'] },
    'sspai.com': { tags: ['阅读'] },
    'ruanyifeng.com/blog': { tags: ['阅读', '开发'] },
    'excalidraw.com': { tags: ['工具'] },
    'carbon.now.sh': { tags: ['工具'] },
    'tinypng.com': { tags: ['工具'] },
    'example.com/only-one': {},
    'example.com/deep/one': {},
    'example.com/deep/two': {},
    'example.org/loose': {},
    'example.com/not-found': { check: { status: 'dead', code: 404, checkedAt: now - 2 * day, reasonCode: 'not_found' } },
    'old-blog.example.com/2015/post': { check: { status: 'dead', checkedAt: now - 2 * day, reasonCode: 'timeout' } },
    'example.com/old-address': { check: { status: 'redirected', code: 200, finalUrl: 'https://example.com/new-address', checkedAt: now - 2 * day, reasonCode: 'unknown' } },
    'example.com/private': { check: { status: 'needs-review', code: 401, checkedAt: now - 2 * day, reasonCode: 'login' } },
    '192.168.1.20:8080/dashboard': { check: { status: 'skipped', checkedAt: now - 2 * day, reasonCode: 'intranet' } },
    'example.com/new-address': { tags: ['阅读'] },
    'news.ycombinator.com': { tags: ['阅读'], check: { status: 'ok', code: 200, checkedAt: now - 2 * day, reasonCode: 'unknown' } },
    'react.dev/learn': { tags: ['开发', '学习'], check: { status: 'ok', code: 200, checkedAt: now - 2 * day, reasonCode: 'unknown' } },
  } as MetaMap;

  const settings: Settings = {
    ai: { baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: '', privacy: true, categories: ['开发', '设计', '阅读', '工具', '学习', '待看'] },
    scan: { concurrency: 4, timeout: 10_000, checkIntranet: false, followRedirects: true },
    ui: { onboarded: true, theme: 'system', displayMode: 'title_domain' },
    sync: false,
  };

  const ops: OpRecord[] = [
    {
      id: 'op-demo-2',
      at: now - 3 * day,
      action: 'move',
      summary: '移动 3 个书签到其他目录',
      affected: [
        { bookmarkId: 'b103', before: { parentId: '1' }, after: { parentId: 'f107' } },
        { bookmarkId: 'b104', before: { parentId: '1' }, after: { parentId: 'f107' } },
        { bookmarkId: 'b105', before: { parentId: '1' }, after: { parentId: 'f107' } },
      ],
    },
    {
      id: 'op-demo-1',
      at: now - 5 * day,
      action: 'delete',
      summary: '删除 2 个书签',
      affected: [
        { bookmarkId: 'b999', before: { parentId: '2', title: '已删除的旧页面', url: 'https://example.com/removed' }, after: null },
        { bookmarkId: 'b998', before: { parentId: '2', title: '重复的收藏', url: 'https://dribbble.com/' }, after: null },
      ],
    },
  ];

  const trend: TrendPoint[] = [
    { at: now - 6 * day, score: 62, bookmarkCount: 36 },
    { at: now - 4 * day, score: 71, bookmarkCount: 36 },
    { at: now - 2 * day, score: 78, bookmarkCount: 36 },
  ];

  const rules: Rule[] = [
    { id: 'rule-demo-1', match: { domain: 'github.com' }, action: { tag: '开发' }, enabled: true },
    { id: 'rule-demo-2', match: { keyword: '教程' }, action: { tag: '学习' }, enabled: true },
  ];

  const smartFolders: SmartFolder[] = [
    { id: 'sf-demo-1', name: 'GitHub 收藏', query: 'site:github.com' },
    { id: 'sf-demo-2', name: '没贴标签', query: 'is:untagged' },
  ];

  const snapshots: Snapshot[] = [
    { id: 'snap-demo-1', createdAt: now - 5 * day, bookmarkCount: 36, summary: '手动创建', tree: [clone(root)], meta: clone(meta) },
  ];

  storage['baozi.settings'] = settings;
  storage['baozi.meta'] = meta;
  storage['baozi.ops'] = ops;
  storage['baozi.audit'] = [
    { at: now - 5 * day, action: 'delete', count: 2, summary: '删除 2 个书签' },
    { at: now - 3 * day, action: 'move', count: 3, summary: '移动 3 个书签到其他目录' },
  ];
  storage['baozi.trend'] = trend;
  storage['baozi.rules'] = rules;
  storage['baozi.smartFolders'] = smartFolders;
  storage['baozi.snapshots'] = snapshots;

  const bookmarkEvents = {
    created: new Set<() => void>(),
    removed: new Set<() => void>(),
    changed: new Set<() => void>(),
    moved: new Set<() => void>(),
  };
  const emitBookmark = (name: keyof typeof bookmarkEvents) => {
    for (const listener of bookmarkEvents[name]) listener();
  };

  const mockChrome = {
    storage: {
      sync: {
        get: async (key: string | string[]) => {
          const keys = Array.isArray(key) ? key : [key];
          const out: Record<string, unknown> = {};
          for (const k of keys) if (k in storage) out[k] = clone(storage[k]);
          return out;
        },
        set: async (obj: Record<string, unknown>) => {
          Object.assign(storage, clone(obj));
        },
      },
      local: {
        get: async (key: string | string[]) => {
          const keys = Array.isArray(key) ? key : [key];
          const out: Record<string, unknown> = {};
          for (const k of keys) if (k in storage) out[k] = clone(storage[k]);
          return out;
        },
        set: async (obj: Record<string, unknown>) => {
          Object.assign(storage, clone(obj));
        },
      },
    },
    bookmarks: {
      onCreated: {
        addListener: (fn: () => void) => bookmarkEvents.created.add(fn),
        removeListener: (fn: () => void) => bookmarkEvents.created.delete(fn),
      },
      onRemoved: {
        addListener: (fn: () => void) => bookmarkEvents.removed.add(fn),
        removeListener: (fn: () => void) => bookmarkEvents.removed.delete(fn),
      },
      onChanged: {
        addListener: (fn: () => void) => bookmarkEvents.changed.add(fn),
        removeListener: (fn: () => void) => bookmarkEvents.changed.delete(fn),
      },
      onMoved: {
        addListener: (fn: () => void) => bookmarkEvents.moved.add(fn),
        removeListener: (fn: () => void) => bookmarkEvents.moved.delete(fn),
      },
      getTree: async () => [clone(root)],
      get: async (id: string) => {
        const n = findNode(root, id);
        if (!n) throw new Error('not found');
        return [clone(n)];
      },
      getChildren: async (id: string) => {
        const n = findNode(root, id);
        return clone(n?.children ?? []);
      },
      create: async (obj: { parentId: string; title?: string; url?: string; index?: number }) => {
        const parent = findNode(root, obj.parentId);
        if (!parent) throw new Error('parent not found');
        parent.children = parent.children ?? [];
        const node: MockNode = {
          id: `m${seq++}`,
          parentId: obj.parentId,
          title: obj.title ?? '',
          url: obj.url,
          dateAdded: Date.now(),
          ...(obj.url ? {} : { children: [] }),
        };
        const idx = obj.index ?? parent.children.length;
        parent.children.splice(Math.max(0, Math.min(idx, parent.children.length)), 0, node);
        emitBookmark('created');
        return clone(node);
      },
      update: async (id: string, changes: { title?: string; url?: string }) => {
        const n = findNode(root, id);
        if (!n) throw new Error('not found');
        if (changes.title !== undefined) n.title = changes.title;
        if (changes.url !== undefined) n.url = changes.url;
        emitBookmark('changed');
        return clone(n);
      },
      move: async (id: string, dest: { parentId: string; index?: number }) => {
        const node = findNode(root, id);
        if (!node) throw new Error('cannot move');
        if (id === dest.parentId || findNode(node, dest.parentId)) throw new Error('cannot move into own subtree');
        const oldParent = findParent(root, id);
        const newParent = findNode(root, dest.parentId);
        if (!oldParent || !newParent || !oldParent.children) throw new Error('cannot move');
        const i = oldParent.children.indexOf(node);
        if (i >= 0) oldParent.children.splice(i, 1);
        newParent.children = newParent.children ?? [];
        const idx = dest.index ?? newParent.children.length;
        node.parentId = dest.parentId;
        newParent.children.splice(Math.max(0, Math.min(idx, newParent.children.length)), 0, node);
        emitBookmark('moved');
        return clone(node);
      },
      remove: async (id: string) => {
        const parent = findParent(root, id);
        const node = findNode(root, id);
        if (!parent?.children || !node) throw new Error('not found');
        parent.children = parent.children.filter((c) => c.id !== id);
        emitBookmark('removed');
      },
      removeTree: async (id: string) => {
        const parent = findParent(root, id);
        if (!parent?.children) throw new Error('not found');
        parent.children = parent.children.filter((c) => c.id !== id);
        emitBookmark('removed');
      },
      search: async (query: string | Record<string, never>) => {
        const all: MockNode[] = [];
        walk(root, (n) => {
          if (typeof query === 'string' && query && !n.title.includes(query) && !(n.url ?? '').includes(query)) return;
          all.push(n);
        });
        return clone(all);
      },
    },
    tabs: {
      create: async (opts: { url: string }) => {
        window.open(opts.url, '_blank', 'noopener');
        return { id: 1 };
      },
    },
    runtime: {
      getURL: (path: string) => path,
      getManifest: () => ({ version: '0.3.0' }),
    },
    permissions: {
      contains: async () => true,
      request: async () => true,
    },
    history: {
      getVisits: async ({ url }: { url: string }) => {
        const hash = [...url].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
        const count = hash % 7;
        return Array.from({ length: count }, (_, i) => ({ visitTime: now - i * day * 7 }));
      },
    },
    search: {
      query: async ({ text }: { text: string }) => {
        console.log('[mock] web search', text);
      },
    },
  };

  (globalThis as unknown as { chrome: unknown }).chrome = mockChrome;
}

if (import.meta.env.DEV && (typeof (globalThis as unknown as { chrome?: { bookmarks?: unknown } }).chrome === 'undefined' || !(globalThis as unknown as { chrome?: { bookmarks?: unknown } }).chrome?.bookmarks)) {
  installMock();
}

export type { TreeNode };
