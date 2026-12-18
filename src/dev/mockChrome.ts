/**
 * Dev-only mock: runs only when `npm run dev` (import.meta.env.DEV) and there is no real chrome.bookmarks.
 * Never included in the extension build.
 */
import type { MetaMap, Rule, Settings, SmartFolder, Snapshot, TrendPoint, TreeNode } from '../core/types';
import type { OpRecord } from '../core/undo';

import { urlKey } from '../core/url';

interface MockNode {
  id: string;
  parentId?: string;
  title: string;
  url?: string;
  dateAdded?: number;
  children?: MockNode[];
}

const day = 24 * 60 * 60 * 1000;
const now = Date.now();

function d(y: number, m: number, dd: number): number {
  return Date.UTC(y, m - 1, dd);
}

function buildTree(): MockNode {
  const bm = (id: string, title: string, url: string, added: number): MockNode => ({ id, title, url, dateAdded: added });
  const folder = (id: string, title: string, children: MockNode[]): MockNode => ({ id, title, children });
  return {
    id: '0',
    title: '',
    children: [
      {
        id: '1',
        title: '书签栏',
        parentId: '0',
        children: [
          folder('f101', '开发', [
            folder('f102', '前端', [
              bm('b1', 'React 官方文档', 'https://react.dev/learn', d(2025, 3, 12)),
              bm('b2', 'Vite 指南', 'https://vite.dev/guide/', d(2025, 4, 2)),
              bm('b3', 'TypeScript 手册', 'https://www.typescriptlang.org/docs/', d(2025, 2, 18)),
              bm('b4', 'MDN Web 文档', 'https://developer.mozilla.org/zh-CN/', d(2024, 11, 6)),
              bm('b5', 'Tailwind CSS', 'https://tailwindcss.com/docs', d(2024, 8, 21)),
            ]),
            folder('f103', '后端', [
              bm('b6', 'Node.js 文档', 'https://nodejs.org/docs/latest/api/', d(2025, 1, 9)),
              bm('b7', 'Rust 程序设计语言', 'https://doc.rust-lang.org/book/', d(2024, 5, 14)),
              bm('b8', 'Go by Example', 'https://gobyexample.com/', d(2023, 12, 1)),
              bm('b9', 'PostgreSQL 文档', 'https://www.postgresql.org/docs/', d(2023, 6, 17)),
            ]),
            folder('f104', '工程化', [
              bm('b10', 'Git 手册', 'https://git-scm.com/docs', d(2024, 2, 3)),
              bm('b11', 'Docker 入门', 'https://docs.docker.com/get-started/', d(2024, 6, 22)),
              bm('b12', 'GitHub', 'https://github.com/', d(2022, 9, 5)),
            ]),
          ]),
          folder('f105', 'Dev', [
            bm('b13', 'GitHub（旧）', 'https://www.github.com/', d(2022, 10, 5)),
            bm('b14', 'Vite 旧版指南', 'https://vite.dev/guide/', d(2024, 3, 2)),
          ]),
          folder('f106', '设计', [
            bm('b15', 'Figma 社区', 'https://www.figma.com/community', d(2023, 3, 8)),
            bm('b16', 'Dribbble', 'https://dribbble.com/', d(2023, 4, 19)),
            bm('b17', 'Coolors 配色', 'https://coolors.co/', d(2023, 5, 27)),
            bm('b18', '设计灵感图库', 'https://example.com/design-inspiration?utm_source=pinterest&utm_medium=social', d(2025, 5, 11)),
          ]),
          folder('f107', '阅读', [
            bm('b19', 'Hacker News', 'https://news.ycombinator.com/', d(2022, 5, 2)),
            bm('b20', '少数派', 'https://sspai.com/', d(2022, 8, 15)),
            bm('b21', '阮一峰的网络日志', 'https://www.ruanyifeng.com/blog/', d(2021, 11, 20)),
            bm('b22', '一篇好文章', 'https://example.com/article?utm_campaign=spring&id=42', d(2025, 6, 3)),
          ]),
          folder('f108', '工具', [
            bm('b23', 'Excalidraw', 'https://excalidraw.com/', d(2024, 1, 12)),
            bm('b24', 'Carbon 代码截图', 'https://carbon.now.sh/', d(2024, 2, 8)),
            bm('b25', 'TinyPNG', 'https://tinypng.com/', d(2024, 3, 30)),
            bm('b26', '在线工具集', 'https://example.com/tools?gclid=xyz123', d(2025, 4, 21)),
          ]),
          folder('f109', '空文件夹', []),
          folder('f110', '空文件夹2', [folder('f111', '空子目录', [])]),
          folder('f112', '单条书签文件夹', [
            bm('b27', '只收藏了一个', 'https://example.com/only-one', d(2025, 5, 20)),
          ]),
          folder('f113', '深层目录', [
            folder('f114', '第二层', [
              folder('f115', '第三层', [
                bm('b28', '很深的书签', 'https://example.com/deep/one', d(2025, 5, 25)),
                bm('b29', '另一个很深的书签', 'https://example.com/deep/two', d(2025, 5, 26)),
              ]),
            ]),
          ]),
          bm('b30', '散落在书签栏的书签', 'https://example.org/loose', d(2025, 6, 10)),
          bm('b31', '带参数的散落书签', 'https://example.org/page?utm_source=bookmark&utm_content=bar', d(2025, 6, 12)),
        ],
      },
      {
        id: '2',
        title: '其他书签',
        parentId: '0',
        children: [
          folder('f120', '待看', [
            bm('b40', 'GitHub 重复收藏', 'https://github.com/?utm_source=newsletter', d(2025, 1, 15)),
            bm('b41', 'MDN 重复', 'https://developer.mozilla.org/zh-CN/?utm_source=newsletter', d(2025, 2, 6)),
            bm('b42', 'Dribbble 重复', 'http://dribbble.com/', d(2025, 3, 9)),
            bm('b43', '一个失效的页面', 'https://example.com/not-found', d(2024, 4, 4)),
            bm('b44', '已删除的页面', 'https://example.com/removed-page', d(2024, 4, 5)),
            bm('b45', '旧博客', 'https://old-blog.example.com/2015/post', d(2021, 7, 7)),
            bm('b46', '很慢的页面', 'https://slow.example.com/very-slow', d(2023, 8, 8)),
            bm('b47', '连不上的网站', 'https://down.example.com/', d(2023, 9, 9)),
            bm('b48', '证书过期的站点', 'https://expired-cert.example.com/', d(2023, 10, 10)),
            bm('b49', '无限跳转的网址', 'https://loop.example.com/', d(2023, 11, 11)),
            bm('b50', '死站点 A', 'https://dead-site.example.com/a', d(2022, 1, 1)),
            bm('b51', '死站点 B', 'https://dead-site.example.com/b', d(2022, 1, 2)),
            bm('b52', '死站点 C', 'https://dead-site.example.com/c', d(2022, 1, 3)),
            bm('b53', '网址已搬家', 'https://example.com/old-address', d(2024, 7, 7)),
            bm('b54', 'GitHub 仓库旧地址', 'https://github.com/old-repo', d(2024, 8, 8)),
            bm('b55', '需要登录的页面', 'https://example.com/private', d(2024, 9, 9)),
            bm('b56', '被限流的接口', 'https://example.com/rate-limited', d(2024, 10, 10)),
            bm('b57', '网站暂时故障', 'https://example.com/down-503', d(2024, 11, 11)),
            bm('b58', '跳回首页的链接', 'https://example.com/article-gone', d(2024, 12, 1)),
            bm('b59', '不安全的跳转', 'https://example.com/secure-page', d(2025, 1, 2)),
            bm('b60', '被拒绝访问', 'https://example.com/forbidden', d(2025, 2, 3)),
            bm('b61', '公司内网工具', 'http://192.168.1.20:8080/dashboard', d(2024, 3, 3)),
            bm('b62', '带登录凭据的链接', 'https://user:pass@example.com/private-doc', d(2024, 5, 5)),
            bm('b63', '已忽略的失效链接', 'https://example.com/ignored-dead', d(2024, 6, 6)),
            bm('b64', '一个正常页面', 'https://example.com/normal', d(2025, 4, 4)),
            bm('b65', '带跟踪参数的文章', 'https://example.com/docs?utm_source=twitter&utm_medium=social&gclid=abc', d(2025, 6, 15)),
            bm('b66', '还有一条待看', 'https://sspai.com/post/123?utm_source=wechat', d(2025, 6, 18)),
            bm('b67', '浏览器扩展开发文档', 'https://developer.chrome.com/docs/extensions/', d(2025, 5, 30)),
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
  const storage: Record<string, unknown> = {};
  const k = (url: string) => urlKey(url) ?? url;

  const ok = (daysAgo = 2) => ({ status: 'ok' as const, code: 200, checkedAt: now - daysAgo * day, reasonCode: 'unknown' });
  const dead = (reasonCode: string, code?: number) => ({ status: 'dead' as const, code, checkedAt: now - 2 * day, reasonCode });
  const review = (reasonCode: string, code?: number, finalUrl?: string) => ({
    status: 'needs-review' as const,
    code,
    finalUrl,
    checkedAt: now - 2 * day,
    reasonCode,
  });

  const meta: MetaMap = {
    [k('https://react.dev/learn')]: { tags: ['开发', '前端'], check: ok(), visits: 9 },
    [k('https://vite.dev/guide/')]: { tags: ['开发', '工具'], check: ok(), visits: 4 },
    [k('https://www.typescriptlang.org/docs/')]: { tags: ['开发'], visits: 1 },
    [k('https://developer.mozilla.org/zh-CN/')]: { tags: ['开发', '学习'], check: ok(), visits: 12 },
    [k('https://tailwindcss.com/docs')]: { tags: ['开发', '设计'] },
    [k('https://nodejs.org/docs/latest/api/')]: { tags: ['开发'], visits: 3 },
    [k('https://doc.rust-lang.org/book/')]: { tags: ['开发', '学习'] },
    [k('https://gobyexample.com/')]: { tags: ['开发', '学习'] },
    [k('https://www.postgresql.org/docs/')]: { tags: ['开发'] },
    [k('https://git-scm.com/docs')]: { tags: ['开发', '工具'], visits: 6 },
    [k('https://docs.docker.com/get-started/')]: { tags: ['开发', '工具'] },
    [k('https://github.com/')]: { tags: ['开发', '工具'], check: ok(), visits: 30 },
    [k('https://www.figma.com/community')]: { tags: ['设计'] },
    [k('https://dribbble.com/')]: { tags: ['设计'] },
    [k('https://coolors.co/')]: { tags: ['设计', '工具'] },
    [k('https://example.com/design-inspiration?utm_source=pinterest&utm_medium=social')]: { tags: ['设计'] },
    [k('https://news.ycombinator.com/')]: { tags: ['阅读'], check: ok(), visits: 20 },
    [k('https://sspai.com/')]: { tags: ['阅读'], visits: 2 },
    [k('https://www.ruanyifeng.com/blog/')]: { tags: ['阅读', '开发'], visits: 8, note: '每周五更新，常看', alias: '阮一峰博客' },
    [k('https://example.com/article?utm_campaign=spring&id=42')]: {},
    [k('https://excalidraw.com/')]: { tags: ['工具'] },
    [k('https://carbon.now.sh/')]: { tags: ['工具'] },
    [k('https://tinypng.com/')]: { tags: ['工具'] },
    [k('https://example.com/tools?gclid=xyz123')]: { tags: ['工具'] },
    [k('https://example.com/only-one')]: {},
    [k('https://example.com/deep/one')]: {},
    [k('https://example.com/deep/two')]: {},
    [k('https://example.org/loose')]: {},
    [k('https://example.org/page?utm_source=bookmark&utm_content=bar')]: {},
    [k('https://example.com/not-found')]: { check: dead('not_found', 404) },
    [k('https://example.com/removed-page')]: { check: dead('gone', 410) },
    [k('https://old-blog.example.com/2015/post')]: { check: dead('dns') },
    [k('https://slow.example.com/very-slow')]: { check: dead('timeout') },
    [k('https://down.example.com/')]: { check: dead('refused') },
    [k('https://expired-cert.example.com/')]: { check: dead('cert') },
    [k('https://loop.example.com/')]: { check: dead('loop') },
    [k('https://dead-site.example.com/a')]: { check: dead('refused') },
    [k('https://dead-site.example.com/b')]: { check: dead('not_found', 404) },
    [k('https://dead-site.example.com/c')]: { check: dead('not_found', 404) },
    [k('https://example.com/old-address')]: { check: { status: 'redirected', code: 200, finalUrl: 'https://example.com/new-address', checkedAt: now - 2 * day, reasonCode: 'unknown' } },
    [k('https://github.com/old-repo')]: { check: { status: 'redirected', code: 200, finalUrl: 'https://github.com/new-repo', checkedAt: now - 2 * day, reasonCode: 'unknown' } },
    [k('https://example.com/private')]: { check: review('login', 401) },
    [k('https://example.com/rate-limited')]: { check: review('rate_limit', 429) },
    [k('https://example.com/down-503')]: { check: review('server_error', 503) },
    [k('https://example.com/article-gone')]: { check: review('homepage', 200, 'https://example.com/') },
    [k('https://example.com/secure-page')]: { check: review('insecure', 200, 'http://example.com/secure-page') },
    [k('https://example.com/forbidden')]: { check: review('forbidden', 403) },
    [k('http://192.168.1.20:8080/dashboard')]: { check: { status: 'skipped', checkedAt: now - 2 * day, reasonCode: 'intranet' } },
    [k('https://user:pass@example.com/private-doc')]: { check: { status: 'skipped', checkedAt: now - 2 * day, reasonCode: 'credentials' } },
    [k('https://example.com/ignored-dead')]: { check: dead('not_found', 404), ignored: true },
    [k('https://example.com/normal')]: { check: ok() },
    [k('https://example.com/docs?utm_source=twitter&utm_medium=social&gclid=abc')]: {},
    [k('https://sspai.com/post/123?utm_source=wechat')]: {},
    [k('https://developer.chrome.com/docs/extensions/')]: { tags: ['开发', '学习'], visits: 5 },
  } as MetaMap;

  const settings: Settings = {
    ai: { baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: '', privacy: true, categories: ['开发', '设计', '阅读', '工具', '学习', '待看'] },
    scan: { concurrency: 4, timeout: 10_000, checkIntranet: false, followRedirects: true },
    ui: { onboarded: true, theme: 'system', displayMode: 'title_domain' },
    sync: false,
  };

  const ops: OpRecord[] = [
    {
      id: 'op-demo-3',
      at: now - 1 * day,
      action: 'update',
      summary: '修改「GitHub」',
      affected: [{ bookmarkId: 'b12', before: { url: 'http://github.com/' }, after: { url: 'https://github.com/' } }],
    },
    {
      id: 'op-demo-2',
      at: now - 3 * day,
      action: 'move',
      summary: '移动 2 个书签到待看',
      affected: [
        { bookmarkId: 'b65', before: { parentId: '1' }, after: { parentId: 'f120' } },
        { bookmarkId: 'b66', before: { parentId: '1' }, after: { parentId: 'f120' } },
      ],
    },
    {
      id: 'op-demo-1',
      at: now - 5 * day,
      action: 'delete',
      summary: '删除 2 个书签',
      affected: [
        { bookmarkId: 'b999', before: { parentId: '2', title: '已删除的旧页面', url: 'https://example.com/removed-old', folderPath: '其他书签' }, after: null },
        { bookmarkId: 'b998', before: { parentId: 'f120', title: '重复的收藏', url: 'https://dribbble.com/', folderPath: '其他书签/待看' }, after: null },
      ],
    },
  ];

  const trend: TrendPoint[] = [
    { at: now - 7 * day, score: 58, bookmarkCount: 60 },
    { at: now - 6 * day, score: 62, bookmarkCount: 60 },
    { at: now - 4 * day, score: 68, bookmarkCount: 60 },
    { at: now - 3 * day, score: 72, bookmarkCount: 60 },
    { at: now - 2 * day, score: 80, bookmarkCount: 60 },
    { at: now - 1 * day, score: 86, bookmarkCount: 60 },
  ];

  const rules: Rule[] = [
    { id: 'rule-demo-1', match: { domain: 'github.com' }, action: { tag: '开发' }, enabled: true },
    { id: 'rule-demo-2', match: { keyword: '教程' }, action: { tag: '学习' }, enabled: true },
    { id: 'rule-demo-3', match: { domain: 'figma.com' }, action: { folder: '设计' }, enabled: true },
    { id: 'rule-demo-4', match: { urlContains: '/docs/' }, action: { tag: '文档' }, enabled: false },
  ];

  const smartFolders: SmartFolder[] = [
    { id: 'sf-demo-1', name: 'GitHub 收藏', query: 'site:github.com', pinned: true },
    { id: 'sf-demo-2', name: '没贴标签', query: 'is:untagged' },
    { id: 'sf-demo-3', name: '失效链接', query: 'is:dead', pinned: true },
  ];

  const snapshots: Snapshot[] = [
    {
      id: 'snap-demo-1',
      createdAt: now - 5 * day,
      bookmarkCount: 60,
      summary: '手动创建',
      changes: ['手动创建', '删除 2 个书签', '移动 2 个书签到待看'],
      tree: [clone(root)],
      meta: clone(meta),
    },
    {
      id: 'snap-demo-2',
      createdAt: now - 10 * day,
      bookmarkCount: 62,
      summary: '每日自动快照',
      changes: ['每日自动快照'],
      tree: [clone(root)],
      meta: clone(meta),
    },
  ];

  storage['baozi.settings'] = settings;
  storage['baozi.meta'] = meta;
  storage['baozi.ops'] = ops;
  storage['baozi.audit'] = [
    { at: now - 5 * day, action: 'delete', count: 2, summary: '删除 2 个书签' },
    { at: now - 3 * day, action: 'move', count: 2, summary: '移动 2 个书签到待看' },
    { at: now - 1 * day, action: 'update', count: 1, summary: '修改「GitHub」' },
  ];
  storage['baozi.trend'] = trend;
  storage['baozi.rules'] = rules;
  storage['baozi.smartFolders'] = smartFolders;
  storage['baozi.snapshots'] = snapshots;

  const visitsByUrl: Record<string, number> = {
    'https://github.com/': 30,
    'https://news.ycombinator.com/': 20,
    'https://developer.mozilla.org/zh-CN/': 12,
    'https://react.dev/learn': 9,
    'https://www.ruanyifeng.com/blog/': 8,
    'https://git-scm.com/docs': 6,
    'https://developer.chrome.com/docs/extensions/': 5,
    'https://vite.dev/guide/': 4,
    'https://nodejs.org/docs/latest/api/': 3,
    'https://sspai.com/': 2,
    'https://www.typescriptlang.org/docs/': 1,
  };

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
        const count = visitsByUrl[url] ?? 0;
        return Array.from({ length: count }, (_, i) => ({ visitTime: now - (i + 1) * day * 9 }));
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
