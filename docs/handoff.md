# Handoff（回家继续版）

> 唯一 handoff：当前状态、未完成、发布清单、已知坑、最近记录。版本变更见 `../CHANGELOG.md`；行为契约见 `contracts.md`；模块/数据流见 `architecture.md`；上架素材见 `docs/store/`。不新增零散 md。

## 回家先做（5 分钟）

1. **GitHub 状态**：主仓 `main`、tag `v0.14.2` 与 `release/privacy-site`（`61318d5`）均已推送同步，`git status -sb` 无 ahead。
2. **重新加载扩展**：Edge/Chrome 打开扩展管理页 → 重新加载 `dist/`（或重新 `npm run build` 后加载），确认右上角版本 `0.14.2`。
3. **验证标签实时同步**：标签页点「AI 打标签（全部未打）」→ 预览「写入选中标签」；观察：
   - 按钮未打数、侧栏「标签」徽标、分布页「未贴标签 %」、总览「未归类」应立即同步更新；
   - 关闭重开/切换页面后标签仍在（不再出现只打上少量或显示未打）；
   - 内网/含账号密码书签不会发给 AI，预览和 toast 会提示跳过数。
4. **验证拖动排序**：智能整理生成方案后：
   - 左侧大类/子类抓左侧手柄拖动，在目标行上半/下半松手 = 插到前/后；整块（含子类）移动；
   - 右侧当前分类书签拖手柄到目标书签前/后；落点有上下色线；
   - 手机窄屏（<640px）保留悬停 ↑/↓ 按钮兜底；桌面手柄可 Tab 聚焦后按 ↑/↓。
5. 验收并上传商店（见下方清单；`npm run bench` 已通过）。

## 当前状态（2026-12-24）

- 版本 `0.14.2`（tag 已推送，未上架）；测试 41 文件 / 283 项通过；`npm run typecheck`、`npm run build`、`npm run build:firefox`、`npm run bench`、`npm run lint:firefox`（0 errors / 1 依赖 warning）、`npm run package:firefox` 通过；隐私站已推送 0.14.2（含 Firefox 权限说明，线上已确认 0.14.2）；`dist/` 与 `dist-firefox/` 可分别加载到 Edge/Firefox。
- **Firefox 准备已落实**：Firefox 构建 manifest（`background.scripts + type:'module'`、去 `service_worker`、去 Chrome 专用 `favicon` 与 `search` 权限）、`browser-alias.ts`（background/popup/dashboard 全入口 `chrome=browser` Promise 兼容）、background `contextMenus` Promise/回调控件兼容 + `runtime.onStartup` 可选监听、`Favicon` Firefox 字母头像兜底（有意不直连站点）、启动器回车搜网页在无 `chrome.search` 时回退设置中的搜索引擎（默认 Bing）、`requestScanPermissions` 点击回调内同步发起 `permissions.request`、gecko ID `baozi-bookmarks@zxd-explorer.github.io`、`strict_min_version 142.0`（`data_collection_permissions` 自 142 支持，`web-ext lint` 已验证）、`data_collection_permissions { required:['none'], optional:['bookmarksInfo'] }`；`web-ext` 进 devDependencies，新增 `npm run lint:firefox`（0 errors / 1 warning 依赖内 `UNSAFE_VAR_ASSIGNMENT`）与 `npm run package:firefox`（构建 + lint + dist zip + 源码 zip）；Firefox 产物测试纳入 `npm test`（41 文件 283 项）；Firefox 包重建 `release/baozi-bookmarks-0.14.2-firefox.zip`。
- 主仓 `main` 与 tag `v0.14.2` 已推送到 `origin`；隐私站已推 `61318d5`，线上已确认 HTTP 200 / 0.14.2。商店截图/宣传图已按最终深色 UI 重拍；Chrome/Edge 上传包 `release/baozi-bookmarks-0.14.2.zip`、Firefox 包 `release/baozi-bookmarks-0.14.2-firefox.zip` 与源码包 `release/baozi-bookmarks-0.14.2-source.zip` 已由 `npm run package:firefox` / 重建生成（`.gitignore` 忽略，本地文件）。
- CI：`.github/workflows/ci.yml` 在 push main / PR 上执行 `npm ci && npm run verify`；`.pi/` 已忽略；`release/` 仅保留 0.14.2 包。
- 包体约 JS 235KB gzip + CSS 11.4KB gzip（预算 < 300KB）；产物含 `background.js`、`dashboard.html`、`popup.html` + `popup-*.js`、`_locales/` 四语。
- 四语界面（中/英/西/日，默认跟随浏览器语言，可设置覆盖）；词典 1390+ 条；新增词条四语一致。

## 本次已完成（0.14.2：B/C 收口）

- **存储自写回声改待确认队列**：`isSelfWrite` 命中一次消费一条；写入失败撤销登记；`clearAllStored` 清空；跨标签页同值重放不再被 10s 窗口长期误忽略；补 2 组单测。
- **切语言不再整棵重挂载**：`App.tsx` 去掉 `key={lang}`（`useLang` 只同步 `html lang`），Sidebar/CommandPalette/Bookmarks/Organize/Overview/Timeline 的翻译类 `useMemo` 补 `getLang()` 依赖；切语言不中断任务/丢预览；已入队 Toast/确认框字符串快照保留旧语言属既定边界。
- **AI 权限准备阶段保活**：TagsPage（生成/改名）、OrganizePage（生成/调整）、RulesPage（自然语言）先置 busy 再 `ensureAiReady`，权限弹窗期间切页不丢任务，失败/无可发送时复位 busy。
- **保活上限加固**：隐藏页重新开始任务时移出 `keepUntilVisit`，不占待回访上限；补单测。
- **文档与边界收口**：修正 handoff 过期项；批量栏统一为“行内栏 + 锚点离屏回退底部悬浮栏”；contracts/architecture 补齐设计边界与 Firefox 细节；CHANGELOG/版本 0.14.2 同步。

## 本次已完成（0.14.1 累积）

### 链接检查操作流
- 未选中行右侧固定操作簇：主操作（待确认「其实能用」/ 已搬家「更新」）→ 搜索 → 编辑 → 忽略 → 删除（最右，确认+恢复点+可撤销）；单条处理无需勾选；批处理进行中行内按钮禁用并加处理函数 `batch` 守卫。
- 选中行收起行内操作，批量栏贴在最后勾选行下方；已选 1 条显示完整动作，≥2 条只留批量动作（不再显示灰着的编辑/搜索）；`BookmarkSearchButton` 支持 disabled。
- 展开站点不自动勾选；折叠站点清掉该站点勾选并隐藏批量栏；勾选折叠站点的「全选该网站」或分组「全选」自动展开对应站点；点击行内空白选中。
- 点标题外链（左键/中键）、行内/操作栏「搜索」跳出去后只取消该条选中；「已编辑的书签 N 条」放在页面最底部（扫描/网址优化；重复页本就在底部）。

### 侧栏任务进度条 + 路由保活
- `ui.navProgress` + `lib/nav-progress.ts:useNavProgress`：有任务的页面导航项底部显示 3px 进度条（视觉条 `aria-hidden`，按钮内 `sr-only` 播报 done/total 或「进行中」，reduced-motion 关闭动画）；扫描运行直接读扫描 store（任意页面可见）；批量操作、AI 生成/重命名、读取访问记录、导入/恢复、智能整理生成/调整/执行、规则解析/应用/执行、分享导入、AI 测试连接均上报；无总数显示不确定动画。
- `lib/keep-alive.ts:syncKeepAlive` + `App.tsx`：当前页始终挂载；有 `navProgress` 任务的路由切走只 `hidden` 不卸载，任务继续、侧栏进度继续、返回时进度/预览/结果都在；隐藏期间任务完成的页面保留到回来查看一次后离开才卸载；无任务页切走立即卸载。
- 补齐任务进度上报：网址优化批量优化/替换（`BatchProgress`）、链接检查其实能用（改走 `runBatch` + `BatchProgress`）、智能整理执行（`applyProgress` + `BatchProgress`）、规则应用/自然语言执行、分享导入；并加了并发防重复（组织/网址优化/标签/链接检查/规则/分享相关按钮在 busy/batch/applying 中禁用）。

### 智能整理
- 一级分类数量可配置：`organizeDraft.rootCount` 默认 `null`（自动，系统决定，最多 6），可选 1–10；`core/organize.ts:normalizeRootLimit`、`buildOrganizePrompt/buildTaxonomyPrompt/buildRefinePrompt`、`parseTaxonomy` 全链路生效（总分类 ≤30、层级 ≤3 不变）；整理页下拉「一级分类数量」。
- 分类预览拖动排序：
  - 左栏大类/同级子类拖动到目标前/后（`reorderPlanRow`，整块含子树移动；跨层级/父级忽略；`GripVertical` 手柄 + 落点上下色线）；修复 `movePlanRow` 整块交换丢子行的旧 bug；
  - 右栏当前分类书签拖动到目标书签前/后（`reorderPlanBookmark`）；
  - 桌面（≥640px）隐藏上下按钮、显示拖动手柄，手柄可 Tab 聚焦并 ↑/↓ 键盘排序；移动端（<640px）保留上下按钮（HTML5 拖拽不支持触屏）。
- 执行中禁用范围/数量/层级/思考强度/放弃/调整/AI 重生成；`applyProgress` 显示 `BatchProgress`。

### 收尾 backlog（已做）
- 全部书签虚拟列表批量栏兜底：锚点行滚出可视区/未挂载时隐藏行内栏并显示底部固定 `.bulk-bar` 悬浮栏，回视口恢复（scroll + resize + ResizeObserver + 行 DOM 可见性检测）。
- 已编辑记录扩展 `tags/note/alias`：`EditedChanges` 五字段统一 `EditedValues` 对照；全部书签编辑标签、标签页保存备注/别名写入 `editedChanges`；`BookmarkEditedBox` 显示五项并各页面传入当前 tags/note/alias。
- 自定义搜索地址实时校验：`validateCustomSearchUrl`（空/非法/合法），设置页非法红字提示回退 Bing + 空值灰字提示，`aria-invalid`。
- `keepUntilVisit` 完成待回访页上限 6（超限丢最早）；`Transfer` 导入进度 `try/catch/finally` 清理并提前登记进度。
- `npm run bench` 通过（1 文件 1 项）；隐私站确认 HTTP 200 且 0.14.1（0.14.2 已重推）。

### AI 打标签容错 + 实时同步修复
- `generateTags`：每批独立 try/catch，瞬时失败同批最多重试一次（1.2s，AbortError 不重试）；失败/取消保留已生成预览；未返回项显示数量并可「重试未返回」（按 `urlKey` upsert 合并）；内网/含账号密码书签不发送并在生成与预览中提示数量。
- `parseTagResponse` 兼容字符串 index、逗号/顿号分隔 tags 字符串、单个 `tag` 字段；每条最多 5 个标签。
- `applyPreview` 改为在内存累计各 `urlKey` 的 tags（`tagUpdates`），结束后基于最新 `getState().meta` 合并并**单次 `setMeta`** 写入，避免 241 次整表落盘/写入竞争/覆盖期间外部修改；写 tag op 可撤销。
- **实时同步根因修复**：`core/storage.ts` 增加 `isSelfWrite(area,key,value)` 自写回声识别（最近 10s、每键 32 条签名）；`App.tsx` 的 `storage.onChanged` 对 local/sync 均忽略本上下文刚写入的旧快照，跨标签页外部修改仍实时应用。修复连续写 meta（AI 打标签、批量改标签/网址等）时旧 storage 回声把内存 meta 回滚、导致「打完标签仍显示未打/标签丢失」的问题。
- 新增四语词条：进行中、正在标记为能用、拖动调整顺序、还有 N 条 AI 未返回标签、重试未返回、取消保留预览、AI 已生成…、不会发给 AI 的未打数、一级分类数量、自动（系统决定）等。

## 无头浏览器功能验收（模拟真机）

- 方式：Vite Dev（mockChrome 59 条数据）+ 无头 Edge CDP + 注入 AI 假接口（`fetch` mock，不联网），4 个 subagent 并行模拟真实点击/输入/确认流程。
- Suite A：18/18 路由无异常；全部书签筛选/行内编辑/已编辑圆框/虚拟列表悬浮批量栏/批量移动标签删除；书签导航搜索；设置主题/四语/自定义搜索校验；popup 渲染与快捷动作（修复 dev popup 未引入 mockChrome 的 `chrome.runtime.getURL` 异常）。
- Suite B：链接检查统计/单条操作簇/其实能用/忽略/删除确认/多选批量栏/折叠清选/全选展开/外链与搜索取消选中/批量防重复/已编辑底部区（修复：已标「其实能用」再忽略仍留在待确认，`markedItems` 未过滤 `ignored`）；标签 AI 先试/缺项重试/全量/实时未打数/侧栏徽标/分布/总览同步/无回声回滚、AI 改标题（修复：应用后补写 `editedChanges` 显示已编辑圆框）、标签新建/改名/合并/删除/拖拽、备注别名 edited box。
- Suite C：AI 助手测试连接；智能整理一级数量 2/自动、prompt 校验、大类/子类/书签鼠标拖拽与键盘 ↑↓、调整、执行确认移动 59/59；规则启停/复制/拖拽/应用/自然语言/导出；侧栏进度条与路由保活（AI 慢响应时切页任务继续、回访预览在、完成隐藏页回访后卸载）。
- Suite D：重复清理/行内编辑/已编辑区；文件夹空/单条/同类合并/深层移动+进度取消；网址优化全选/优化/编辑/批量替换；时间线读访问记录；备份恢复导出/创建/重命名/删除/恢复/撤销/HTML+JSON 导入；分享码生成解析导入；分布维度视图切换；智能文件夹新建删除。
- 结论：修复后上述全流程 PASS；无未捕获异常（仅 dev 级 favicon 404）。
- 真实 Edge 书签只读实测（2026-12-24）：复制现有 Edge `Default/Bookmarks`（248 条、0 文件夹）到独立临时 profile 并加载 `dist` 扩展（不启动/不改真实 profile、不触发 AI/扫描/写操作）；16/16 项 PASS（总览 248、全部书签搜索/勾选批量栏、书签导航、链接检查空状态、重复/文件夹/标签 248 未打/网址优化/智能整理范围控件/分布/时间线/规则/备份恢复/离线分享生成码/popup 248 统计）；无异常；源 Bookmarks SHA-256 前后一致。

## 关键约束与已知坑

- **Storage / sync**：所有写入走 `core/storage.ts` 串行队列；页面更新 meta/settings 优先 `updateMeta/updateMetaEntry/updateSettings`；`storage.onChanged` 本地/同步回声必须用 `isSelfWrite` 忽略（不能只比较当前状态，否则连续写入会被旧回声回滚）；`isSelfWrite` 为待确认写入队列（写入前登记、命中一次消费一条、失败撤销；10s/32 条仅兜底无事件写入）；同步大值分片读取用 `getSynced`；App 同步事件串行并归并 `.chunk.` 子键。
- **meta 键**：按 `urlKey` 存；`ignored` 在所有统计/清理/任务前过滤；编辑标记 `editedAt/editedTitle/editedChanges`，圆框仅显示当前仍为改动后值的字段（`visibleEditedChanges`）。
- **AI 打标签容错**：`generateTags` 按批 try/catch + 最多试 2 次；`rows` 按 urlKey upsert；`tagMissing` 记录未覆盖目标；内网/含凭据 `aiEligible` 过滤并单独提示；`applyPreview` 单次 `setMeta` 后写 tag op。
- **路由保活与任务**：任一异步任务必须通过 `useNavProgress(route, progress)` 上报才会被保活；保活期间页面不卸载、`mountedRef` 为 true，局部进度/预览不丢；任务结束或真正卸载时 hook 自动清进度；保活隐藏页在用户一直不回访时保留到会话结束（完成为待回访的隐藏页最多 6 个，超限淘汰最早并 toast 提示）。
- **导航任务进度**：Sidebar 读 `ui.navProgress`；扫描运行状态由 `useScanStore` 直接覆盖；`useNavProgress` 只写该字段；不要用渲染闭包写 UI store 其他字段。
- **智能整理拖拽**：`reorderPlanRow` 只允许同级同父；`reorderPlanBookmark` 只允许同一分类内；HTML5 拖拽仅桌面鼠标/键盘，触屏走 `sm:hidden` 上下按钮；拖拽数据 MIME `application/x-baozi-organize-row / -bookmark`。
- **批量栏**：`BulkBar` inline 贴最后勾选行（`.bulk-bar-inline`，`lastSelectedId`）；折叠站点清该站点勾选并隐藏栏；全部书签虚拟列表锚点行滚出可视区或未挂载时隐藏行内栏并回退底部固定 `.bulk-bar` 悬浮栏（scroll + resize + ResizeObserver + 行 DOM 检测），锚点回视口恢复行内栏。
- **CSS 坑**：`.panel { overflow:hidden }` 会压过 `overflow-y-auto`，需 `.panel.overflow-*`；`.input` 在 `@layer components`，紧凑控件用 `min-h-9 sm:min-h-[30px] py-1 text-xs`；顶栏 `.topbar-right flex:1 1 auto` 不收缩；行内操作按钮禁用样式遵循现有 `btn-sm`；注意非分层 CSS 优先级。
- **自写回声边界**：待确认队列一次性消费 + 失败撤销，残余风险仅为“某次写入在途毫秒级内另一标签页恰好写入完全相同值被消费一次”；若浏览器对无变化写入不发 `onChanged`，待确认项在 10s TTL 后释放。
- **界面/UI**：18 页 `max-width:1120px` 居中；断点 640/1024；移动输入 16px；Dialog 最大高 92vh 滚动；禁用「体检/健康度/一键更新」旧文案；`tab-strip` 统一 `TabStrip`；`tn()` 用于单复数模板。
- **破坏性操作**：确认框 + `snapshotBeforeChange` + `ops` 可撤销 + `audit`；改网址走 `updateBookmarkUrlWithRecord`；撤销/恢复点走 `lib/snapshot-ops.ts`。
- **安全边界**：`isIntranet` 覆盖内网/尾点/localhost 子域/CGNAT/IPv6/云元数据；AI 跳过含凭据 URL、自定义接口强制 HTTPS（localhost 例外）；扫描 Worker 逐跳复检；分享码/JSON/HTML 导入白名单+上限。
- **权限**：Chromium 必需仅 `bookmarks/storage/unlimitedStorage/favicon/search/contextMenus`（Firefox 构建移除 `favicon`/`search`）；`history`/`webRequest`/`<all_urls>` 只能 optional；manifest 禁 `key`/`update_url`；contextMenus 仅网页/链接菜单。
- **开发流程**：写失败测试（core 纯函数必测）→ 实现 → `npm test` + `typecheck` + `build`（可加 `build:firefox`/`bench`）→ 独立验证/实测 → commit；版本号 `0.0.0` 加功能第二位+1、修 bug 第三位+1，同步 package/manifest/config/lock/CHANGELOG/商店文案/隐私页与 `release/privacy-site/index.html`。
- **测试辅助**：`src/dev/mockChrome.ts` 仅 DEV 不打包；Edge headless 验证先 `Page.bringToFront` + `Emulation.setFocusEmulationEnabled`，不点文件选择框，确认框拦截取消；`smoke.test.ts` 每次 `npm test` 重建 dist 并校验产物/`_locales`/popup；`npm run bench` 用 `bench/vitest.config.ts`。
- **已知风险/边界**：`web-ext` 传递依赖告警已尝试用 `overrides` 强锁修复版（css-what/domutils/parse5/minimatch）验证：`parse5 8` 使 `addons-linter` 报 `adapter.isTag is not a function`，已回退，需等上游适配；Toast/确认框/运行中 label 是入队/初始化时的字符串快照，切语言后旧文案保留到消失或下次操作；AI/批量写入在真正卸载后可能继续完成但页面不回显（AI 预览不落盘：刷新/关闭/超过待回访上限会丢）；`keepUntilVisit` 未回访页保留到会话结束（上限 6，当前页另计）；`isSelfWrite` 在写入在途毫秒级内另一页恰好写完全相同值会消费一次；`web-ext` devDependency 带 13 条 npm audit 告警（`npm audit --omit=dev` 0 漏洞，仅开发工具链）；未做 Edge/Firefox 真机手工验收。

## 未完成（交给下一个 session）

1. **真机验收（唯一阻塞发版项，勿跳过；Firefox 需在 Firefox 142+ 加载 `dist-firefox` 或安装 AMO 包验证）**：
   - 标签同步：AI 全量/部分打标签 → 观察未打数、分布「未贴标签」、侧栏徽标立即更新；退出重开标签仍在；内网/含账号可跳过提示；重试未返回。
   - 智能整理：一级分类数量自动/1–10；拖动大类/子类/书签排序（含整块子树）、落点线、键盘手柄、移动端上下按钮；执行中禁用与进度。
   - 路由保活：标签 AI 生成、智能整理生成/调整、规则解析/应用、批量操作、网址优化、分享导入执行中切到其他页再回来；任务继续且侧栏进度条持续；完成后回访结果仍在。
   - 侧栏进度条：扫描运行切页、确定/不确定进度、四语/reduced-motion、窄屏抽屉内显示。
   - 链接检查：行内操作簇（其实能用/更新、搜索、编辑、忽略、删除）、批量栏单/多条动作、折叠清选/全选展开、批处理中行内禁用、跳出去取消选中、已编辑书签在底部。
   - 扫描/全部书签/重复/文件夹/网址优化/标签/时间线/规则/智能文件夹/总览安全清理/备份恢复/分享码/设置/popup/右键菜单；四语 320/390/768/1280 版式。
2. **正式发版（验收通过后）**：tag `v0.14.2` 已打并推送，`release/baozi-bookmarks-0.14.2.zip`（Firefox 包 `-firefox.zip` + 源码包 `-source.zip`）已生成；需用你的商店账号在 Chrome Web Store / Edge Partner Center / Firefox AMO 上传包、填隐私政策 URL：https://zxd-explorer.github.io/baozi-privacy/（已写入 `docs/store/partner-center-copy.md`）并提交审核（外部账号步骤无法代做）。
3. **上架素材**：已重拍 6 张 1280×800 深色主题截图与大小宣传图；若正式提交前再改 UI 需同步重拍。
4. **GitHub 说明**：主仓同步以 `git status -sb` 为准；后续再改先 commit 后 `git push origin main`。
5. **隐私站**：`release/privacy-site` 已推 `61318d5`（Firefox 权限说明 + 0.14.2），线上已确认 HTTP 200 / 0.14.2。
6. **Firefox（技术已就绪，唯一剩余为真机/AMO 账号外部步骤）**：`npm run build:firefox` 产出 `dist-firefox/`（`background.scripts`+module、Firefox 142+、无 Chrome `favicon`/`search` 权限、`data_collection_permissions`），`npm run lint:firefox` 0 errors / 1 依赖 warning；`npm run package:firefox` 生成 `release/baozi-bookmarks-0.14.2-firefox.zip` 与源码包 `release/baozi-bookmarks-0.14.2-source.zip`；本地无 Firefox 浏览器，真机（扫描首次授权、webRequest 重定向链、storage.sync/session、右键菜单事件页休眠/重启、图标与搜索回退、版式）与 AMO 上传仍需你在 Firefox 142+ 与 AMO 账号完成。AMO 提交要点见 `docs/store/listing.md` 末尾。
7. **设计边界（非未完成）**：`editedChanges` 只记录手动表单保存（含 AI 改标题应用；AI/批量/规则打标签不写不显示「已编辑」）；移动端触屏用上下按钮替代 HTML5 拖拽；保活待回访页上限 6（当前页另计，未回访保留到会话结束，超限 toast 并释放最早）；AI 预览不落盘（刷新/关闭/淘汰丢失）；Toast/确认框旧语言字符串快照；Firefox 字母头像不直连站点、无 `chrome.search` 时用设置搜索引擎（默认 Bing）、最低 Firefox 142；`web-ext` 仅 devDependency 告警（生产依赖 0）。

## 发布清单（Edge / Chrome）

### 技术与验证
- [x] `npm test`（41 文件 283 项）、`npm run typecheck`、`npm run build`、`npm run build:firefox`、`npm run lint:firefox`（0 errors / 1 依赖 warning）、`npm run package:firefox`、`npm run bench` 通过
- [ ] 0.14.2 真机手工验收（见上）
- [x] `mockChrome` 不进入生产构建；manifest 无 `key`/`update_url`，`_locales/` 四语随产物复制
- [x] 主仓与 `origin/main` 同步（含文档提交）；tag `v0.14.2` 已推；隐私站已推 `61318d5`
- [x] 已打并推送 `v0.14.2` tag，生成 `release/baozi-bookmarks-0.14.2.zip`、`release/baozi-bookmarks-0.14.2-firefox.zip` 与 `release/baozi-bookmarks-0.14.2-source.zip`
- [ ] 商店账号上传 zip、填写隐私 URL 并提交审核（验收后由你操作）

### 视觉与资产
- [x] 左上角「包子」文字框 `BaoziLogo.tsx`；图标 `npm run icons` 生成并进入 `dist/icons/`
- [x] 已按最终 UI 重拍 6 张 1280×800 商店截图与大小宣传图（深色主题，`docs/store/screenshots/` + `promo-marquee-1400x560.png` / `promo-small-440x280.png`）

### 商店文案与合规
- [x] 商店文案：`docs/store/listing.md`（0.14.2 已同步）
- [x] 隐私政策：`docs/store/privacy-policy.md` + `privacy-policy.html`（2026-12-24 / 0.14.2，四语）
- [x] 隐私政策 URL 已填 `docs/store/partner-center-copy.md`
- [x] 隐私站线上内容已确认 HTTP 200 / 0.14.2
- [ ] 商店后台手动填写隐私政策 URL 并提交审核

### Firefox / AMO
- [x] `npm run lint:firefox`（0 errors / 1 依赖 warning）、`npm run package:firefox` 生成 `release/baozi-bookmarks-0.14.2-firefox.zip` 与 `release/baozi-bookmarks-0.14.2-source.zip`
- [ ] AMO 账号上传 Firefox 包与源码包、填写隐私 URL 并提交审核（由你操作）

## 最近 10 条记录

0. **0.14.2 技术债与边界收口（后续维护）**：新增 GitHub Actions CI（`npm run verify`）、`.pi/` 加入 `.gitignore`、清理 release/ 中旧 0.14.1 包、记录 overrides 修复 web-ext 告警的失败尝试；`isSelfWrite` 改待确认队列一次性消费+失败撤销（补测）；去掉 App `key={lang}` 整树重挂载并补翻译类 `useMemo` 的 `getLang()` 依赖；Tags/Organize/Rules 先置 busy 再 `ensureAiReady` 权限阶段也保活；`syncKeepAlive` 隐藏任务移出 `keepUntilVisit`（补测）；handoff 过期项/批量栏矛盾修正；contracts/architecture 补齐设计边界与 Firefox 详情；记录 `web-ext` 13 条 dev 依赖告警（生产 0）；版本 0.14.2 同步 package/manifest/config/lock/商店文案/隐私页/隐私站；测试 41 文件 283 项

1. **0.14.1 收尾 + Firefox 兼容**：Firefox 构建/入口 alias/contextMenus Promise 兼容/favicon 兜底/AMO data_collection_permissions/min Firefox 142/web-ext lint 0 errors/产物校验测试；无头 Edge 四套模拟验收通过并修复 markedItems 忽略过滤、dev popup mockChrome 引入、AI 改标题补写 editedChanges；重建 zip 并同步 tag；保活超限淘汰 toast（四语）；重拍深色 6 图+大小宣传图；创建并推送 `v0.14.1` tag，生成 `release/baozi-bookmarks-0.14.1.zip` 与 `-firefox.zip`；全部书签虚拟列表批量栏滚动兜底悬浮；`editedChanges` 扩展标签/备注/别名与 `BookmarkEditedBox` 五项展示；自定义搜索地址实时校验；`keepUntilVisit` 上限 6；Transfer 导入进度 try/finally；bench 通过；隐私站 200/0.14.1 已确认；智能整理分类/子类/书签鼠标拖动排序（`reorderPlanRow/reorderPlanBookmark`、整块子树移动、移动端上下按钮兜底、键盘 ↑↓）；`movePlanRow` 修复整块交换丢子行；`storage.isSelfWrite` 忽略自写 `storage.onChanged` 回声，修复连续写 meta 标签被旧快照回滚/未打数不同步，`applyPreview` 合并后单次写 meta；链接检查行内操作簇/批量栏单多条/折叠清选/跳出去取消选中/已编辑底部；侧栏任务进度条 + 路由保活（有任务切页不中断、完成后保留到回访）；智能整理一级分类数量自动/1–10；AI 打标签分批容错/重试未返回/解析兼容；并发操作防重复；测试 41 文件 280 项；Firefox 加固：background `onStartup` 可选监听（补测）、`requestScanPermissions` 同步发起授权（补测）、启动器无 `chrome.search` 回退设置搜索引擎（新增 `launcherSearchTarget` + 补测）、Firefox 构建去 `search` 权限、最低版本确认 142（lint 提示 `data_collection_permissions` 自 142 支持）、`browser-alias` 单测、`web-ext` devDependency + `lint:firefox`/`package:firefox` 脚本（含源码包）、AMO 文案/隐私政策补充 Firefox 权限与搜索差异、smoke 测试构建强制 `NODE_ENV=production` 并断言无 `jsx-dev-runtime`
2. **0.14.0 自定义搜索引擎与已编辑内容圆框**：设置页搜索引擎自定义模板（`{query}`/`%s`，非法回退 Bing）；`core/edited.ts` 记录 `editedChanges`；问题页/全部书签行内绿色圆角框；测试 38 文件 257 项
3. **0.13.1 批量操作栏就近显示**：扫描页/全部书签 BulkBar 改为紧贴最后勾选行下方行内栏（`.bulk-bar-inline`，`lastSelectedId`）；测试 37 文件 253 项
4. **0.13.0 问题书签搜索与编辑标记**：`core/search-engine.ts`（Bing/Google/百度/DuckDuckGo/自定义）；问题页「编辑」旁「搜索」；`editedAt/editedTitle`；测试 37 文件 253 项
5. **0.12.0 backlog 收口与交付**：同步存储 8KB 分片+回滚+App 归并；触屏「移」按钮；HTML 导入标签扫描；TabStrip+roving；webRequest main_frame；tn 单复数；manifest `_locales`；卸载 abort；补测试；bench；顶栏/滚动面板修复；测试 36 文件 250 项
6. **0.11.1 审计修复**：存储串行/实时同步/加载重试；安全加固；扫描 runToken；空目录复核/撤销/恢复点；界面 a11y；测试 30 文件 223 项
7. **0.11.0 UX 阶段 2/3**：URL 筛选/面包屑/搜索历史；BulkBar；排除域名+抽查 50；确认框增强；恢复点增强；扫描 ETA；批量取消；整理向导+理由；右键菜单/popup；行内编辑；整理摘要；空状态；测试 29 文件 208 项
8. **0.10.0 阶段 1**：跳转定位；下一步卡；Toast；扫描摘要；网址批量替换；测试 20 文件 171 项
9. **0.9.0 分享码导入预览**：逐条勾选/新增已存在标记/全选/只选新增、导入位置、同时导入标签；测试
