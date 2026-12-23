# Handoff

> 唯一 handoff：当前状态、未完成、发布清单、已知坑、最近 10 条记录。版本变更归档见 `../CHANGELOG.md`；行为契约见 `contracts.md`；模块/数据流/决策见 `architecture.md`；上架素材见 `docs/store/`。不新增零散 md。

## 当前状态（2026-12-23）

- 版本 `0.14.1`；主仓 `main` 已同步 `origin/main`（最新 `af18117`）；隐私站嵌套仓已同步 `origin/main`（`588bd26`，含 0.14.0/0.14.1 两笔）。
- 验证：`npm test` 39 文件 / 265 项通过；`npm run typecheck`、`npm run build`、`npm run build:firefox`、`npm run bench` 通过；`dist/` 可加载到 Edge 做真机验收（未做手工验收前不打 tag）。
- 包体约 JS 235KB gzip + CSS 11.4KB gzip（预算 < 300KB）；构建产物含 `background.js`、`dashboard.html`、`popup.html` + `popup-*.js`、`_locales/` 四语。
- 四语界面（中/英/西/日，默认跟随浏览器语言，可在设置覆盖）；词典 1390+ 条，manifest 名称/描述/action 标题走 `_locales` 四语。
- 0.14.1 最新完成：
  - 链接检查未选中行右侧固定操作簇：主操作（其实能用/更新）→ 搜索 → 编辑 → 忽略 → 删除（删除最右、确认+恢复点+可撤销），单条处理无需勾选；选中行按钮收起，批量栏已选 1 条显示完整动作、多条只保留批量动作（不含编辑/搜索）；跨分组选中动作对全部选中问题书签生效。
  - 跳出去核对即取消选中：链接检查点击标题外链（左键/中键）、行内或操作栏「搜索」后只取消该条选中（`deselectId`），其他已选保留，该条恢复显示行内按钮。
  - 展开站点不自动勾选；折叠站点清掉该站点内勾选并隐藏批量栏；勾选折叠站点的「全选该网站」或分组「全选」自动展开对应站点；「已编辑的书签」区在页面最底部（扫描/网址优化；重复页本就在底部）。
  - 链接检查/全部书签支持点击行内任意非交互空白区域切换勾选。
  - 改网址后离开问题分组的已编辑书签集中显示在「已编辑的书签 N 条」区域（链接检查/重复书签/网址优化），不消失。
  - 切页不中断任务（路由保活）：`App.tsx` + `lib/keep-alive.ts:syncKeepAlive`，当前页常驻；`ui.navProgress` 有任务的路由切走只 `hidden` 不卸载，任务继续、侧栏进度条继续、返回时进度/预览/结果都在；隐藏期间完成的任务页面保留到访问一次后离开才卸载；无任务页切走照旧卸载；网址优化批量替换/优化也上报进度与 `BatchProgress`（正在更新网址）。
  - 并发防重复：标签 AI/预览/规则按钮在 `busy`/`batch` 中禁用；智能整理 `applyProgress` 期间禁用范围/数量/层级/思考强度/放弃/调整；网址优化 `replaceProgress` 期间禁用优化/全选/单条优化；链接检查批处理期间行内操作按钮禁用并加处理函数 batch 守卫；`BookmarkSearchButton` 支持 disabled。
  - 补齐任务进度上报：网址优化批量优化/替换、链接检查「其实能用」（改走 `runBatch` + `BatchProgress`）、智能整理执行（`applyProgress` + `BatchProgress`）、规则应用/自然语言执行（`applying`）、分享导入（`importing`）均上报侧栏并路由保活；规则/分享执行 catch 提示失败。
  - 智能整理一级分类数量：`organizeDraft.rootCount`（默认 `null` 自动/系统决定最多 6，或用户指定 1–10）；`core/organize.ts:normalizeRootLimit` 与 `buildOrganizePrompt/buildTaxonomyPrompt/buildRefinePrompt` 提示词同步表达，`parseTaxonomy` 按指定值限制一级数（最大 10、总分类 ≤30 不变）；整理页新增下拉「一级分类数量」。
  - AI 标签全量容错：`parseTagResponse` 兼容字符串 index/tags 字符串/`tag` 字段；`generateTags` 每批独立 try/catch + 瞬时失败重试一次，失败/取消保留已生成预览（不再整批丢弃）；预览显示未返回条数与不会发给 AI 的未打数，支持「重试未返回」；生成时提示内网/含凭据跳过数。
  - 左侧导航任务进度条：导航项底部 3px 进度条；扫描运行由扫描 store 驱动（切页保留），其余页面任务用 `lib/nav-progress.ts:useNavProgress` 上报 `ui.navProgress`（批量操作/AI 生成重命名/访问记录/导入恢复/智能整理/规则解析/AI 测试），无总数显示不确定动画，任务结束或真正卸载时清除；切页由路由保活继续执行，回来后进度/预览仍在。
- 0.14.0：设置页搜索引擎支持自定义模板（`{query}`/`%s`，缺占位符自动追加 `q=`，非法/空模板回退 Bing），移除设置项下方说明小字；`meta[urlKey].editedChanges` 记录改动的标题/网址前后值，`BookmarkEditedBox` 在链接检查/重复书签/网址优化/全部书签行内以绿色圆角框显示当前有效改动。
- 0.13.x：问题书签搜索按钮（链接检查/重复/网址优化编辑旁；Bing/Google/百度/DuckDuckGo/自定义；用书签名称搜索、空则回退 URL，新标签页打开）；保存编辑写 `editedAt/editedTitle` 标「已编辑」；扫描页/全部书签批量栏紧贴最后勾选行（`.bulk-bar-inline`）。
- 0.12.0 收口：同步值超 8KB 自动 generation 分片并透明还原（App 同步事件串行 + 分片子键归并）；触屏「移」按钮（Launcher 书签 + 全部书签非根文件夹）；`parseBookmarksHtml` 支持单行多 DT/跨行/单双无引号属性；`TabStrip` + `core/roving.ts` 全站键盘 roving（含引导圆点）；`webRequest` 仅 `main_frame` + 注册回滚 + 60s 过期清理；`tn()` 单复数覆盖 16 个计数模板；manifest `_locales` 四语；AI/Organize/Tags/Rules 卸载 abort、Popup 加载序号防竞态；补单测（background/popup data/worker/scan store/storage/roving），`smoke.test.ts` 每次重建 dist 并校验产物；bench 阈值收紧；顶栏 `.topbar-right flex:1` 修复重叠；`.panel.overflow-*` 显式放行滚动修复变更明细等面板被裁剪。
- 早期版本（0.5–0.11）详见 `CHANGELOG.md` 与 `docs/contracts.md` 测试映射。

## 关键约束与已知坑

- **Storage / sync**：所有写入走 `core/storage.ts` 串行队列；页面更新 meta/settings 用 `updateMeta/updateMetaEntry/updateSettings`（不要用渲染闭包整表写回）；`storage.onChanged` 监听全 `baozi.*` 键。同步大值由 `setSynced` 按 generation 分片（原键存标记），读取必须 `getSynced`；App 同步事件必须串行且把 `.chunk.` 子键归并到基键；`background` 只监听 local settings。
- **meta 键**：统一按 `urlKey` 存（不规范化为 bookmarkId）；忽略书签 `ignored` 必须在所有统计/清理/任务前过滤。编辑标记：`meta[urlKey].editedAt/editedTitle/editedChanges`；圆框用 `visibleEditedChanges` 仅显示当前值仍等于修改后值的字段；不跟踪 tags/note/alias 修改，撤销只隐藏不改写 meta 历史。
- **AI 打标签容错**：`generateTags` 按批 try/catch 且每批最多试 2 次（间隔 1.2s，AbortError 不重试）；`rows` 按 `urlKey` upsert；`tagMissing` 记录未覆盖目标，预览可 append 重试；不能丢弃已成功批次；内网/含凭据通过 `aiEligible` 过滤并单独提示，按钮未打数仍含这些书签。
- **路由保活与任务**：`App.tsx` 用 `lib/keep-alive.ts:syncKeepAlive` 保留当前页 + `ui.navProgress` 有任务的隐藏页 + 刚完成未查看的隐藏页；保活期间页面 `mountedRef` 保持 true，异步任务/局部进度/预览不丢；看过后离开且无任务才卸载触发 abort；新增任务需通过 `useNavProgress(route, progress)` 上报才会被保活。
- **导航任务进度**：页面任务用 `lib/nav-progress.ts:useNavProgress(route, progress)` 登记 `ui.navProgress`（`{done,total}` 或 `busy`），卸载自动清除；扫描运行状态由 Sidebar 直接读 `useScanStore`（切页保留）；不要用渲染闭包写 UI store 的其他字段。
- **批量栏**：`BulkBar` 现在只走 `inline` 模式贴在最后勾选行下方（`.bulk-bar-inline`，`lastSelectedId`）；扫描页折叠站点时清掉该站点勾选并隐藏批量栏（勾选折叠站点全选会自动展开）；全部书签虚拟列表锚点行滚出可视区时批量栏会随行卸载（需滚回）。
- **CSS 层级坑**：非分层自定义 CSS 优先级高于 Tailwind 分层工具类：
  - `.panel { overflow:hidden }` 会压过 `overflow-y-auto`，已用 `.panel.overflow-auto/.overflow-y-auto/.overflow-x-auto` 显式放行；新增限高面板必须验证 computed overflowY。
  - `.input` 基础样式在 `@layer components` 内，新增控件用 Tailwind `w-*/min-h-*/py-*` 控制宽高；紧凑工具栏用 `min-h-9 sm:min-h-[30px] py-1 text-xs` 对齐 `btn-sm`。
  - 顶栏 `.topbar-right` 必须 `flex:1 1 auto`，`.topbar-right > .tab-strip`/`.topbar-tools` 不收缩；`≤1023px` 隐藏 `.topbar-lastscan`/`.topbar-scan-label`；回归桌面 65px、移动两行约 101px。
- **tab 条**：统一用 `components/TabStrip.tsx`（不要裸写 `.tab-strip`）；`tn(n, key, vars)` 用于含单复数模板的计数键（英/西词典 `单数|复数`），不要用 `t()`。
- **界面/UI**：18 页统一 `max-width:1120px` 居中；断点 640/1024；移动输入 16px；Dialog 最大高 92vh 滚动；行内编辑/批量操作遵循现有 `.btn btn-sm`、`.input`、`.badge` 组件；禁用旧文案「体检/健康度/一键更新」，避免「不上送/完全离线」。
- **破坏性操作**：确认框 + `snapshotBeforeChange` + `ops` 可撤销 + `audit`；改网址统一 `updateBookmarkUrlWithRecord`（清旧 urlKey check）；撤销/恢复点走 `lib/snapshot-ops.ts`。
- **安全边界**：`isIntranet` 覆盖内网/尾点/localhost 子域/CGNAT/IPv6/云元数据；AI 无论 privacy 开关都跳过含凭据 URL、自定义接口强制 HTTPS（localhost 例外）；扫描 Worker 逐跳复检重定向；分享码限制输入/解压/条数/字段并丢弃非 http(s)；JSON 合并白名单+校验+恢复点+op+audit；HTML 导入过滤非 http 并复用目录。
- **权限**：必需仅 `bookmarks/storage/unlimitedStorage/favicon/search/contextMenus`；`history`/`webRequest`/`<all_urls>` 只能 optional；manifest 禁 `key`/`update_url`；`contextMenus` 无书签管理器上下文，只做网页/链接菜单（`#/bookmarks?q=`）。
- **问题书签搜索/编辑**：`core/search-engine.ts`（默认 Bing；自定义 `customSearchUrl` 模板 `{query}`/`%s`，缺占位符追加 `q=`，非法/空回退 Bing）；`BookmarkSearchButton` 打开新标签页（`chrome.tabs.create`，页面环境回退 `window.open`）；`core/edited.ts` 维护 `editedChanges`，`BookmarkEditedBox` 展示当前有效改动；自动「其实能用」标记无 HTTP code，跨刷新保留在待确认组。
- **扫描**：结果由 App 全局 effect 写回 meta；扫描起点走 `requestScanPermissions()`；`runToken` 丢弃旧 Worker；空目录删除实时复核；`ignored` 不参与统计/清理。
- **开发流程**：写失败测试（core 纯函数必测）→ 实现 → `npm test` + `typecheck` + `build`（可跑 `build:firefox`/`bench`）→ 独立验证/实测 → commit；一个 commit 只做一件事；版本号 `0.0.0` 加功能第二位 +1、修 bug 第三位 +1，同步 `package.json`/`public/manifest.json`/`src/config.ts`/`CHANGELOG.md`/商店文案/隐私页与 `release/privacy-site/index.html`。
- **测试辅助**：`src/dev/mockChrome.ts` 仅 DEV 生产不打包；Edge headless 验证先用 `Page.bringToFront` + `Emulation.setFocusEmulationEnabled`，不点文件选择框，确认框拦截取消；`npm run bench` 用 `bench/vitest.config.ts`；`smoke.test.ts` 每次 `npm test` 会重建 dist 并断言 `_locales`/popup。

## 未完成（交给下一个 session）

1. **隐私站确认**：`release/privacy-site` 已推送 `588bd26` 到 `origin/main`（含 0.14.0/0.14.1）；验收时确认 https://zxd-explorer.github.io/baozi-privacy/ Pages 已刷新。
2. **用户真机验收（唯一阻塞发版项，勿跳过）**：
   - 扫描权限弹窗与结果、暂停/继续/取消、扫完摘要、按站点分组/跳到分组；
   - 全部书签：筛选/搜索/URL 状态刷新保持、点击行空白选中、行内编辑/移动、批量编辑/移动/标签/规则/删除/取消；
   - 链接检查：未选中行右侧单条操作簇（其实能用/更新、搜索、编辑、忽略、删除）与点击行空白选中；展开不自动勾选、折叠清该站点勾选、全选自动展开；已选 1 条完整动作 / 多条仅批量动作；跨分组批量操作；已编辑书签集中区；
   - 重复书签/网址优化/文件夹（含「移」按钮与合并/清理）、标签、时间线、规则、智能文件夹、总览安全清理与整理度；
   - 路由保活：标签 AI 生成/重命名、智能整理生成/调整、规则解析、批量操作中途切到其他页再回来，任务与预览/进度仍在；完成后从未访问页切走再回来仍结果在；无任务页切走正常卸载；
   - 侧栏任务进度条：扫描运行切页（链接检查）/标签 AI 生成重命名/总览及列表批量操作/时间线读取记录/备份恢复/智能整理/规则解析/AI 测试连接，窄屏侧栏抽屉内显示与动画；
   - 智能整理「一级分类数量」：自动（系统决定，最多 6）/指定 1–10 均生效（提示词与解析上限、预览根分类数）；
   - 导入 HTML（含旧格式单行/单引号）、JSON 合并、恢复点创建/重命名/导出/导入/差异恢复、撤销、离线分享码生成/解析/导入；
   - AI 测试连接（可选 Key）/AI 打标签/改标题/Organize/规则自然语言（可验证卸载不残留异常）；
   - 设置：搜索引擎自定义模板、四语切换、主题、重置；popup 四数字/快捷动作；右键菜单；
   - 顶栏/四语/移动端 320/390/768/1280 版式与滚动面板（恢复点变更明细等）。
3. **正式发版（验收通过后）**：打 `v0.14.1` tag（当前只有 `v0.3.0`/`v0.3.0-rc1`）并提交 Chrome Web Store / Edge 审核；商店后台手动填写隐私政策 URL：https://zxd-explorer.github.io/baozi-privacy/（已写入 `docs/store/partner-center-copy.md`）。
4. **上架素材复核**：`docs/store/screenshots/` 6 张截图与宣传图是较早 UI 版本，0.12–0.14 有顶栏/控件/批量栏变化；正式提交前按最终 UI 重拍（`docs/store/` 已有素材路径，`npm run icons` 可重生成图标）。
5. **Firefox（用户暂停）**：`npm run build:firefox` 已能产出 `dist-firefox/`（含 `_locales`、`browser_specific_settings`）；真机/上架等用户明确确认后再做。
6. **可选后续（未开工）**：云端短码（基于 `BZ1-` 加后端索引/托管）、移动端触屏拖拽替代（当前以按钮操作为主）、更多 AI 周报/主题发现等想法（见 `CHANGELOG`/`architecture` 历史）。
7. **小 backlog（非阻塞）**：Bookmarks 虚拟列表选中锚点滚出后可加悬浮兜底；`editedChanges` 可扩展到 tags/note/alias；自定义搜索模板可加实时校验提示；Firefox/UI 截图回归。

## 发布清单（Edge / Chrome）

### 技术与验证
- [x] `npm test`（39 文件 265 项）、`npm run typecheck`、`npm run build`、`npm run build:firefox`、`npm run bench` 通过
- [x] 历史真实扩展无头冒烟通过（18 页无控制台报错，旧版本验证）；本轮基于 dev mock + Chrome headless 交互验证
- [ ] 0.14.1 真机手工验收（见上方清单；未验收前不要打 tag）
- [x] `src/dev/mockChrome.ts` 不进入生产构建；`manifest.json` 无 `key`/`update_url`，`history`/`webRequest`/`<all_urls>` 为 optional；`_locales/` 四语随产物复制
- [x] 主仓 `main` 已推送至 `af18117`；隐私站已推送至 `588bd26`
- [ ] 验收通过后打 `v0.14.1` tag 并提交商店审核

### 视觉与资产
- [x] 左上角「包子」文字框 `BaoziLogo.tsx`；图标 `npm run icons` 生成并进入 `dist/icons/`
- [ ] 正式提交前按最终 UI 重拍 6 张 1280×800 商店截图与宣传图（路径 `docs/store/`）

### 商店文案与合规
- [x] 商店文案：`docs/store/listing.md`（0.14.1 版本已同步）
- [x] 隐私政策：`docs/store/privacy-policy.md` + `privacy-policy.html`（2026-12-23 / 0.14.1，四语）
- [x] 隐私政策 URL 已填 `docs/store/partner-center-copy.md`：https://zxd-explorer.github.io/baozi-privacy/
- [ ] 商店后台手动填写同一隐私政策 URL 并提交审核

## 最近 10 条记录

0. **0.14.1 链接检查操作流与已编辑展示**：未选中行右侧单条操作簇（其实能用/更新、搜索、编辑、忽略、删除，删除最右）；展开不自动勾选，折叠清该站点勾选，全选/全选该网站自动展开；已选 1 条批量栏完整动作、多条仅批量动作（`core/bulk-actions.ts`）；跳出去核对取消该条选中（`deselectId`）；跨分组批量生效；改网址离开问题组的书签集中显示在最底部「已编辑的书签 N 条」带改动圆角框；左侧导航项任务进度条（扫描全局/批量/AI 生成/读取记录/导入/整理/规则/AI 测试）；AI 全量打标签容错（每批独立失败不丢已生成预览、未返回可重试、内网/凭据跳过提示）；路由保活切页不中断任务（有任务隐藏保留/完成后保留到访问/无任务卸载）；网址优化批量进度；智能整理一级分类数量可指定 1–10 或自动；测试 39 文件 265 项
1. **0.14.0 自定义搜索引擎与已编辑内容圆框**：设置页搜索引擎增加自定义模板（`{query}`/`%s`，非法回退 Bing）并移除说明小字；`core/edited.ts` 合并记录 `editedChanges`；链接检查/重复书签/网址优化/全部书签行内绿色圆角框展示当前有效改动；测试 38 文件 257 项
2. **0.13.1 批量操作栏就近显示**：扫描页/全部书签 BulkBar 改为紧贴最后勾选行下方行内栏（`.bulk-bar-inline`，`lastSelectedId`），折叠网站挂站点面板头下；测试 37 文件 253 项
3. **0.13.0 问题书签搜索与编辑标记**：`core/search-engine.ts`（Bing/Google/百度/DuckDuckGo，默认 Bing）；问题页「编辑」旁「搜索」按钮（名称优先、空回退 URL，新标签页打开）；保存编辑写 `meta[urlKey].editedAt/editedTitle` 标「已编辑」；四语 7 条词典；测试 37 文件 253 项
4. **0.12.0 backlog 收口与交付**：同步存储 8KB 自动 generation 分片 + 回滚/清理 + App 同步事件串行/子键归并；书签/文件夹触屏「移」按钮；HTML 解析支持单行多 DT/跨行/单双无引号属性；TabStrip + roving 全站键盘；webRequest 仅 main_frame + 注册回滚 + 60s 清理；tn 单复数；manifest `_locales` 四语；AI/Organize/Tags/Rules 卸载 abort；Popup 防竞态；补 background/popup/worker/scan store/storage/roving 单测；smoke 每次构建；bench 收紧；顶栏重叠修复；限高面板滚动修复；测试 36 文件 250 项
5. **0.11.1 审计修复**：存储串行写/全键实时同步/加载失败重试；AI 与扫描隐私安全加固；分享码/JSON/HTML 导入白名单与上限；扫描 runToken/落盘/标记持久；空目录删除复核、undo 逆序与新 id 回填、恢复点 check/根 id 匹配；界面 token/对比度/移动抽屉/BulkBar/Toast/四语布局 a11y 修复；测试 30 文件 223 项
6. **0.11.0 UX 阶段 2/3**：B2 URL 筛选状态/面包屑/搜索历史/最近路由；C2 BulkBar；C5 排除域名 + 抽查最久 50；D3 确认框要点/示例/下拉；D4 恢复点重命名/导出导入/差异；E2 扫描 ETA；E3 runBatch 进度取消；A2 整理向导 + A3 理由；C3 右键菜单/popup；C4 行内编辑/批量编辑；F1 整理摘要；F2 空状态动作；测试 29 文件 208 项
7. **0.10.0 阶段 1**：B1 跳转定位高亮；A1 下一步卡；D1 Toast 计时/进度/暂停/undoAll；D2 toast hint；E1 扫描摘要卡；C1 网址批量替换；测试 20 文件 171 项
8. **0.9.0 分享码导入预览**：逐条勾选/新增已存在标记/全选/只选新增、导入位置、同时导入标签；dev 实测 51 条导入
9. **0.8.0 合并页面 + 根目录精简**：导入导出+恢复撤销合并「备份与恢复」`#/transfer`（`#/safety` 映射，18 页）；删 root `index.html`/`scripts/dev.mjs`；bench 配置移入 `bench/vitest.config.ts`；文案统一「备份与恢复」
