# M1 实施计划：骨架、核心纯函数、外壳、总览、搜索

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development 或 superpowers:executing-plans 按任务执行。步骤用 `- [ ]` 勾选。

**Goal:** 交付可加载的扩展骨架 + 可单测的核心纯函数 + dashboard 外壳（导航/三态/引导）+ 总览页 + 搜索页 + 命令面板，跑通 `npm test` / `npm run typecheck` / `npm run build`。

**Architecture:** `src/core/` 全是纯函数（不碰 chrome API，除 `storage.ts` 薄封装），`src/dashboard/` 是 React 页面与组件，`src/background.ts` 只做图标点击打开 dashboard。书签树在内存里建索引，`chrome.bookmarks` 变化时防抖全量重建（10k 以内可接受，代码里写 shortcut 注释）。

**Tech Stack:** Vite 8 + React 19 + TS strict + Tailwind v4 + zustand + @tanstack/react-virtual + lucide-react + vitest。

**Spec:** `docs/specs/2026-12-18-design.md`

## Global Constraints

- 目标包体 < 300KB gzip；不引字体文件、shiki、mermaid、动画库。
- 所有文案自写，禁用「体检 / 健康度 / 一键更新」等源版措辞。
- 色板：米黄纸 `#F6EFE3`、墨 `#2B2622`、朱红 `#C8452F`、暖橙 `#E8833A`、辅助灰 `#8A8074`；字体系统中文栈。
- 权限：`bookmarks`、`storage`、`unlimitedStorage`、`favicon` 必需；`history`、`<all_urls>` 为 optional。manifest 不带 `key`、`update_url`。
- 图标暂不生成：manifest 暂不写 `icons` 字段。
- storage 键统一 `baozi.` 前缀；meta 按规范化 URL（`urlKey`）存，不用 bookmarkId。
- 每个任务：先写失败测试 → 实现 → 测试通过。**实现者不 commit**；由主会话在独立验证 subagent（模型 `opencode-go/hy4-flash`）确认通过后 commit。
- 每个任务结束更新 `docs/handoff.md`（当前状态/下一步/坑）与相关 `docs/features/*.md`。
- 不顺手改无关文件；改前先跑 `npm test`。

## Review Focus

1. 畸形/非 http URL（`javascript:`、`chrome://`、`file:`、含凭据、中文域名）→ `normalizeUrl` 返回 `null` 且不崩，去重/搜索跳过。
2. 书签树结构异常（根目录 id 不是 `1`/`2`、文件夹重名、深层嵌套）→ 索引按 id 不按名字，路径用 `/` 连接。
3. 空数据（0 书签、storage 无值或损坏）→ 总览不出现 `NaN`，storage 返回默认值。
4. 大量书签（10k）→ 索引 O(n)，列表走虚拟滚动。
5. 含 `#` / 跟踪参数 / `www.` / 尾斜杠的 URL → `urlKey` 归一后相等。

---

### Task 1: 仓库脚手架、构建、manifest、文档骨架

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `dashboard.html`, `src/index.css`, `src/background.ts`, `src/dashboard/main.tsx`, `src/dashboard/App.tsx`, `public/manifest.json`, `src/smoke.test.ts`
- Create: `AGENTS.md`, `README.md`, `docs/README.md`, `docs/architecture.md`, `docs/handoff.md`, `CHANGELOG.md`, `docs/decisions/ADR-001-tech-stack.md`
- Modify: `.gitignore`

**Interfaces:**
- Produces: 脚本 `npm run dev | build | test | typecheck`；`src/background.ts` 默认行为：`chrome.action.onClicked` → `chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') })`。

- [ ] **Step 1: 写 `package.json`**
  - `type: "module"`；deps：`react@19.3.1`、`react-dom@19.3.1`、`zustand@5.1.0`、`@tanstack/react-virtual@3.15.3`、`lucide-react@1.94.0`；devDeps：`vite@8.4.4`、`@vitejs/plugin-react`、`tailwindcss@4.3.5`、`@tailwindcss/vite@4.3.5`、`typescript@^5.9`、`vitest@5.1.2`、`@types/chrome`、`@types/react`、`@types/react-dom`。
  - scripts：`dev: vite`、`build: tsc -b && vite build`、`test: vitest run`、`typecheck: tsc --noEmit`。
- [ ] **Step 2: 写 `vite.config.ts`**：react + tailwindcss 插件；`build.rollupOptions.input = { dashboard: 'dashboard.html', background: 'src/background.ts' }`；`output.entryFileNames` 让 background 输出为 `background.js`；`build.outDir = 'dist'`。
- [ ] **Step 3: 写 `public/manifest.json`**（MV3）
  - `name: "包子书签整理"`、`version: "0.1.0"`、`description: "把散落的书签归置整齐：本地整理、检查失效、清理重复。"`
  - `action: { default_title: "包子书签整理" }`；`background: { service_worker: "background.js", type: "module" }`
  - `permissions: ["bookmarks","storage","unlimitedStorage","favicon"]`；`optional_permissions: ["history"]`；`optional_host_permissions: ["<all_urls>"]`
  - 不写 `icons`、`key`、`update_url`。
- [ ] **Step 4: 写 `dashboard.html`**（`<div id="root">` + `/src/dashboard/main.tsx`）、`src/index.css`（`@import "tailwindcss";` + 色板 CSS 变量）、`src/dashboard/main.tsx`、`src/dashboard/App.tsx`（占位 `<h1>包子书签整理</h1>`）、`src/background.ts`。
- [ ] **Step 5: 写文档骨架**：`AGENTS.md`（命令、目录、边界、验证流程、禁止顺手改无关文件、文档契约要求）、`README.md`（项目是什么、怎么构建加载、文档索引）、`docs/README.md`（索引）、`docs/architecture.md`（模块图与数据流，先写骨架）、`docs/handoff.md`（模板：当前状态/已完成/下一步/坑）、`CHANGELOG.md`（`0.1.0` 未发布条目）、`docs/decisions/ADR-001-tech-stack.md`（为什么 Vite 多入口、不用 WXT/CRXJS、Tailwind v4、zustand、vitest）。
- [ ] **Step 6: 写 `src/smoke.test.ts`**：断言 `manifest` 里 `permissions` 含 `bookmarks` 且不含 `key`（直接读 `public/manifest.json`）。
- [ ] **Step 7: 安装并验证**：`npm install` → `npm run typecheck` → `npm test`（PASS）→ `npm run build` → 检查 `dist/` 含 `manifest.json`、`background.js`、`dashboard.html`。

### Task 2: `core/types.ts` + `core/url.ts`

**Files:**
- Create: `src/core/types.ts`, `src/core/url.ts`, `src/core/url.test.ts`

**Interfaces:**
- Produces:
  - `types.ts`：`CheckStatus = 'ok'|'redirected'|'dead'|'needs-review'|'pending'|'skipped'`；`CheckResult { status; code?; finalUrl?; checkedAt; reason? }`；`MetaEntry { tags?: string[]; note?: string; alias?: string; check?: CheckResult; lastVisit?: number }`；`MetaMap = Record<string, MetaEntry>`；`Settings { ai: { baseUrl; apiKey; model; privacy }; scan: { concurrency; timeout }; ui: { onboarded: boolean } }`；`DEFAULT_SETTINGS`；`FlatBookmark { id; parentId; title; url; urlKey; folderId; folderPath; dateAdded? }`；`FlatFolder { id; parentId; title; path; depth }`；`BookmarkIndex { bookmarks: FlatBookmark[]; folders: FlatFolder[]; foldersById: Map<string, FlatFolder>; bookmarksById: Map<string, FlatBookmark> }`。
  - `url.ts`：`normalizeUrl(raw: string): string | null`（http/https 才有效；host 小写去 `www.`；去默认端口、去 hash、去跟踪参数；路径去尾斜杠；query 保留顺序）；`urlKey(raw: string): string | null`（在 normalizeUrl 基础上去协议差异、query 参数排序，返回 `host + path + '?' + query`）；`stripTracking(raw: string): string`（只去跟踪参数）；`hasCredentials(raw: string): boolean`；`isIntranet(raw: string): boolean`（localhost、`*.local`、`*.internal`、无点 host、10./172.16-31./192.168. 私网、IPv6 `::1`/`fe80:`）。
  - 跟踪参数名单：`utm_*`、`fbclid`、`gclid`、`msclkid`、`yclid`、`igshid`、`mc_cid`、`mc_eid`、`_ga`。

- [ ] **Step 1: 写失败测试** `src/core/url.test.ts`：
  - `normalizeUrl('HTTPS://WWW.Example.com:443/a/?utm_source=x&b=2#frag') === 'https://example.com/a?b=2'`
  - `urlKey('http://example.com/a/') === urlKey('https://www.example.com/a')`
  - `urlKey('https://example.com/?b=2&a=1') === urlKey('https://example.com/?a=1&b=2')`
  - `normalizeUrl('javascript:alert(1)') === null`、`normalizeUrl('chrome://settings') === null`、`normalizeUrl('not a url') === null`
  - `hasCredentials('https://u:p@x.com') === true`
  - `isIntranet`：`http://localhost:3000`、`http://192.168.1.5`、`http://10.0.0.1`、`http://172.16.0.1`、`http://nas.local`、`http://foo.internal`、`http://intranet` → `true`；`https://example.com` → `false`
  - 中文域名 `https://例子.测试/路径` 不抛错（返回非 null 或 null 都接受，但不得 throw）
- [ ] **Step 2: 跑 `npm test`** 预期 FAIL（模块不存在）。
- [ ] **Step 3: 实现 `types.ts` 与 `url.ts`**。
- [ ] **Step 4: `npm test` 全绿；`npm run typecheck` 通过**。

### Task 3: `core/tree.ts`

**Files:**
- Create: `src/core/tree.ts`, `src/core/tree.test.ts`

**Interfaces:**
- Consumes: `types.ts`（Task 2）、`url.ts` 的 `urlKey`。
- Produces:
  - `flattenTree(tree: chrome.bookmarks.BookmarkTreeNode[]): BookmarkIndex`
  - `computeStats(index: BookmarkIndex, meta: MetaMap): { bookmarkCount: number; folderCount: number; unclassified: number }`
  - `isRootLevelFolder(f: FlatFolder): boolean`（`depth === 0`）

- [ ] **Step 1: 写失败测试** `src/core/tree.test.ts`：
  - 样例树：根 `0` → `书签栏`(id `1`) → `开发`(id `10`) → 书签 `GitHub`；`其他书签`(id `2`) → 书签 `A`。断言 `bookmarkCount === 2`、`folderCount === 3`（含书签栏/其他书签/开发）、`foldersById.get('10')?.path === '书签栏/开发'`、书签 `folderPath === '书签栏/开发'`。
  - 根目录 id 非 `1`/`2`（如 `root-x`）仍能正确建索引（不硬编码 id）。
  - 同名文件夹按 id 区分，不互相覆盖。
  - 10000 个书签的扁平树 `flattenTree` 能正确返回 `bookmarkCount === 10000` 且不超时（默认 5s）。
  - `computeStats` 空索引 → `{ bookmarkCount: 0, folderCount: 0, unclassified: 0 }`（无 NaN）。
  - `unclassified`：根级文件夹（depth 0）直属且 `meta[urlKey].tags` 为空的书签计入；有标签的不计；子文件夹里的不计。
- [ ] **Step 2: 跑 `npm test`** 预期 FAIL。
- [ ] **Step 3: 实现 `tree.ts`**（深度优先遍历，跳过无 `url` 的节点当文件夹；`urlKey` 为 null 时 `urlKey` 字段为空串）。
- [ ] **Step 4: `npm test` 全绿**。

### Task 4: `core/search.ts`

**Files:**
- Create: `src/core/search.ts`, `src/core/search.test.ts`

**Interfaces:**
- Consumes: `types.ts`、`url.ts`。
- Produces:
  - `SearchQuery { text: string; site?: string; folder?: string; tag?: string; is?: 'dead' | 'dup' | 'untagged' }`
  - `parseQuery(input: string): SearchQuery`（识别 `site:`、`folder:`、`tag:`、`is:`；未知 `is:` 值忽略；其余为 `text`）
  - `matchBookmark(q: SearchQuery, b: FlatBookmark, meta: MetaMap): boolean`
  - `fuzzyMatch(text: string, needle: string): boolean`（大小写不敏感的子序列匹配）

- [ ] **Step 1: 写失败测试** `src/core/search.test.ts`：
  - `parseQuery('site:github.com tag:ai is:dead 学习')` → `{ text: '学习', site: 'github.com', tag: 'ai', is: 'dead' }`
  - `parseQuery('is:nope hi')` → `is === undefined`、`text === 'hi'`
  - `matchBookmark`：text 命中标题、URL、folderPath 任一；`site:` 按 host 后缀匹配；`folder:` 按 `folderPath` 包含匹配；`tag:` 按 meta tags 精确匹配；`is:untagged` 见 Task 3 的未归类定义；`is:dead` 看 `meta[urlKey]?.check?.status === 'dead'`
  - `fuzzyMatch('GitHub', 'ghb') === true`、`fuzzyMatch('GitHub', 'zz') === false`
- [ ] **Step 2: 跑 `npm test`** 预期 FAIL。
- [ ] **Step 3: 实现 `search.ts`**。
- [ ] **Step 4: `npm test` 全绿**。

### Task 5: `core/storage.ts` + `core/undo.ts` + `core/stats.ts`

**Files:**
- Create: `src/core/storage.ts`, `src/core/storage.test.ts`, `src/core/undo.ts`, `src/core/undo.test.ts`, `src/core/stats.ts`, `src/core/stats.test.ts`, `src/core/audit.ts`, `src/core/audit.test.ts`

**Interfaces:**
- Produces:
  - `STORAGE_KEYS = { settings: 'baozi.settings', meta: 'baozi.meta', ops: 'baozi.ops', snapshots: 'baozi.snapshots', scanState: 'baozi.scanState', audit: 'baozi.audit' }`
  - `getStored<T>(key: string, fallback: T): Promise<T>`（缺失或 `chrome.storage.local.get` 抛错时返回 fallback）
  - `setStored<T>(key: string, value: T): Promise<void>`
  - `OpRecord { id: string; at: number; action: 'delete' | 'move' | 'update' | 'import' | 'restore'; summary: string; affected: { before: unknown; after: unknown }[]; undone?: boolean }`
  - `recordOp(ops: OpRecord[], rec: OpRecord): OpRecord[]`（前插，上限 200）
  - `markUndone(ops: OpRecord[], id: string): OpRecord[]`
  - `canUndo(rec: OpRecord): boolean`（`!rec.undone`）
  - `computeScore(input: { bookmarkCount: number; broken: number; dup: number; emptyFolders: number; unclassified: number }): number`（`100 - 3*broken - 2*dup - 1*emptyFolders - 1*unclassified`，最小 0）
  - `audit.ts`：`AuditEntry { at: number; action: string; count: number; summary: string }`；`appendAudit(entries: AuditEntry[], entry: AuditEntry): AuditEntry[]`（前插，上限 500）

- [ ] **Step 1: 写失败测试**：
  - `storage.test.ts`：mock `globalThis.chrome.storage.local`（get 返回 `{}` → 返回 fallback；get 抛错 → 返回 fallback；set 收到的对象键带 `baozi.` 前缀）。
  - `undo.test.ts`：`recordOp([], rec)` 长度 1；连续 201 条只留 200 且最新在前；`markUndone` 后 `canUndo === false`。
  - `stats.test.ts`：`computeScore({ bookmarkCount: 10, broken: 1, dup: 1, emptyFolders: 1, unclassified: 1 }) === 93`；全 0 → 100；扣到负数 → 0；空输入不 NaN。
  - `audit.test.ts`：`appendAudit([], e)` 长度 1；连续 501 条只留 500 且最新在前。
- [ ] **Step 2: 跑 `npm test`** 预期 FAIL。
- [ ] **Step 3: 实现三个文件**（storage 只薄封装 `chrome.storage.local`，无 chrome 时用内存 Map 兜底，便于测试与 dev）。
- [ ] **Step 4: `npm test` 全绿**。

### Task 6: dashboard 外壳（令牌、路由、三态、toast、确认框、导航、引导）

**Files:**
- Create: `src/dashboard/lib/route.ts`, `src/dashboard/lib/route.test.ts`
- Create: `src/dashboard/components/Sidebar.tsx`, `ThreeState.tsx`, `Toast.tsx`, `ConfirmDialog.tsx`, `Onboarding.tsx`
- Create: `src/dashboard/store/ui.ts`
- Modify: `src/index.css`（设计令牌）、`src/dashboard/App.tsx`

**Interfaces:**
- Produces:
  - `route.ts`：`type Route = 'overview' | 'search' | 'settings'`；`parseRoute(hash: string): Route`；`toHash(r: Route): string`；`NAV: { id: Route; label: string }[]`（总览/搜索/设置）。
  - `ui.ts`（zustand）：`useUiStore` 含 `route`、`toast: { id: number; text: string } | null`、`pushToast(text)`、`confirm: { text: string; onOk: () => void } | null`、`askConfirm(text, onOk)`、`setRoute(r)`。
  - `ThreeState.tsx`：`<ThreeState loading={boolean} empty={boolean} error={string | null} onRetry?={() => void}>{children}</ThreeState>`。
- [ ] **Step 1: 写失败测试** `route.test.ts`：`parseRoute('#/search') === 'search'`、`parseRoute('') === 'overview'`、`parseRoute('#/nope') === 'overview'`、`toHash('settings') === '#/settings'`。
- [ ] **Step 2: 跑 `npm test`** 预期 FAIL。
- [ ] **Step 3: 实现**：`index.css` 写 CSS 变量色板 + 基础排版（系统中文栈）；Sidebar 手绘感印章风格；ThreeState 三态；Toast 自动消失；ConfirmDialog；Onboarding 3 步（写 `settings.ui.onboarded`，用 `getStored/setStored`）；`App.tsx` 用 hash 路由渲染占位页。
- [ ] **Step 4: `npm test` 全绿；`npm run build` 通过**。

### Task 7: 书签 store + 总览页

**Files:**
- Create: `src/dashboard/store/bookmarks.ts`, `src/dashboard/store/bookmarks.test.ts`（只测纯函数部分）
- Create: `src/core/overview.ts`, `src/core/overview.test.ts`
- Create: `src/dashboard/pages/Overview.tsx`
- Modify: `src/dashboard/App.tsx`

**Interfaces:**
- Consumes: `tree.ts`、`stats.ts`、`storage.ts`、`ui.ts`。
- Produces:
  - `useBookmarkStore`：`{ index: BookmarkIndex | null; meta: MetaMap; loading: boolean; error: string | null; reload(): Promise<void> }`；`load()` 调 `chrome.bookmarks.getTree()` + `getStored(STORAGE_KEYS.meta, {})`；订阅 `chrome.bookmarks.onCreated/onRemoved/onChanged/onMoved`，200ms 防抖后 `reload()`（代码里写 `// shortcut: full reload on change, upgrade to incremental if tree > 20k`）。
  - `Overview.tsx`：显示书签数、文件夹数、整理度（`computeScore`）、待处理项四行（失效/重复/空文件夹/未归类，M1 只有未归类有真实数据，其余显示「待扫描/待实现」占位）；空数据走 ThreeState。
- [ ] **Step 1: 写失败测试**（纯函数 `deriveOverview(index, meta)` 放 `src/core/overview.ts` + `overview.test.ts`：空索引返回 `{ bookmarkCount: 0, folderCount: 0, score: 100, unclassified: 0 }` 不 NaN；有书签返回正确值）。
- [ ] **Step 2: 跑 `npm test`** 预期 FAIL。
- [ ] **Step 3: 实现 `core/overview.ts`、store、`Overview.tsx`、接进 `App.tsx`**。
- [ ] **Step 4: `npm test` 全绿；`npm run typecheck` 通过**。

### Task 8: 搜索页 + 命令面板

**Files:**
- Create: `src/dashboard/pages/SearchPage.tsx`, `src/dashboard/components/CommandPalette.tsx`
- Modify: `src/dashboard/App.tsx`（注册 `Ctrl/Cmd+K`）
- Test: `src/core/search.test.ts`（补 `filterBookmarks(index, q, meta)` 测试）

**Interfaces:**
- Consumes: `search.ts`、`useBookmarkStore`、`useUiStore`。
- Produces:
  - `search.ts` 增补 `filterBookmarks(index: BookmarkIndex, q: SearchQuery, meta: MetaMap): FlatBookmark[]`（M1 线性过滤，代码写 `// shortcut: linear filter, upgrade to inverted index if bookmarks > 20k`）。
  - `SearchPage.tsx`：输入框 + 结果虚拟列表（`@tanstack/react-virtual`），行显示标题/域名/文件夹路径，点击 `chrome.tabs.create({ url })`；空/错/加载三态。
  - `CommandPalette.tsx`：`Ctrl/Cmd+K` 开关；输入过滤命令（去总览/搜索/设置）+ 前 20 条书签结果；`Enter` 执行；`Esc` 关闭。
- [ ] **Step 1: 写失败测试**：`filterBookmarks` 按 `site:`/`tag:`/`is:` 与文本过滤，返回正确条数；空 query 返回全部（上限由调用方处理）。
- [ ] **Step 2: 跑 `npm test`** 预期 FAIL。
- [ ] **Step 3: 实现**。
- [ ] **Step 4: `npm test` 全绿；`npm run build` 通过**。

### Task 9: M1 文档收尾 + 全量验证 + tag

**Files:**
- Create: `docs/features/overview.md`, `docs/features/search.md`, `docs/features/command-palette.md`, `docs/features/shell.md`
- Modify: `docs/handoff.md`、`CHANGELOG.md`、`docs/architecture.md`、`docs/README.md`

- [ ] **Step 1: 写 4 份功能契约**（行为、边界、依赖、测试对应）。
- [ ] **Step 2: 更新 handoff/CHANGELOG/architecture/README 索引**。
- [ ] **Step 3: 全量验证**：`npm run typecheck` → `npm test` → `npm run build` → 检查 `dist/` 体积（< 300KB gzip）与文件清单。
- [ ] **Step 4: 独立验证 subagent（`opencode-go/hy4-flash`）审查通过后，主会话 commit 并打 tag `v0.1.0`**。
