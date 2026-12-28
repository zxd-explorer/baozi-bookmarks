# Handoff（交接）

> 只放交接信息：当前状态、未完成、继续工作必知的约束与设计边界。变更历史与流水细节见 `../CHANGELOG.md`，行为契约见 `contracts.md`，模块/数据流/关键决策见 `architecture.md`，上架素材见 `docs/store/`。不新增零散 md。

## 当前状态

- 版本 `0.16.1`（未上架，待提交/打 tag/推送；同步状态以 `git status -sb` 为准）。
- 自动化：`npm test`（42 文件 / 292 项）、`npm run typecheck`、`npm run build`、`npm run build:firefox`、`npm run lint:firefox`（0 errors / 1 依赖 warning）、`npm run package:firefox`、`npm run bench` 全通过；CI `.github/workflows/ci.yml` 在 push main / PR 执行 `npm ci && npm run verify`。
- 产物：`dist/` 与 `dist-firefox/` 可分别加载到 Edge / Firefox 142+；`release/baozi-bookmarks-0.16.1-firefox.zip` 与 `-source.zip` 已生成（gitignored，本地文件），Chrome/Edge 的 0.16.1 zip 待打包（旧 0.16.0 zip 为上一版）；`release/privacy-site/index.html` 已同步为 0.16.1（待推送）。
- 性能：书签变更 ≥1k 增量（每批按树重排顺序）、搜索 ≥5k 倒排 + `site:` host 缓存、侧栏 `countUrlCleanup`、扫描默认并发 8。
- 基本盘：18 页 + popup + 右键菜单；四语（中/英/西/日，1390+ 词条）；首屏主包 dashboard 93KB + 词条包 hash 311KB（gzip 32KB + 97KB）；CSS 12KB gzip（预算 < 300KB）；18 页路由 lazy 分包。Firefox 技术准备已落实（见 `contracts.md` Firefox 兼容）：`background.scripts+module`、移除 Chrome 专用 `favicon`/`search`、gecko ID / 最低 142 / `data_collection_permissions`、`browser-alias.ts`、contextMenus/onStartup 兼容、字母头像不直连站点、无 `chrome.search` 回退设置搜索引擎、同步发起 `permissions.request`、`lint:firefox`/`package:firefox`。

## 未完成 / 下一步

1. **真机验收（阻塞发版，勿跳过）**
   - Chrome/Edge：标签 AI 全量/部分打标签实时同步（未打数、侧栏徽标、分布、总览立即更新，重开仍在，内网/含凭据跳过提示，重试未返回）；智能整理一级分类数量自动/1–10、大类/子类/书签拖动排序（整块子树、落点线、键盘 ↑↓、移动端上下按钮）、执行中禁用与进度；路由保活（AI 生成/整理/规则/批量/网址优化/分享导入中切页继续、侧栏进度持续、完成后回访结果仍在）；侧栏进度条（扫描切页、确定/不确定、四语/reduced-motion、窄屏抽屉）；链接检查行内操作簇/批量栏单多条/折叠清选/全选展开/批处理中禁用/跳出去取消选中/已编辑书签在底部；扫描、全部书签、重复、文件夹、网址优化、标签、时间线、规则、智能文件夹、总览安全清理、备份恢复、分享码、设置、popup、右键菜单；四语 320/390/768/1280 版式。
   - Firefox 142+：加载 `dist-firefox/` 或安装包，重点验扫描首次权限请求、webRequest 重定向链、storage.sync/session、右键菜单事件页休眠/重启后、字母头像与回车搜索回退、四语与窄屏版式。
2. **商店 / AMO 上传审核（外部账号步骤）**：Chrome Web Store / Edge Partner Center 上传 `release/baozi-bookmarks-0.16.1.zip`；Firefox AMO 上传 `release/baozi-bookmarks-0.16.1-firefox.zip` + `-source.zip`（要点见 `docs/store/listing.md` 末尾）；隐私政策 URL `https://zxd-explorer.github.io/baozi-privacy/`（已写入 `docs/store/partner-center-copy.md`）。提交前若再改 UI，需重拍 `docs/store/screenshots/` 与宣传图。
3. **可选待决策**：`web-ext` devDependency 带 13 条 npm audit 告警（`npm audit --omit=dev` 为 0）；`overrides` 强升修复版已验证失败（`parse5 8` 使 `addons-linter` 报 `adapter.isTag is not a function`，已回退）；可等上游升级，或改为 `npx --yes web-ext@10.10.0`（仓库 audit 清零但首次 lint 需联网），当前保留 devDependency。

## 验收点分拣

fixture：`fixtures/bookmarks-export.html`（合成脱敏），断言在 `src/core/fixture.test.ts`。

| 验收点 | 自动化 | 判定方式 |
|---|---|---|
| 标签 AI 全量/部分打标签即时同步 | 是 | vitest + `mockChrome`，stub `callChat` 返回固定批次；断言 meta upsert、未打标签数、徽标/分布 |
| 智能整理拖动排序 | 部分 | 键盘 ↑↓ 用 jsdom 事件断言；指针拖拽人工 |
| 执行中禁用与进度 / 路由保活 | 是 | vitest：`keep-alive.test.ts` + 进度上报后切页再回访 |
| 链接检查行内/批量栏状态机 | 是 | vitest：`core/bulk-actions` + `scan-select` 断言动作集随选中数变化 |
| 扫描/重复/文件夹/网址优化/规则/时间线/导入导出 | 是 | fixture 驱动的 core 断言（本次 4 项） |
| 四语完整性 | 是 | `i18n.test.ts` + `smoke.test.ts` `_locales` 键对齐 |
| 四语 320/390/768/1280 版式 | 否 | 人工：逐页截图对比，记断点与溢出 |
| Firefox 首次权限请求 / webRequest 重定向链 | 否 | 人工：`web-ext run`，记录弹窗时机与 chain |
| 右键菜单休眠/重启后 | 否 | 人工：`background.test.ts` 覆盖注册，唤醒需手点 |
| Chrome/Edge 真机冒烟（popup/右键/设置） | 否 | 人工：加载 `dist/`，按本轮清单逐条勾 |
| 真实卸载后回显 | 是 | vitest：`page.close` 模拟，断言不回显、不落盘 |

人工项共 4 条（版式、Firefox 权限/跳转、菜单唤醒、Chrome/Edge 冒烟），其余为机器可判定。

## 关键约束与已知坑

- **Storage / sync**：写入走 `core/storage.ts` 按 key 串行队列；页面更新 meta/settings 优先 `updateMeta/updateMetaEntry/updateSettings`；`storage.onChanged` 的 local/sync 回声必须用 `isSelfWrite` 忽略（不能只比较当前状态，否则连续写入会被旧回声回滚）；`isSelfWrite` 为待确认写入队列（写前登记、命中消费一条、失败撤销；10s/32 条仅兜底无事件写入）；大值同步分片读取用 `getSynced`；`App` 同步事件串行并归并 `.chunk.` 子键。
- **meta 键**：按 `urlKey` 存；`ignored` 在所有统计/清理/任务前过滤；编辑标记 `editedAt/editedTitle/editedChanges`，圆框只显示当前仍为改动后值的字段（`visibleEditedChanges`）。
- **AI 安全与容错**：`generateTags` 按批 try/catch + 最多试 2 次（AbortError 不重试）；按 `urlKey` upsert；`tagMissing` 记录未覆盖；`aiEligible` 过滤内网/含凭据并单独提示；`applyPreview` 合并后单次 `setMeta` 再写 tag op；AI 永不发内网或含凭据 URL，自定义接口强制 HTTPS（localhost 例外）；`isIntranet` 覆盖内网/尾点/localhost 子域/CGNAT/IPv6/云元数据。
- **路由保活与进度**：异步任务必须经 `useNavProgress(route, progress)` 上报才会保活；保活页不卸载、`mountedRef` 保持、局部进度/预览不丢；结束或真正卸载时清除进度；隐藏期间完成页保留到回访一次（上限 6、当前页另计、未回访保留到会话结束，超限 toast 并淘汰最早；隐藏页重新开始任务会移出待回访）；Sidebar 读 `ui.navProgress`，扫描状态由 `useScanStore` 覆盖，不要用渲染闭包写 UI store 其他字段；Tags/Organize/Rules 先置 busy 再 `ensureAiReady`。
- **智能整理 / 批量栏**：`reorderPlanRow` 仅同级同父整块子树移动，`reorderPlanBookmark` 仅同分类；桌面 HTML5 拖拽 + 手柄 Tab/↑↓，触屏/`<640px` 用上下按钮；MIME `application/x-baozi-organize-row / -bookmark`；`BulkBar` inline 贴最后勾选行（`.bulk-bar-inline`/`lastSelectedId`），全部书签虚拟列表锚点离屏或未挂载时回退底部固定 `.bulk-bar` 悬浮栏。
- **CSS / UI 坑**：`.panel { overflow:hidden }` 会压过 `overflow-y-auto`，用 `.panel.overflow-*`；`.input` 在 `@layer components`，紧凑控件 `min-h-9 sm:min-h-[30px] py-1 text-xs`；`.topbar-right flex:1 1 auto` 不收缩；行内禁用按钮样式遵循 `btn-sm`；注意非分层 CSS 优先级；18 页 `max-width:1120px` 居中，断点 640/1024，移动输入 16px，Dialog 最大高 92vh 滚动；禁用「体检/健康度/一键更新」旧文案；`tab-strip` 统一 `TabStrip`；`tn()` 用于单复数；切语言不重挂载 App，含翻译 `useMemo` 依赖 `getLang()`。
- **破坏性操作 / 安全**：确认框 + `snapshotBeforeChange` + `ops` 可撤销 + `audit`；改网址走 `updateBookmarkUrlWithRecord`；撤销/恢复点走 `lib/snapshot-ops.ts`；扫描 Worker 逐跳复检内网/凭据/循环上限；分享码/JSON/HTML 导入白名单 + 上限。
- **权限**：Chromium 必需 `bookmarks/storage/unlimitedStorage/favicon/search/contextMenus`（Firefox 构建移除 `favicon`/`search`）；`history`/`webRequest`/`<all_urls>` 必须 optional；manifest 禁 `key`/`update_url`；contextMenus 仅网页/链接菜单。
- **开发流程 / 测试**：写失败测试（core 纯函数必测）→ 实现 → `npm run verify`（typecheck+test+lint:firefox+bench）→ commit；版本号 `0.0.0` 加功能第二位+1、修 bug 第三位+1，同步 package/manifest/config/lock/CHANGELOG/商店文案/隐私页/`release/privacy-site/index.html`；`src/dev/mockChrome.ts` 仅 DEV 不打包；Edge headless 验证先 `Page.bringToFront` + `Emulation.setFocusEmulationEnabled`，不点文件选择框，确认框拦截取消；`smoke.test.ts` 每次 `npm test` 强制 `NODE_ENV=production` 重建 dist/dist-firefox 并校验产物/`_locales`/无 `jsx-dev-runtime`；`npm run bench` 用 `bench/vitest.config.ts`。
- **已知风险 / 边界**：Toast/确认框/运行中 label 是入队/初始化时字符串快照，切语言后旧文案保留到消失或下次操作；AI/批量写入在真正卸载后可能继续完成但页面不回显（AI 预览不落盘：刷新/关闭/超过待回访上限会丢）；`isSelfWrite` 在写入在途毫秒级内另一页恰好写同值会消费一次（可接受残余）；`web-ext` 13 条 dev audit 告警（生产 0）。设计边界：`editedChanges` 只记手动表单保存（含 AI 改标题应用；AI/批量/规则打标签不写不显示「已编辑」）、触屏上下按钮替代 HTML5 拖拽、保活待回访上限 6、Firefox 字母头像不直连站点 / 无 `chrome.search` 回退设置搜索引擎（默认 Bing）/ 最低 Firefox 142；未做真机验收。

## 文档地图

- 变更历史与流水细节：`../CHANGELOG.md`
- 行为契约：`contracts.md`
- 架构 / 数据流 / 关键决策：`architecture.md`
- 上架文案 / 隐私政策 / 截图：`docs/store/`（Firefox AMO 要点在 `listing.md` 末尾）
- Agent 规则：`../AGENTS.md`
