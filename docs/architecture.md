# 架构

## 总览
- MV3 扩展，单页 dashboard（`dashboard.html` → `src/dashboard/main.tsx`）+ 轻量 popup（`popup.html` → `src/popup/main.tsx`，仅读 bookmarks/storage 显示统计与快捷动作）。
- `src/background.ts`：注册网页/链接右键菜单（`contextMenus`，Chrome/Edge 不支持书签管理器右键上下文）→ 打开或聚焦 dashboard `#/bookmarks?q=<url>`（用 `storage.session` 记录 dashboard tabId 聚焦）；图标点击由 popup 承载。
- 扫描在 Web Worker（`src/worker/scan.worker.ts`）执行，Vite 用 `new Worker(new URL(...))` 打包。
- 书签读写 `chrome.bookmarks`；扩展只在本机保存索引与元数据（`chrome.storage.local`，键前缀 `baozi.`）。
- 本地优先：只有失效扫描和主动使用 AI 时才联网；AI 为 BYOK（用户自填接口地址/密钥/模型）。

## 目录
```
src/
  background.ts / config.ts
  core/                纯逻辑（可单测；storage.ts 为薄封装）
    types.ts / storage.ts / i18n.ts / i18n.{en,es,ja}.ts / url.ts / url-clean.ts / tree.ts
    search.ts / pinyin.ts / incremental.ts / redirects.ts / ai-context.ts
    overview.ts / stats.ts / tasks.ts / dedupe.ts / folder.ts / flatten.ts
    pollute.ts / similar-folders.ts / bookmarks-view.ts / organize.ts
    tags.ts / rules.ts / smart-folders.ts / timeline.ts / habits.ts / dormant.ts
    importexport.ts / changes.ts / snapshots.ts / report.ts / undo.ts / audit.ts
    next-step.ts / scan-diff.ts / url-replace.ts / bookmark-query.ts / hash.ts / recent.ts
    bulk-actions.ts / scan-select.ts / scan-eta.ts / run-summary.ts / roving.ts / search-engine.ts / edited.ts
    scanner/classify.ts / ai/providers.ts
  worker/scan.worker.ts
  popup/                main.tsx / Popup.tsx / data.ts（轻量弹窗，不加载 app store）
  dashboard/
    main.tsx / App.tsx（路由 + 保活）
    store/            app.ts（主状态）/ scan.ts（扫描 Worker）/ ui.ts（路由/弹窗/toast/整理草稿/导航任务进度）
    lib/              chrome-bookmarks / ops / permissions / history / snapshot-ops / autoSnapshot / download / theme / redirect-chain / scan-start / undo-many / batch / nav-progress / keep-alive
    components/       Sidebar / ThreeState / Toast / ConfirmDialog / Dialog / CommandPalette / Onboarding / PageHeader / Guide / Progress / BatchProgress / BulkBar / EmptyState / Favicon / BaoziLogo / BarChart / AiNotice / TabStrip / BookmarkSearchButton / BookmarkEditedBox
    pages/            18 个页面（总览、书签导航、全部书签、智能整理、链接检查、重复、文件夹、标签、网址优化、分布、时间线、规则、智能文件夹、备份与恢复、离线分享、AI 助手、设置、使用指南）
  dev/mockChrome.ts    DEV 且无 chrome.bookmarks 时启用，不进入生产构建
  index.css            全站样式与响应式
bench/core.perf.ts     核心性能基准（npm run bench）
scripts/               图标生成、Firefox 构建/打包、dev 启动
public/                manifest.json（_locales 四语本地化）、icons/
docs/                  handoff.md / architecture.md / contracts.md / store/（上架素材）
```

## 数据流
1. 启动：`store.load()` 并行读 storage + `chrome.bookmarks.getTree()` → `flattenTree` 建内存索引；若当天无恢复点且有书签，自动建每日恢复点。
2. 变更监听：`chrome.bookmarks` 的 created/removed/changed/moved 事件 200ms 防抖收集事件队列；书签数 <1k 时 `reload()` 全量重建；≥1k 时 `applyBookmarkEvents` 用 `core/incremental.ts`（`applyIndexEvent` + `applyTreeEvent`）增量更新索引与树，批末 `reorderIndex` 按树重排 `bookmarks`/`folders` 回 DFS 顺序，某事件无法应用或重排对不上则回落全量 `reload()`；导入结束/子节点重排强制全量。
3. 写操作：`lib/ops.ts` 捕获 before/after → 执行 chrome 调用 → 返回 `OpRecord` → `pushOp` 持久化 → `pushAudit` → `reload()`；破坏性操作前 `snapshotBeforeChange()` 自动建恢复点；改网址统一走 `updateBookmarkUrlWithRecord`（清旧 urlKey 检查结果并返回 meta op）；多个 op 用 `lib/undo-many.ts` 的 `undoAll` 逆序撤销。toast 计时在 `Toast.tsx` 组件内（悬停/聚焦暂停），store 只入队。
4. 扫描：`ScanPage` 申请 `<all_urls>` + optional `webRequest` → `useScanStore.start()` 起 Worker（有 `webRequest` 时 `lib/redirect-chain.ts` 旁路记录跳转链）→ 结果（含 `redirectChain`）50ms 批量写入 → 完成后写 `meta[urlKey].check`。
5. AI：`callChat` 直连用户配置的 OpenAI 兼容 `/chat/completions`，遵守脱敏与内网过滤；流式 SSE 增量追加到 ui store 的 `organizeTurns`。

## 存储键（全部 `baozi.` 前缀）
`baozi.settings`、`baozi.meta`、`baozi.ops`、`baozi.audit`、`baozi.rules`、`baozi.smartFolders`、`baozi.snapshots`、`baozi.scanState`；`chrome.storage.session` 另存 `baozi.dashboardTabId` 用于聚焦已打开的 dashboard 标签。

## 关键决策
- **技术栈**：Vite 8 多入口 + React 19 语法（`vite.config.ts` alias 到 `preact/compat` 运行时）+ TS strict + Tailwind v4 + zustand + `@tanstack/react-virtual` + lucide-react + vitest；`sharp` 仅 dev 生成图标。不用 CRXJS/WXT，manifest 手写；扫描放 Worker 避免卡 UI。包体预算 < 300KB gzip（当前 JS 合计约 231KB + CSS 约 11.4KB gzip）。
- **meta 按 `urlKey` 存**（规范化 URL，见 `core/url.ts`），不按 bookmarkId：书签重建（撤销/导入/恢复点）不丢标签、备注、扫描结果；同 URL 多书签共享元数据；改 URL 后旧 key 不自动迁移；`urlKey` 为空的非 http 书签不参与标签/扫描。
- **路由保活与语言切换**：`lib/keep-alive.ts:syncKeepAlive` 隐藏页在有任务时保留、任务在隐藏期间结束则保留到回访一次（上限 6 个、当前页另计，超限淘汰最早并 toast；隐藏页重新开始任务则移出待回访集合，未回访保留到 dashboard 会话结束）；`App.tsx` 不再用 `key={lang}` 重挂载整棵树，语言变化由 store 订阅重渲染 + 含翻译的 `useMemo` 以 `getLang()` 为依赖刷新，进行中任务和本地状态不丢。
- **排序拖拽**：桌面用 HTML5 拖拽手柄（Tab 聚焦 + ↑/↓ 键盘排序），`<640px`/触屏用上下按钮替代（HTML5 拖拽不支持触屏）；整块子树/书签重排由 `core/organize.ts:reorderPlanRow/reorderPlanBookmark` 纯函数处理，落点上下色线。
- **Firefox（MV3，最低 142）**：`scripts/build-firefox.mjs` 生成 `background.scripts:["background.js"]+type:module`、移除 `favicon`/`search` 权限、写入 gecko ID 与 `data_collection_permissions`；`browser-alias.ts` 三入口 `chrome=browser`；background `runtime.onStartup` 可选监听、`contextMenus` Promise/回调兼容；`Favicon` 用字母头像且不直连站点（本地优先）；无 `chrome.search` 时启动器回车搜索回退设置引擎（默认 Bing）；`requestScanPermissions` 在点击回调内同步发起 `permissions.request`；`npm run lint:firefox`/`package:firefox`（web-ext + 源码 zip）；最低 142 因 `data_collection_permissions` 自 142 支持。
- **权限最小化**：Chromium 必需 `bookmarks/storage/unlimitedStorage/favicon/search/contextMenus`（Firefox 构建去掉 `favicon`/`search`）；`history` 与 `<all_urls>` 仅 optional，用时再申请；manifest 禁止 `key`、`update_url`。
- **破坏性操作**：`askConfirm` + 自动恢复点 + `ops`（可撤销）+ `audit`（内部记录）；恢复点走自动快照回退。
- **界面多语言**：`core/i18n.ts` 轻量方案，中文为源文案键、译文放 `i18n.{en,es,ja}.ts` 词典（缺失回退中文），`t(zh, vars)` / `tn(n, zh, vars)`；支持中文、英文、西班牙语、日语，默认跟随浏览器语言，设置页可覆盖（`settings.ui.lang`）；不引入 i18n 库，避免包体增长；单测校验词典键一致、占位符一致、英文/西语无残留中文；切语言不重挂载 App，翻译类 `useMemo` 依赖 `getLang()`；Toast/确认框字符串快照保留旧语言到消失/下次操作（边界）。
- **性能与拼音搜索**：搜索 `≥5k` 走字符倒排索引候选（`core/search.ts`），<5k 线性；标题拼音首字母匹配由 `core/pinyin.ts` 用 `Intl.Collator` 声母边界字实现，无新增依赖；书签监听 `≥1k` 增量 patch 索引/树（批末按树重排扁平顺序），失败回落全量；18 页路由按需 `lazy` 分包（首屏只含 `dashboard` 主包 + 当前页）。
- **重定向链与权限**：`webRequest` 加入 `optional_permissions`（`history` 同级，用时申请）；仅旁路观察扫描 URL 的 `onBeforeRequest/onBeforeRedirect`，不读 body/Cookie，拒绝不影响扫描；结果写入 `CheckResult.redirectChain`（`core/redirects.ts` 规范化）。
- **AI 上下文包**：`core/ai-context.ts` 生成去重、去跟踪参数且过滤 ignored/内网/含凭据的 Markdown/JSON 文本，纯本地导出，不新增权限与依赖。
- **恢复点校准**：`lib/snapshot-ops.ts` 恢复时按 `id` 对当前书签树做增量校准（删除快照外节点、移动/更新仍存在节点、创建缺失节点），复用现存 Chrome 节点以保留 `id` 与 `dateAdded`；被删除后重建的节点由 Chrome 分配新 id/当前时间。
- **存储事务与实时同步**：`core/storage.ts` 按 key 串行写队列防止并发乱序覆盖；同步值超单键 8KB 时按 generation 分片（原键存标记），`getSynced` 透明拼装；写入失败回滚新分片且不覆盖旧值；`store/app.ts` 暴露 `updateMeta/updateSettings` 原子更新，`App` 监听 `storage.onChanged`（local+sync）同步全 key；自写回声用待确认写入队列（写入前登记，`isSelfWrite` 命中消费一条、失败撤销、`clearAllStored` 清空；10s/32 条仅兜底无事件写入），跨标签页同值重放不再被长期误忽略；同步事件串行处理并按基键归并分片子键，经 `getSynced` 读完整值，同步数据加载后落本地、关闭同步时回写当前数据；`setStored/setSynced` 返回成功状态并在设置页显示同步配额失败；启动加载失败保持 `loaded=false`，`reload` 重试完整加载。
- **安全边界**：`isIntranet` 覆盖链路本地/云元数据/CGNAT/IPv6/尾点与 localhost 子域；AI 永不发送内网或含凭据 URL，自定义接口强制 HTTPS（本地回环例外）；扫描 Worker 逐跳手动重定向并复检内网/凭据；分享码有长度/解压字节/字段上限；JSON/HTML 导入白名单与逐项失败记录；恢复点 check 取新、根目录按 id 匹配；undo 回填新 id。
- **URL 状态与批量任务**：全部书签筛选用 `core/bookmark-query.ts` 编解码到 hash 查询参数（`replaceState` 不跳路由）；批处理统一 `lib/batch.ts:runBatch`（并发/100ms 节流/AbortSignal，取消保留已处理结果），`BatchProgress` 展示进度与取消。
- **弹窗/仪表盘恢复点同步**：弹窗直接写 `baozi.snapshots`；仪表盘通过 `chrome.storage.onChanged` 监听 local snapshots 变更并刷新内存，避免后续操作以旧列表覆盖新恢复点；快照 summary 仍存中文源 key（如「弹窗手动创建」「每日自动恢复点」）。
- **上下文菜单与弹窗**：manifest 必需权限仅新增 `contextMenus`，`action.default_popup: popup.html`；background 注册网页/链接菜单（Chromium 无书签管理器上下文类型），用 `storage.session` 记 dashboard tabId 聚焦已有标签或新建；popup 独立入口、最小依赖，不加载整个 app store，读取设置/meta 时遵守 sync 优先分支。
- **已编辑边界**：只有手动表单保存（问题页/全部书签标题/网址编辑、全部书签手动改标签、标签页手动备注/别名、AI 改标题应用）写 `editedChanges`；AI/批量/规则打标签只合并 tags 与 tag op，不标「已编辑」。
- **问题书签搜索（0.13.0–0.14.0）**：`core/search-engine.ts` 纯函数生成 Bing/Google/百度/DuckDuckGo/自定义模板搜索 URL（默认 Bing、非法回退）；`customSearchUrl` 支持 `{query}`/`%s`；`core/edited.ts` 维护 `meta[urlKey].editedChanges` 并由 `BookmarkEditedBox` 在行内圆角框展示当前仍有效的改动内容；`BookmarkSearchButton` 放在问题页编辑旁，点击用标题（空回退 URL）新标签搜索；保存编辑写 `meta[urlKey].editedAt/editedTitle` 并把按钮标为「已编辑」（地址+标题匹配，避免重复项误标）。
- **文档收敛**：只保留 `docs/handoff.md`、`docs/architecture.md`、`docs/contracts.md` 和 `docs/store/`；不新增零散文档，行为变更同步 `contracts.md` 与 `handoff.md`。
- **交付 backlog 收口（0.12.0）**：同步大值分片与分片事件串行处理；tab-strip 统一 `TabStrip` + `core/roving.ts`（引导圆点同用）；`webRequest` 仅 `main_frame` + 注册回滚 + 60s 过期清理；HTML 导入改标签扫描支持单行多 DT/单引号属性；Launcher 书签与全部书签文件夹树增加触屏移动按钮；`tn()` 覆盖 16 个计数模板（英西词典 `单数|复数`）；manifest 接 `_locales` 四语；AI/Organize/Tags/Rules 卸载 abort 忽略结果、Popup 加载序号防竞态；background/popup data/worker/scan store/storage/roving 补单测，`smoke.test.ts` 每次构建并校验产物/本地化；bench 阈值收紧；顶栏 `.topbar-right flex:1` + `≤1023` 隐藏次要标签修复重叠与主题折行，四语 320–1440 宽度逐页审计。
