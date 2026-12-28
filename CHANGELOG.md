## 0.16.2

### 0.16.1 后续修复（第三轮）
- **AI 错误识别**：`ai/providers.ts` 用 `AiHttpError` 子类替代前缀字符串判断，修复英文界面下词典大小写差异导致「外部取消与 HTTP 错误同时发生」时 401 被改写成 `AbortError`。
- **HTML 空目录**：`parseBookmarksHtml` 把 `<H3>` 先暂存，只有紧跟 `<DL>` 才当有子项的目录；缺 `<DL>` 的空目录不再把后续兄弟书签吞进去。
- **来源检测统一**：`detectImportSource` 复用 `parseBookmarksHtml` 统计书签/目录/重复（与导入预览同口径，支持单/双/无引号属性与实体），`ADD_DATE` 支持单/双/无引号。
- **变更清单标签数**：`buildChangeListMarkdown` 改为去重标签数（不再累加每条书签的标签数）。
- **标签 12 个上限统一**：`tagBookmarksWithRecord` 改用 `mergeTags`，手动/规则/智能文件夹/文件夹扁平打标签与 AI 路径一致，超限且无变化时不写 affected。
- **重复原因**：`duplicateExplain` 的 `queryOrder` 仅在非跟踪参数集合相同且顺序不同时判定，混合参数集合不再误报。
- **CI 修复**：`package-lock.json` 中 `@humanfs/types` 被 0.16.0 的版本号批量替换误改为 0.16.0（integrity 仍是 0.15.0 的值）导致 CI `npm ci` 校验失败，恢复为 0.15.0（与 `@humanfs/core/node` 依赖一致）。
- 版本 `0.16.2` 同步 package/manifest/config/lock/商店文案/隐私页/隐私站；测试 42 文件 298 项通过。

## 0.16.1

### 0.16.0 回归修复
- **增量索引顺序**：新增 `core/incremental.ts:reorderIndex(index, tree)`，`store.applyBookmarkEvents` 每批事件后按已同步的树重排 `bookmarks`/`folders` 回 DFS 顺序，节点对不上回落全量 `reload`；修复 ≥1k 增量下新建/移动后「全部书签」与文件夹列表顺序、启动器/命令面板搜索结果顺序与浏览器书签树不一致（增量 patch 只改节点内容、不维护数组顺序）；补顺序断言与 create-at-index/同目录重排用例。
- **侧栏角标与网址优化页一致**：`core/url-clean.ts:hasTracking` 改为先截 `#` 再取 `?`、`trim()`、剔除 key 内 TAB/换行、解码 query key（`%5F`/`+`）后再判跟踪参数；仅规范 http(s) 主机名走快路径，非标准写法/非法 URL/IDN/IPv6/含凭据交回 `cleanUrl` 精确判；修复 hash 路由里的 `?utm_*` 多计、百分号编码 key/前导空格/控制字符/畸形 URL 漏计；补对比断言。
- **≥1k 自写新建重复计数**：`core/incremental.ts` 的 `created` 在节节点已存在时幂等返回（索引与树同判）；修复页内新建/导入后已 `reload` 一次、200ms 后迟到 `created` 事件再插一次导致书签总数 +1（真实 Edge 扩展实测 1000 书签下新建书签由 App 实计 1001，修前 1002）。
- **HTML 导出顺序**：`core/importexport.ts:serializeBookmarksHtml(tree)` 改为按 `TreeNode[]` 逐节点输出，保留书签与子文件夹的交错顺序（旧实现按 `index` 先文件夹再书签，导出再导入会改变相对位置）；`Transfer.tsx` 传 `tree`，`fixture.test.ts` 加往返全等断言。
- **顶栏整理度空态**：`TopbarScore` 在空索引时与总览卡片一致显示 `--`（不再显示 100）。
- **四语**：三份词典补 `加载中…`（路由 `lazy` + `Suspense` 占位在英/西/日下不再回退中文）。
- **默认并发收口**：`store/scan.ts` 兜底与 `dev/mockChrome.ts` 并发 4 → 8，与设置默认一致。
- **文档**：`contracts.md`/`architecture.md` 搜索与增量阈值写法对齐代码（`≥5k`/`≥1k`）并补顺序重排说明；`README.md` 旧「>20k 增量/倒排」改为 `≥1k`/`≥5k`；修复 `CHANGELOG.md` 0.16.0 段落在 0.1.0 处重复粘贴、0.15.0 条目被误改为 0.16.0。
- 版本 `0.16.1` 同步 package/manifest/config/lock/商店文案/隐私页/隐私站；测试 42 文件 292 项通过。

## 0.16.0

### 运行时性能与首屏包体
- **侧栏角标**：新增 `core/url-clean.ts:countUrlCleanup`，只扫 query 判跟踪参数不构造 URL；侧栏 `Sidebar` 改用它，5 万条实测 30.6ms → 6.4ms。补 `url.test.ts` 断言。
- **书签变更增量下探**：`INCREMENTAL_INDEX_THRESHOLD` 20k → 1k（实测 1k 增量 0.06ms vs 全量 1.64ms；10k 0.77ms vs 13.4ms）；失败仍回落全量。
- **搜索**：`SEARCH_INDEX_THRESHOLD` 20k → 5k；`site:` 无文本查询走按 host 预分组缓存，5 万条 23ms → 0.11ms。
- **路由分包**：18 页改 `lazy` + `Suspense`，首屏主包 431KB → 93KB（gzip 125KB → 32KB），各页按需加载。
- **统计合并遍历**：`core/overview.ts` 一次遍历同时产出状态计数/重复数/未归类数。
- **扫描默认并发** 4 → 8（上限仍 16）。
- **bench 断言**：加 `countUrlCleanup`、`searchSite` 回归阈值。
- 版本 `0.16.0` 同步 package/manifest/config/lock/商店文案/隐私页/隐私站。

## 0.15.0

### 验收证据基建（发版前闸门）
- **确定性 fixture**：新增 `fixtures/bookmarks-export.html`（Netscape 导出，脱敏合成），覆盖重复/跟踪参数/4 层深目录/空文件夹/内网（IPv4、localhost、IPv6 回环、云元数据）/含凭据/超长网址/非 http 协议/已失效与已搬家/多语言/根级散落。
- **fixture 断言**：`src/core/fixture.test.ts` 锁定解析-序列化往返、重复计数、空文件夹、网址清理、内网与凭据分类、非 http 过滤、重复导入预览全为 existing。
- **人工项台账**：`docs/handoff.md` 增「验收点分拣」表，每条人工项写清谁来点、点什么、看什么。
- 版本 `0.15.0` 同步 package/manifest/config/lock/商店文案/隐私页/隐私站。

## 0.14.3

### 链接检查「其实能用」移出待确认
- **行为修正**：点击「其实能用」后书签不再残留在「需要你确认是否可用」分组与计数中；待确认分组改为仅 `byStatus["needs-review"]`，`problemTotal`、左侧待确认数量、分组标题同步减少。手动的 ok（无 HTTP code）改在页面底部新增的「已标记能用 {v0} 条」区展示，带标题/网址/已编辑圆框与「已标记能用（取消）」按钮，点击可恢复为待确认；`editedOutsideProblems` 排除已标记项避免与「已编辑的书签」重复展示。
- **批量/行内动作收口**：行内待确认行只保留「其实能用」；已选单条的批量栏不再出现不可达的「取消标记」分支（取消统一在底部已标记区）；被标记项从选中/问题集合移除。
- **纯函数与测试**：`core/scan-select.ts:isManualUsableCheck` 抽出手动 ok 判定（ok 且无 HTTP code），ScanPage 复用；补单测（手动 ok vs 扫描 ok vs 待确认 vs 空）；四语新增「已标记能用 {v0} 条」。
- 版本 `0.14.3` 同步 package/manifest/config/lock/商店文案/隐私页/隐私站；测试 41 文件 284 项通过。

## 0.14.2

### 技术债与边界收口（B/C）
- **存储自写回声改待确认队列**：`core/storage.ts` 的 `isSelfWrite` 从 10s 值签名窗口改为每 (area,key) 待确认写入队列，命中一次即消费一条；写入失败撤销登记，`clearAllStored` 清空队列。跨标签页在窗口内重放同值不再被长期误忽略；补一次性消费/同值重放/两次同值写入/失败撤销/TTL 过期单测。
- **语言切换不再整棵重挂载**：`App.tsx` 去掉 `<div key={lang}>`，`useLang` 只同步 `html lang`；含 `t()/tn()` 的 `useMemo` 补 `getLang()` 依赖（Sidebar、CommandPalette、BookmarksPage、OrganizePage、Overview、Timeline）；切语言不再中断进行中任务/丢页面本地状态与预览；已入队 Toast/确认框字符串快照保留旧语言到消失/下次操作为既定边界。
- **AI 权限准备阶段也保活**：TagsPage（生成标签、AI 改名）、OrganizePage（生成/调整方案）、RulesPage（自然语言预览）先置 busy 再 `ensureAiReady`，权限弹窗期间切页也会被路由保活，不会中断任务；权限失败/无可发送书签时复位 busy。
- **保活待回访边界加固**：`syncKeepAlive` 对隐藏中重新开始任务的页面从 `keepUntilVisit` 移除，不再占用待回访上限；补单测。
- **文档收口**：修正 `handoff.md` 过期 hash/日期/tag/隐私站记录与批量栏矛盾（底部 `.bulk-bar` 悬浮兜底已实现）；`contracts.md`/`architecture.md` 统一记录设计边界（手动表单才记 `editedChanges`、触屏上下按钮替代拖拽、保活待回访上限 6 且当前页另计/未回访保留到会话结束、AI 预览不落盘、Firefox 字母头像不直连站点、无 `chrome.search` 回退设置搜索引擎默认 Bing、最低 Firefox 142）；记录 `web-ext` devDependency 13 条 npm audit 告警（生产依赖 0 漏洞）。
- 版本 `0.14.2` 同步 package/manifest/config/lock/商店文案/隐私页/隐私站；测试 41 文件 283 项通过。
- **工具链与维护**：新增 `.github/workflows/ci.yml`（push main / PR 执行 `npm ci && npm run verify`）与 `npm run verify`（typecheck + test + lint:firefox + bench）；`.pi/` 加入 `.gitignore`；清理 `release/` 旧 0.14.1 包；`web-ext` 传递依赖告警尝试用 `overrides` 强锁修复版（css-what 8.1.0 / domutils 4.1.2 / parse5 8.1.1 / minimatch 11.0.23），`parse5 8` 使 `addons-linter` 报 `adapter.isTag is not a function`，已回退并保留 devDependency；隐私站已推 0.14.2 并确认线上 HTTP 200。

## 0.14.1

### 链接检查选中操作统一
- **统一批量操作**：链接检查页选中任意问题书签（打不开/网址已搬家/待确认）后，行内按钮收起，所有操作统一放在橙色分隔线下的操作栏：编辑、搜索（已编辑显示绿色勾）、其实能用/取消标记、更新所选、重新检测、忽略、删除所选、取消选择；各分组与站点选项一致，补上删除所选。
- **行内单条动作**：链接检查未选中行右侧固定位置操作簇：主操作（待确认「其实能用」/ 已搬家「更新」）→ 搜索 → 编辑 → 忽略 → 删除（最右，确认+恢复点+可撤销）；单条处理无需先勾选，选中后该行按钮收起交给批量栏。
- **点哪都能选**：链接检查/全部书签的条目点击行内任意非交互空白区域等同勾选复选框。
- **已编辑书签不消失**：改网址后离开问题分组的书签会集中显示在页面最底部的「已编辑的书签 {v0} 条」区域（链接检查/重复书签/网址优化），带修改后的标题/网址圆角框。
- **跨分组批量生效**：删除/忽略/重新检测/更新/标记能用均对当前选中的全部问题书签生效，不再只处理打不开分组；删除确认/审计/提示改为通用书签文案。
- **展开/折叠与全选**：展开站点只展开、不自动勾选；折叠站点清掉该站点内勾选并隐藏批量栏（不残留不可见选中）；勾选折叠站点的「全选该网站」或分组「全选」自动展开对应站点，批量栏始终贴在可见的选中行下。
- **批量栏按选中数给动作**：已选 1 条显示完整动作（其实能用/取消标记、更新所选、搜索、编辑、重新检测、忽略、删除所选、取消选择）；已选多条只保留批量动作（其实能用、更新所选、重新检测、忽略、删除所选、取消选择），不再出现灰着的「编辑 2」「搜索」；单条动作只移除目标书签的选中，不清空无关已选项。
- **跳出去核对即取消选中**：链接检查页点击条目标题外链（左键/中键）、行内「搜索」或操作栏「搜索」打开新标签页后，只取消该条书签的选中（`core/scan-select.ts:deselectId`），其他已选项保留，回来后该条直接显示行内 其实能用/编辑/搜索 按钮。
- **侧栏任务进度条**：当前有任务执行时对应左侧导航项底部显示 3px 进度条（`ui.navProgress` + `lib/nav-progress.ts:useNavProgress`，视觉条 `aria-hidden` + 按钮内 `sr-only` 进度文本，reduced-motion 关闭动画）；扫描运行由扫描 store 驱动（任意页面可见），批量操作（总览/全部书签/链接检查/重复书签/文件夹/标签）、AI 生成/重命名、读取访问记录、导入/恢复、智能整理、规则解析、AI 测试连接均上报；无总项数显示不确定进度动画，任务结束或真正卸载时清除（切页由路由保活继续）；四语补「进行中」。
- **AI 全量打标签容错**：`generateTags` 每批独立容错并自动重试一次（同批最多试 2 次、瞬时失败间隔 1.2s、AbortError 不重试），失败/取消不再丢弃已生成批次（保留预览），剩余未返回项显示数量并支持「重试未返回」（按 `urlKey` upsert 合并）；`parseTagResponse` 兼容字符串 index、逗号/顿号分隔 tags、单个 `tag` 字段；内网/含账号密码书签不发给 AI 并在生成和预览中提示数量；预览显示「还有 N 条 AI 未返回标签」。
- **切页不中断任务（路由保活）**：`App.tsx` + `lib/keep-alive.ts:syncKeepAlive` 当前页常驻；有 `ui.navProgress` 任务的路由切到其他页只隐藏不卸载，AI 生成/重命名、智能整理、规则解析、批量操作、导入、访问记录等继续执行并保留进度/预览，隐藏期间完成的任务保留到用户回来查看一次后离开才卸载；无任务页面切走仍立即卸载；网址优化批量优化/替换新增进度并上报侧栏。
- **并发操作防重复**：标签 AI/批量预览/规则按钮在 `batch` 或忙碌中禁用；智能整理执行期间禁用范围/一级分类数量/层级/思考强度/放弃/调整；网址优化批量执行期间禁用优化与全选；链接检查批量执行期间禁用行内更新/其实能用/搜索/编辑/忽略/删除并加处理函数守卫（避免重复确认与覆盖进度）。
- **补全任务进度上报**：网址优化批量优化/替换、链接检查「其实能用」、智能整理执行、规则应用/自然语言执行、分享导入均上报 `ui.navProgress`，执行中切页不丢任务/进度（网址优化与智能整理执行显示 `BatchProgress`）。
- **智能整理一级分类数量**：`organizeDraft.rootCount`（默认自动由系统决定，最多 6；可指定 1–10）；`core/organize.ts:normalizeRootLimit`、`buildOrganizePrompt/buildTaxonomyPrompt/buildRefinePrompt` 与 `parseTaxonomy` 同步生效；整理页新增「一级分类数量」下拉；补单测。
- **智能整理拖动排序**：分类大类/同级子类可鼠标拖动手柄到目标前/后（`reorderPlanRow`，整块含子树移动，不同层级/父级忽略）；当前分类书签可拖到目标书签前/后（`reorderPlanBookmark`）；落点显示上/下色线；桌面隐藏上下按钮、移动端（<640px）保留上下按钮兜底；拖动手柄支持 Tab 聚焦 + ↑/↓ 键盘排序；修复 `movePlanRow` 整块交换时多行子树重复/丢行的旧 bug；补单测。
- **标签实时同步修复**：`core/storage.ts` 新增 `isSelfWrite` 自写回声识别（local/sync，10s/每键 32 条签名），`App.tsx` 的 `storage.onChanged` 忽略本上下文刚写入的旧快照，修复连续写 meta（AI 打标签等）时旧 storage 回声回滚内存状态导致「打完标签仍显示未打/标签丢失」；`applyPreview` 改为内存合并全部勾选行后单次 `setMeta` 写入（避免 241 次整表落盘/竞争）；补 storage 单测。
- **收尾 backlog**：全部书签虚拟列表批量栏锚点滚出可视区时回退底部固定悬浮栏；`editedChanges` 扩展 `tags/note/alias` 并在全部书签编辑标签、标签页保存备注/别名时记录，`BookmarkEditedBox` 显示五项；设置页自定义搜索地址实时校验/`aria-invalid` + 空值与非法提示；保活待回访页上限 6；Transfer 导入进度 `try/finally` 清理；`npm run bench` 通过；隐私站确认 HTTP 200 / 0.14.1。
- 新增四语词条：进行中、正在标记为能用、拖动调整顺序、还有 N 条 AI 未返回标签、重试未返回、取消保留预览、AI 已生成…、不会发给 AI 的未打数、一级分类数量、自动（系统决定）等。
- 版本 `0.14.1` 同步 package/manifest/config/lock/商店文案/隐私页；测试 39 文件 272 项通过。
- **Firefox 兼容落实**：新增 `src/browser-alias.ts` 在 background/popup/dashboard 入口把 `chrome` 指向 Firefox Promise `browser`；background `contextMenus.removeAll/create` 兼容 Chrome 回调与 Firefox Promise，不挂起；Firefox 构建改 `background.scripts + type:'module'`、去 Chrome 专用 `favicon` 权限、`Favicon` 在 Firefox 用字母头像兜底、gecko ID `baozi-bookmarks@zxd-explorer.github.io`、`strict_min_version 142.0`、`data_collection_permissions { required:['none'], optional:['bookmarksInfo'] }`；`App` 对 Firefox 不支持的书签事件动态可选注册消除 lint 警告；`npm test` 增加 Firefox 产物 manifest/资源校验（39 文件 274 项）；`web-ext lint` 0 errors；Firefox 包重建 `release/baozi-bookmarks-0.14.1-firefox.zip`。
- **Firefox 兼容加固**：background `runtime.onStartup` 改可选监听（缺失不抛错，补单测）；`requestScanPermissions` 改为点击回调内同步发起 `permissions.request`（Firefox 用户手势要求，补 `permissions.test.ts`）；启动器回车搜网页在无 `chrome.search` 时改用设置中的搜索引擎（`launcherSearchTarget` + 单测）；Firefox 构建移除 Chrome 专用 `search` 权限（`favicon` 同前）；最低版本保留 `142.0`（`web-ext lint` 提示 `data_collection_permissions` 自 Firefox 142 才支持）；新增 `browser-alias.test.ts`；`web-ext` 加入 devDependencies，新增 `lint:firefox` 与 `package:firefox`（构建 + lint + dist zip + 源码 zip）；AMO 文案与隐私政策补充 Firefox 权限/搜索差异；smoke 测试构建强制 `NODE_ENV=production` 并断言产物不含 `jsx-dev-runtime`；测试 41 文件 280 项。
- **无头浏览器验收修复**：链接检查 `markedItems` 过滤 `ignored`（已标能用后再忽略不再残留待确认）；popup dev 入口引入 mockChrome（修复 dev 快捷按钮 `chrome.runtime` 报错）；标签页「AI 改标题」应用后写入 `editedAt/editedTitle/editedChanges`（与手动改标题一致显示已编辑圆框）；四套无头 Edge 模拟用户流程（18 路由、全部书签、链接检查、标签/AI、智能整理拖拽、规则、备份恢复、分享、时间线、设置、popup）修复后全 PASS。
- **保活超限提示与商店素材**：`syncKeepAlive` 超限淘汰待回访页返回 `evicted`，App toast「后台保留页面超过上限…」（四语）；重拍 6 张 1280×800 深色 UI 商店截图与 1400×560/440×280 宣传图；生成 `release/baozi-bookmarks-0.14.1.zip`。
- **无头浏览器功能验收（模拟真机）**：Vite Dev（mockChrome 59 条数据）+ 无头 Edge CDP + 注入 AI 假接口（fetch mock，不联网），4 个 subagent 并行模拟真实点击/输入/确认流程。Suite A：18/18 路由无异常；全部书签筛选/行内编辑/已编辑圆框/虚拟列表悬浮批量栏/批量移动标签删除；书签导航搜索；设置主题/四语/自定义搜索校验；popup 渲染与快捷动作（修复 dev popup 未引入 mockChrome 的 `chrome.runtime.getURL` 异常）。Suite B：链接检查统计/单条操作簇/其实能用/忽略/删除确认/多选批量栏/折叠清选/全选展开/外链与搜索取消选中/批量防重复/已编辑底部区（修复：已标「其实能用」再忽略仍留在待确认，`markedItems` 未过滤 `ignored`）；标签 AI 先试/缺项重试/全量/实时未打数/侧栏徽标/分布/总览同步/无回声回滚、AI 改标题（修复：应用后补写 `editedChanges` 显示已编辑圆框）、标签新建/改名/合并/删除/拖拽、备注别名 edited box。Suite C：AI 助手测试连接；智能整理一级数量 2/自动、prompt 校验、大类/子类/书签鼠标拖拽与键盘 ↑↓、调整、执行确认移动 59/59；规则启停/复制/拖拽/应用/自然语言/导出；侧栏进度条与路由保活（AI 慢响应时切页任务继续、回访预览在、完成隐藏页回访后卸载）。Suite D：重复清理/行内编辑/已编辑区；文件夹空/单条/同类合并/深层移动+进度取消；网址优化全选/优化/编辑/批量替换；时间线读访问记录；备份恢复导出/创建/重命名/删除/恢复/撤销/HTML+JSON 导入；分享码生成解析导入；分布维度视图切换；智能文件夹新建删除。结论：修复后上述全流程 PASS，无未捕获异常（仅 dev 级 favicon 404）。
- **真实 Edge 书签只读实测（2026-12-24）**：复制现有 Edge `Default/Bookmarks`（248 条、0 文件夹）到独立临时 profile 并加载 `dist` 扩展（不启动/不改真实 profile、不触发 AI/扫描/写操作）；16/16 项 PASS（总览 248、全部书签搜索/勾选批量栏、书签导航、链接检查空状态、重复/文件夹/标签 248 未打/网址优化/智能整理范围控件/分布/时间线/规则/备份恢复/离线分享生成码/popup 248 统计）；无异常；源 Bookmarks SHA-256 前后一致。

## 0.14.0

### 自定义搜索引擎与已编辑内容圆框
- **自定义搜索引擎**：设置页搜索引擎增加「自定义」，输入自定义搜索地址（支持 `{query}` / `%s` 占位符，缺占位符自动追加 `q=`，非 http(s) 或留空回退 Bing）；移除设置项下方说明小字；`settings.ui.customSearchUrl` 持久化/同步。
- **已编辑内容圆框**：`meta[urlKey].editedChanges` 记录实际改动的标题/网址及前后值；链接检查、重复书签、网址优化、全部书签的已编辑条目在元信息下方单独显示绿色圆角框（「已编辑 · 标题：… · 网址：…」），只显示当前仍为改动后值的字段，撤销/再改后不再误显。
- **测试**：新增 `edited.test.ts`、扩展 `search-engine.test.ts`（自定义模板/回退）；测试 38 文件 257 项通过；版本 `0.14.0` 同步 package/manifest/config/lock/商店文案/隐私页。

## 0.13.1

### 批量操作栏就近显示
- **就地批量操作**：扫描页与全部书签的 `BulkBar` 从固定底栏改为紧贴最后勾选的条目下方行内显示（`lastSelectedId` 定位，`.bulk-bar-inline`）；扫描页折叠网站时回退挂在该站点面板头下；取消选择后自动清空，鼠标无需移动到屏幕底部。
- 版本 `0.13.1` 同步 package/manifest/config/lock/商店文案/隐私页；测试 37 文件 253 项通过。

## 0.13.0

### 问题书签搜索与编辑标记
- **搜索引擎设置**：新增 `core/search-engine.ts`（Bing / Google / 百度 / DuckDuckGo，默认 Bing；未知值回退 Bing）；`settings.ui.searchEngine` 持久化与同步，`mergeSettings` 规范化；设置页「外观与显示」新增搜索引擎选择与说明。
- **问题书签搜索**：新增 `components/BookmarkSearchButton.tsx`，链接检查（打不开/网址已搬家/待确认）、重复书签、网址优化三类问题书签在「编辑」旁显示「搜索」按钮；点击用书签名称（名称为空回退网址）在新标签页打开配置的搜索引擎（扩展用 `chrome.tabs.create`，回退 `window.open`）。
- **已编辑标记**：上述页面保存书签标题/网址编辑（含扫描页「更新」重定向地址）后记录 `meta[urlKey].editedAt` 与 `editedTitle`；对应条目的搜索按钮显示绿色勾「已编辑」（仍可点击再次搜索）；仅匹配同地址且标题一致的条目，避免同一 URL 的其他重复项被误标；撤销编辑不回滚该历史标记。
- **四语/测试**：新增 7 条四语词条；新增 `search-engine.test.ts`，默认搜索引擎断言更新；测试 37 文件 253 项通过；版本 `0.13.0` 同步 package/manifest/config/lock/商店文案/隐私页。

## 0.12.0

### 收口 backlog 与交付准备
- **同步存储分片**：`core/storage.ts` 同步值超过单键 8KB 配额时自动按 generation 分片写入（原键仅存标记），`getSynced` 透明还原；写入失败回滚新分片、缩小时清理旧分片；`App` 同步监听改用 `getSynced` 还原完整值，分片子键与标记事件都按基键归并、异步事件串行处理避免乱序回写旧值；`setSynced` 防止分片 generation 碰撞，孤立代理项按 JSON 转义字节计数。
- **触屏拖拽替代**：书签导航每个书签增加「移」按钮（选择目标文件夹后移动，可撤销）；全部书签左侧文件夹列表每个非根文件夹增加「移」按钮（排除自身/当前父级/子目录，走确认 + op + audit + 撤销）；拖拽与按钮共用同一移动路径并拦截同父级空操作。
- **HTML 导入健壮性**：`parseBookmarksHtml` 改为标签扫描，支持单行多个 `<DT>`/`<A>`、跨行标签、单引号/无引号属性。
- **tab-strip 键盘可达**：新增 `core/roving.ts` 与 `components/TabStrip.tsx`，全部页面的 tab 条与引导步骤圆点统一 roving tabindex，支持方向键/Home/End 并跳过禁用项。
- **跳转链监听收窄与清理**：`webRequest` 过滤器限定 `main_frame`，监听注册异常回滚已加监听器，超时未完成请求按 60s 清理，`stop` 幂等清理。
- **四语单复数**：`tn()` 接入主要计数文案（16 个模板，覆盖侧栏徽标/批量结果/扫描结果/空文件夹等），英西词典补 `单数|复数` 形式并加校验。
- **manifest 本地化**：新增 `public/_locales/{zh_CN,en,es,ja}/messages.json`，manifest 使用 `default_locale: zh_CN` 与 `__MSG_extName__`/`__MSG_extDescription__`/`__MSG_extActionTitle__`。
- **异步请求卸载清理**：AI 测试连接、Organize 生成/调整、Tags 打标签/改名、Rules 自然语言指令在页面卸载时 abort 并忽略后续状态/提示更新；`ensureAiReady` 权限等待返回后重新检查挂载状态；Popup 异步加载加序号防旧结果覆盖新结果。
- **测试与基准补齐**：新增 storage 分片、roving、background、popup data、scan worker、scan store 单测；`smoke.test.ts` 每次重建 dist 并校验 `_locales`/popup 产物；bench 阈值收紧至当前中位数约 10 倍。
- **顶栏布局修复**：`.topbar-right` 改 `flex:1 1 auto` 占满剩余宽度，主题 tab-strip 与工具组不收缩（`flex:0 0 auto`），`≤1023px` 隐藏上次扫描与扫描按钮文字；桌面顶栏恢复 65px、移动端两行约 101px，搜索框不再压住「开始扫描」、主题按钮不再折行；四语 × 320–1440 宽验证无顶栏重叠/主题折行/页面横向溢出。
- **滚动面板修复**：`.panel { overflow:hidden }` 为非分层自定义 CSS，覆盖了 Tailwind 分层 `overflow-y-auto/overflow-auto`，导致恢复点「变更明细」、可撤销记录、分享导入预览、网址优化计划、整理预览/确认框示例等限高面板被裁切无法滚动；新增 `.panel.overflow-auto/.overflow-y-auto/.overflow-x-auto` 显式放行滚动，四语与 390px 移动端验证恢复点展开后滚动正常，全部渲染页面无复合面板被错误裁剪。
- **页面控件与布局对齐（依据 999 UI skills）**：`.input` 基础样式迁入 `@layer components`，修复非分层规则压过 Tailwind 宽度/最小高度/内边距工具类的问题；全部书签筛选条恢复单行对齐（搜索框弹性填满、三个下拉固定宽、清除按钮与控件同高）；智能文件夹工具栏、整理页 AI 调整行、标签备注行的紧凑输入框与按钮统一 30px（移动 36px）；文件夹页「深层书签/同类合并」卡片取消拉伸避免巨大空白；设置页分区间距与全站统一；四语 18 页多宽度复核无溢出/错位。
- **仓库清理**：删除 4 个未跟踪遗留旧文件（`index.html`、`scripts/dev.mjs`、`SafetyPage.tsx`、`vitest.bench.config.ts`）。
- 版本号 `0.12.0` 同步 package/manifest/config/lock/商店文案/隐私页；测试 36 文件 250 项通过。

## 0.11.1

### 稳定性、安全与体验修复
- **存储与实时同步**：`core/storage.ts` 按 key/scope 串行化写入，避免并发读改写乱序覆盖；`setStored/setSynced` 返回成功状态并显示同步配额失败提示；`store/app.ts` 启动加载失败保持未加载态且 `reload` 重试走完整加载，同步加载结果/关闭同步时回写本地；新增 `updateMeta/updateSettings` 原子更新并替换页面渲染闭包整表写回；`App` 通过 `chrome.storage.onChanged` 同步 local+sync 的 settings/meta/ops/audit/rules/smartFolders/snapshots，跨标签页/弹窗实时刷新。
- **隐私与安全**：`isIntranet` 补齐 `169.254/16`、`0.0.0.0/8`、`100.64/10`、链路本地/云元数据、IPv6、`localhost.`/`.localhost`/尾点；AI 侧无论隐私开关始终跳过含凭据 URL；自定义 AI 接口强制 HTTPS（本机 localhost 例外）；扫描 Worker 改为逐跳手动跟随重定向并每跳复核内网/凭据/循环；分享码增加输入长度/解压字节/条数/字段长度上限，解析保留配对括号 URL 并过滤非 http(s)；JSON 合并只白名单合并标签/备注/别名并校验版本/校验和，走确认+恢复点+op+audit；HTML 导入过滤非 http(s)、复用既有子目录、逐项容错并记录成功项；下载延迟 revoke。
- **书签整理正确性**：扫描新增 runToken 防止并发 Worker 串写、记录开始时 `urlKey` 映射、落盘成功后 acknowledge、暂停恢复按已完成结果计数；手动标记「其实能用」由 meta 推导跨刷新保留；空目录删除前实时复核确为空；批量移动/删除逐项记录成功项；撤销支持逆序 tag/meta、备注/别名恢复、删除恢复后 bookmark/folder id 回填；恢复点 `check` 按 `checkedAt` 取新、根目录按 id 优先匹配；`pendingFilter` 消费后清空；Organize「让 AI 调整」只发路径/数量并在本地映射新分类；`planUrlCleanup` 排除 ignored；备注/别名保存记 op+audit+撤销；组织清理空目录补确认/恢复点；命令面板空输入不再混入书签。
- **界面/可访问性**：统一设计 token、断点与对比度/label/输入控件；移动端抽屉补遮罩/ESC/inert/焦点陷阱/滚动锁；BulkBar 改固定底栏并按高度避让 Toast 与页面留白；Toast/Progress/Batch/Scan/Popup 补 aria-live/progressbar；PageHeader/Share 下拉/Transfer 长按钮与差异格/Tags 长标签及移动端吸顶/Organize 根分类操作/Bookmarks 筛选栏与标签搜索键盘可达性修复；触屏合并标签按钮；iOS 输入字号 16px；弹窗统一滚动上限；Onboarding 取消自动聚焦滚动。
- **i18n/文档/工程**：补齐 50+ 动态与新增四语词条（含快照 summary/JSON 导入/AI 接口校验/UI 标签），修复日语残留中文与 Tags 拆分键译文；版本号 `0.11.1` 同步 package/manifest/config/lock/商店与隐私文案；`package.json` 补 Node engines；移除死代码 `applyTags` 与死 CSS `.mini-steps`；新增安全/分享码/撤销/恢复点/整理/URL 过滤测试，共 30 文件 223 项。

## 0.11.0

### 新功能（UX 规格阶段 2 + 阶段 3）
- **B2 筛选状态进 URL**：新增 `core/bookmark-query.ts`（`parseBookmarkQuery` / `buildBookmarkHash`）与 `core/hash.ts`；全部书签页挂载读取文件夹/搜索/域名/标签/状态，变更用 `history.replaceState` 写回 `#/bookmarks?...`，前进后退与刷新保持状态，支持 `focus=<bookmarkId>`
- **C2 统一批量悬浮栏**：新增 `components/BulkBar.tsx` 与 `core/bulk-actions.ts`；全部书签页与链接检查页接入，按选中分组显示删除/重扫/忽略/更新/编辑，无选中不渲染；全部书签批量编辑弹窗提供批量打标签与跳转批量替换网址
- **C5 抽查最久未查 + 排除域名**：新增 `core/scan-select.ts`；设置页扫描区新增排除域名（一行一个，自动去重规范化）；链接检查页新增「抽查最久没查的 50 条」，全量扫描与抽查均跳过排除域名（含子域）并提示跳过域名数
- **D3 确认框信息增强**：`askConfirm` 支持 `bullets / sample / select`；ConfirmDialog 渲染要点、前 3 条示例与可选下拉；接入文件夹批量收起目标根目录选择、同类文件夹合并、重复清理、扫描删除/更新、安全清理、批量替换网址
- **D4 恢复点增强**：`core/snapshots.ts` 新增重命名/导出/导入校验与恢复前差异 `diffSnapshot`；备份与恢复页支持导入/导出/行内重命名恢复点，恢复确认显示当前与快照数量、将新增/删除/修改条数与元数据变化，超 10 份自动截断并提示
- **E2 扫描剩余时间**：新增 `core/scan-eta.ts`；扫描 store 记录开始时间与累计耗时（暂停不清零），扫描进度卡显示预计剩余时间
- **E3 批量任务进度与取消**：新增 `dashboard/lib/batch.ts`（`runBatch`，100ms 节流、可取消、保留已处理结果）与 `BatchProgress`；全部书签、链接检查、重复书签、文件夹、标签页、总览安全清理的批量循环接入进度与取消，取消后已处理项仍记 op 可撤销
- **A2 整理向导**：`core/tasks.ts` 新增 `buildCleanupSteps`（扫描/重复/文件夹/顶层收起/深层扁平/打标签 6 步，含完成态与理由）；总览以向导列表替换 mini-steps，可内联处理重复/空文件夹/顶层收起，其余跳转并带焦点
- **A3 建议理由**：下一步与整理向导理由均改为说明「为什么 + 不做的后果」，确认框补影响说明
- **B3 面包屑 + 返回上一级 + 搜索历史**：全部书签选中文件夹显示面包屑与返回上一级；搜索提交写入 `settings.ui.recentSearches`（去重最多 10），搜索框下拉提供最近 6 条
- **B4 命令面板最近项**：`settings.ui.recentRoutes`（最多 5），路由切换自动记录；空输入时先列「最近」再列全部页面
- **C3 右键菜单 + 图标弹窗**：manifest 新增 `contextMenus` 权限、`action.default_popup: popup.html`；background 注册网页/链接右键菜单「在包子书签整理中查找当前页面 / 此链接」（Chromium 不支持书签管理器右键上下文，按网址搜索 `#/bookmarks?q=<url>`），用 `storage.session` 记录仪表盘 tabId 聚焦/打开；新增 `popup.html` + `src/popup/` 轻量弹窗（失效/重复/空文件夹/顶层超标四数字、打开整理/开始扫描/创建恢复点，遵守 sync 设置/meta），构建产出 `popup.html` 与 `popup-*.js`
- **C4 统一行内编辑与批量编辑**：重复书签页与网址优化页每条支持行内编辑标题/网址（校验 http(s)、清旧检查结果、op + audit），全部书签页批量编辑入口支持批量标签与批量替换网址
- **F1 本次整理摘要**：新增 `core/run-summary.ts` 与 `ui.lastRun`；安全清理后展示本次清理/更新/空文件夹/整理度变化，可导出报告或关闭摘要
- **F2 空状态下一步**：`EmptyState` 支持操作按钮，接入扫描、重复、文件夹、标签、时间线、全部书签、网址优化与恢复点空状态
- 新增测试：`bookmark-query`、`hash`、`recent`、`bulk-actions`、`scan-select`、`scan-eta`、`run-summary`、`snapshots`、`batch` 及 next-step/ui/app 补充（29 文件 208 项）；同步四语词典、权限说明与隐私政策

# Changelog

## 0.10.0

### 新功能（阶段 1）
- **B1 跳转定位 + 一次性高亮**：`ui.ts` 新增 `FocusTarget`（scan-group / bookmark / folder / dup-group）与 `focus` 状态；扫描页自动展开目标分组并滚动、全部书签页定位到虚拟行、文件夹页定位批量收起/目录行、重复页定位分组；`.row-highlight` 1.2s 淡出，reduced-motion 下改静态描边
- **A1 总览「下一步」行动卡**：新增 `core/next-step.ts`（`pickNextStep` 固定优先级：扫描 → 打不开 → 搬家 → 重复 → 文件夹 → 顶层收起 → 深层扁平 → 未归类 → 待确认 → null）；总览顶部显示数量 + 理由 + 主按钮（开始扫描 / 批量收起 / 去处理）；全清空显示已整理干净 + 导出报告；扫描启动逻辑抽为 `lib/scan-start.ts` 与顶栏共用
- **D1 撤销 toast 完整化**：计时移到 `Toast.tsx`（挂载计时、悬停/聚焦暂停）；有操作按钮 8s、普通 3.2s（`toastDuration`）；操作 toast 底部进度条（reduced-motion 关闭动画）；新增 `lib/undo-many.ts`（`undoAll` 逆序撤销，失败汇总）；补齐 Folders 收起/合并/扁平、Overview 安全清理、BookmarksPage 移动/删除/打标签、Timeline、SmartFolders、TagsPage 批量、SharePage 导入的撤销入口
- **D2「已自动备份」可见反馈**：`ToastItem.hint` + 第二行绿色提示「已自动创建恢复点，可在『备份与恢复』还原」，用于批量删除/合并/收起/清理/导入/替换等 toast
- **E1 扫描完成摘要 + 一键处理**：`store/scan.ts` 记录扫描前状态与最近一次 `lastDiff/lastDiffIds`；新增 `core/scan-diff.ts`（新增失效/搬家/待确认/已恢复）；扫描页摘要卡显示数量并提供「删除 N 条打不开 / 更新 N 条搬家 / 忽略 N 条待确认 / 查看详情」
- **C1 批量替换 / 迁移 URL**：新增 `core/url-replace.ts`（前缀替换 / 域名替换含子域选项，保留路径查询锚点，跳过已忽略与无效/未变化）；网址优化页新增「把旧地址改成新地址」区块（实时预览影响条数 + 前 20 条对照）；`lib/ops.ts` 抽出 `clearCheckForUrlChange` / `updateBookmarkUrlWithRecord`，ScanPage 改为复用；批量替换走恢复点 + 逐条 op + meta 清理 + audit + toast 撤销
- 新增测试：`next-step`、`scan-diff`、`url-replace`、`undo-many` 及 `ui`/`ops` 补充（共 20 文件 171 项）

## 0.9.0

### 新功能
- **分享码导入前预览与选择**：解析后展示条目清单（标题 / 网址 / 标签、新增或已存在标记，最多显示前 200 条并提示总数），逐条勾选，默认勾选新增项；提供全选 / 只选新增 / 取消全选；显示已选条数（新增 / 已存在）
- **导入位置可选**：默认「新建文件夹『导入的书签』」，也可从下拉选择任意现有文件夹；确认框显示目标位置
- **导入选项**：新增「同时导入标签」开关（默认开，关闭则不写标签）；不再强制「只导入没有的」——由勾选控制
- 新增 10 条四语词条

## 0.8.0

### 调整
- **合并页面**：「导入导出」与「恢复与撤销」合并为「备份与恢复」单页（路由 `#/transfer`，旧 `#/safety` 自动映射），导航 19 → 18 页；页面改为两列紧凑布局：导入 / 导出与差异预览一行，恢复点 / 可撤销记录一行（各自 `max-h-72` 滚动），导出按钮两列排布、差异预览 9 格改 3 列小卡，整页高度约 800px（原两页合计 >1500px）
- **根目录精简**：删除 `index.html`（dev 根路径由 vite 中间件重写到 `dashboard.html`）；删除 `scripts/dev.mjs`（`npm run dev` 直接用 `vite`）；`vitest.bench.config.ts` 移入 `bench/vitest.config.ts`；根目录从 16 项减到 13 项
- 文案与词条：「恢复与撤销」统一改为「备份与恢复」（四语词典同步）；新增「备份与恢复」「导入导出、差异预览、恢复点与撤销」词条；`parseRoute` 兼容旧 `#/safety`（含单测）

## 0.7.0

### 新功能
- **离线分享支持范围选择 + 三种输出**：离线分享页顶部新增「分享范围」下拉（全部书签 / 某个文件夹含子文件夹 / 某个标签），显示「本范围共 N 条」与跳过统计；同一范围可生成分享码（`BZ1-`）、复制纯文本清单（每行「标题 网址」）、导出书签文件（`.html`，可被导入导出页或浏览器导入）
- `core/share-code.ts`：`collectShareItems(index, meta, scope)` 支持 `ShareScope`（all / folder / tag）；新增 `buildShareText` / `parseShareText`（宽松解析：项目符号、裸网址、尾部标点、去重）/ `decodeShareInput`（`BZ1-` 码或纯文本清单自动识别）；导入框同时接受分享码与文本清单；新增 12 条四语词条
- 新增测试：按文件夹/标签过滤、文本清单往返与宽松解析、`decodeShareInput` 识别

## 0.6.4

### 修复
- **总览整理度卡片多语言挤爆**：扣分统计行（失效/重复/空文件夹/未归类）去掉固定分隔符，`.stat-tile .footer` 允许换行（西语/英语长标签不再把「Empty folders 0」挤成竖排）；「当前没有需要处理的书签」横幅统计行同样改为可换行；链接检查设置摘要行改为可换行

## 0.6.3

### 修复
- **引导弹窗适配多语言**：概览示意卡统计胶囊改 flex 换行（西语「Inválido 1 / Duplicados 2 / Normal 48」不再被裁切）；示意卡头部允许换行（长标题不再省略）；欢迎页浮动标签改到顶部/底部两端且允许折行（不再压住 logo）；弹窗内容超过视口高度时可滚动（`max-height: 92vh`）；≤700px 移动端隐藏装饰浮动标签、示意区 200px

## 0.6.2

### 修复
- **离线分享页布局**：生成区与导入区拆成两个带小标题的块（「分享给别人」/「导入别人的分享码」）并加大间距；生成码文本框高度 96→160px（`!min-h-40`，覆盖 `.input` 的 min-height）、导入文本框 128px（`!min-h-32`）、长码自动换行；新增 2 条四语词条

## 0.6.1

### 修复与调整
- **离线分享码独立成页**：从导入导出页拆出为「离线分享」独立页面（工具组，路由 `#/share`，`SharePage.tsx`），导航 18 → 19 页
- **链接检查更新后仍留在列表**：更新/编辑网址后清理旧 `urlKey` 的检查结果（跳转更新给新 key 写 ok，手动改地址清空），并记 `meta` op 可撤销
- **链接检查行内编辑**：每个问题书签加「编辑」（改标题/网址，校验 http(s)），保存写 update op + audit
- **创建恢复点入口**：导入导出页页头新增「创建恢复点」按钮（与恢复与撤销页共用 `takeSnapshotNow`）
- **多语言显示**：顶栏 `Ctrl K` 不换行；链接检查左侧跳转列加宽且不截断；恢复点日期行可换行；全部书签表格列宽调整（标题列更宽）；文件夹移动提示加 title；快照 summary/changes 存源 key、显示时翻译（中文界面不再出现英文快照描述）；英文/西语/日语搜索占位与「上次扫描」文案缩短避免截断
- **dev mock**：`mockChrome` 书签事件补传参数，修复 dev 下更新/新建书签触发 `onChanged` 报错

## 0.6.0

### 新功能
- **离线分享码（MVP）**：导入导出页新增「离线分享码」区。`src/core/share-code.ts`：`collectShareItems` 收集 `{title,url,tags}`（跳过已忽略、内网地址、含凭据链接，去掉跟踪参数，按 `urlKey` 合并重复并合并标签）；`encodeShareCode` 输出 `BZ1-z<base64url>`（`CompressionStream('deflate-raw')`，无该 API 时退化为 `BZ1-r<base64url>`）；`decodeShareCode` 校验前缀/版本/结构、丢弃非 http(s) 地址。100 条约 1KB 码长（实测 1029 字符）。导入前可解析预览（总数/已存在/新增，可「只导入没有的」），确认后建恢复点 + import op + 标签 tag op + audit，可撤销；纯本地不上传。
- 新增 `src/core/share-code.test.ts`；i18n 新增 14 条（中/英/西/日）。
- 版本号 0.6.0 同步 `package.json`、`public/manifest.json`、`src/config.ts`、`docs/store/` 文案与隐私页版本 chip。

## 0.5.2

### Bug 修复
- **书签状态筛选**：`BookmarksPage` 改用稳定筛选码 + `core/bookmarks-view.ts` 的 `matchesStatusFilter`，非中文界面不再失效
- **使用指南 / 引导 / AI 服务商 / 时间线国际修复**：GuidePage 的步骤与 FAQ 走 `t()`；AI 预设名称补齐三语词典并走 `t()`；时间线月份标题改用 `Intl.DateTimeFormat(localeTag())`；Onboarding 步骤 aria-label、变更清单 `(无标题)`、报告书签模板走 i18n；组织整理「其他」兜底标记按当前语言判断
- **ignored 一致性**：重复分组/重复计数/任务统计/报告/安全清理全部排除 `ignored` 书签；扫描忽略与设置页取消忽略写 `meta` op + audit 可撤销；`undoRecord` meta 分支支持 ignored 与 check
- **后台扫描结果**：完成结果改由 App 全局 effect 写回 meta，ScanPage 未挂载或从顶栏重新开扫不会丢结果
- **选择态**：全部书签切换文件夹/搜索/域名/标签/状态筛选时清空已选与单条移动面板
- **重复书签**：单组与一键清理都把同组最长标题应用到保留项，toast 撤销按逆序同时撤销删除与改名
- **导入撤销**：import op 记录新建目录（含新建根目录），撤销时删书签并逆序删新建文件夹；`summarizeChanges` 导入计数只算书签
- **标签**：标签改名/删除/合并的 tag op 记录 customTags 前后值并按当前值校验后撤销；AI 打标签预览写入生成可撤销 tag op
- **AI**：切换服务商预设清空旧 API Key；提示词构造器对初始内网 URL 不再回落到 `redactUrl`
- **规则**：自然语言指令保存为规则时同时保留 site+text 条件，遇到 folder/tag/is 明确拒绝；导入规则经 `sanitizeRules` 校验裁剪
- **恢复点**：`restoreSnapshot` 改为按 id 校准当前书签树（保留仍存在节点的 id/dateAdded，仅重建缺失节点），并清理快照外节点
- **重定向链**：同一 requestId 重入不覆盖原始链，`onBeforeRedirect` 时即写入链避免与 Worker 结果竞态；`parseTaxonomy` 强制总分类数 ≤30
- **同步**：首次开启多设备同步时把当前本地 meta/rules/smartFolders/settings 上传 sync，避免旧同步数据覆盖本地

### 测试与文档
- 新增 `store/app.test.ts`、`lib/ops.test.ts`、`lib/snapshot-ops.test.ts`、`lib/redirect-chain.test.ts`；扩展 core/features/parity/organize/i18n 单测；15 文件 134 项通过
- 包体 JS 约 182.75KB gzip + CSS 约 10.46KB gzip；同步 contracts/architecture/handoff

## 0.5.1

### 修复与优化（移动端优先，桌面不变）
- 顶栏移动端改两行 grid 布局（高度约 143→101px；桌面保持 65px）：第一行汉堡 + 整理度/开始扫描/主题，第二行搜索框占满宽度；移动端隐藏重复的上次扫描文字（桌面保留），≤380px 隐藏整理度文字只留数字
- 移动端 `page-actions` 占满一行并均分按钮；`Section` 标题与操作区可折行（修复扫描分组按钮把标题挤压成竖条的问题）
- 修复重复书签卡片头「优化建议」徽标与删除按钮重叠；移动端删除按钮独占一行、徽标可换行；条目 URL/目录/时间改为可折行（`.meta-wrap`）
- 修复恢复与撤销移动端快照书签数被截断；文本列可换行，操作按钮不缩
- 移动端卡片内边距/卡片间距收紧；扫描统计 5 项时末项跨两列；tab 按钮与侧栏底部按钮移动端触控高度加大；引导弹窗/命令面板/确认框移动端无溢出
- 代码整理：`Section` 操作区结构、`Guide.tsx` 与 `App.tsx` 顶栏语义化分组；CSS 移动端断点集中，桌面样式零改动

## 0.5.0

### 新增
- 侧栏徽标增加 `title` / `aria-label` 描述（失效链接、重复书签、待整理文件夹、未归类书签、可优化网址、书签总数）
- >20k 书签变更增量索引：书签事件 200ms 防抖后增量更新索引与树（`core/incremental.ts`），单事件失败自动回落全量重建
- 搜索增强：标题拼音首字母匹配（如 `bzsqzl` → 包子书签整理，`Intl.Collator` 无词库依赖）；>20k 书签使用字符倒排索引缩小候选后校验（`core/search.ts`）
- 失效链接扫描支持 optional `webRequest` 捕获真实跳转链（`core/redirects.ts` + `lib/redirect-chain.ts`），结果保存 `check.redirectChain` 并在链接检查列表展示；不授权也能扫描
- 导入导出新增「AI 上下文包」Markdown / JSON 导出（`core/ai-context.ts`）：按 `urlKey` 去重合并标签、保留更长标题、去掉跟踪参数、跳过 ignored / 内网 / 含凭据 URL，输出摘要与按目录分组
- 移动端走查修复：390px 下 18 个页面无横向溢出；tab 条单行横向滚动不折行；<768px 隐藏顶栏 `Ctrl K`；全部书签目录区移动端限高 38vh；小屏 tab 按钮更紧凑
- 商店文案：隐私政策 URL 写入 `docs/store/partner-center-copy.md`；多语言/版本号同步

### 测试与文档
- 新增 `incremental.test.ts`、`search-index.test.ts`、`ai-context.test.ts`，扩展 `core.test.ts` 拼音匹配、`url.test.ts` 跳转链规范化、`smoke.test.ts` manifest 可选权限检查；11 文件 115 项通过
- 同步 `docs/contracts.md`、`docs/architecture.md`、`docs/handoff.md`、`README.md`、`AGENTS.md`

## 0.4.0

### 新增
- 界面多语言：中文 / 英文 / 西班牙语 / 日语（`src/core/i18n.ts` + 三语词典 1090 条）；默认跟随浏览器语言，设置页「界面语言」可覆盖；日期/数字随语言本地化

## 0.3.0 — 已发布 RC1

### 功能
- 总览：整理度评分与扣分说明、待处理项、书签栏顶层状态、未扫描进度、安全清理
- 链接检查（原「失效链接」）：Worker 并发扫描、实时统计与列表更新、按网站分组默认折叠 + 全选该网站、左侧竖向跳转导航、暂停/续扫、断点恢复、批量删除/更新/忽略/重新检测；「其实能用」标绿可取消并回原位
- 重复书签：URL 规范化分组、保留规则/理由、单组删除、一键清理全部重复（自动恢复点 + 可撤销），优化建议用醒目胶囊展示
- 全部书签：支持新建书签（标题/网址/文件夹，create op 可撤销）；点击标题打开，不单独放打开按钮；左文件夹/右列表等高对齐
- 文件夹：空文件夹清理、单条书签文件夹合并、同类文件夹合并、层级太深书签移到最外层并记标签、书签栏顶层收起
- 标签：AI 打标签（OpenAI 兼容 BYOK，不再使用预设分类）、AI 改标题、按规则打标签、新建/改名/删除标签（可撤销）、拖动标签到书签/书签到标签打标签、标签互拖合并（可改合并名）、页面向下滚动时全部标签卡片自动吸顶并慢慢放大悬浮（回顶恢复）、别名与备注
- 网址优化：去掉 utm_*/fbclid/gclid 等跟踪参数，保留其他参数与锚点，可撤销
- 规则引擎（域名/关键词/网址包含，支持拖动排序）、一句话指令、智能文件夹（带使用简介）
- 分布（网站/目录/标签，列表/方块）、收藏时间线、我的收藏习惯、很久没打开（从没打开过 / 1 个月 / 3 个月 / 半年 / 1 年 / 3 年方块）、Markdown 报告
- 导入导出：HTML 备份导入、前后差异预览、导出备份/整理记录/带标签 JSON/报告、回写步骤说明
- 恢复与撤销：操作记录撤销、恢复点（手动/每日自动/恢复前自动）、变更明细
- 命令面板（Ctrl/Cmd+K）、顶部栏整理度与「开始扫描/暂停/继续」按钮、新手引导（三页分栏插画 + 步骤卡片 + 进度点）、浅色/深色/跟随系统、多设备同步
- 拖拽：全部书签书签/文件夹拖动、书签导航书签拖到文件夹、规则拖动排序、标签与书签互拖打标签/合并
- 成就/彩蛋：整理度首次达到 100 分解锁「完美出笼」徽章；左下角版本号连点 3 次弹出「你最早留下的书签」卡片（最早 5 条，含地址与日期）
- AI 服务商预设新增 **OpenCode Go**（`https://opencode.ai/inference/go/openai/v1`，默认 `deepseek-v4.1-flash`，请求自动带 `x-opencode-session` 路由头）；AI 调用 120s 超时 + 中文 HTTP 错误提示，智能整理遵守脱敏开关并统一走就绪/权限检查，AI 页测试连接先校验必填项；预设默认模型按各家官方文档更新（DeepSeek `deepseek-flash`、Kimi `kimi-k3.1-pro`、智谱 `glm-4.7-flash`、MiniMax `MiniMax-M3`、阶跃 `step-5`）；智能整理页新增「AI 对话过程」可折叠面板展示每轮提示词与 AI 返回（默认折叠、紧凑滚动），并支持选择分类层级 1/2/3 级；智能整理重构：>3 万 token 自动两阶段（抽样定分类树 + 分批分配）、书签行精简为标题+域名、未归类本地兜底与覆盖率提示、预览层数滑块投影、分类本地改名/合并/删除、调整方案不带书签清单、AI 整理目录策略可选、空目录改为延迟询问清理、对话过程支持流式显示、复制导出与隐私状态条；分类方案预览改为左分类树 / 右书签明细双栏（可改书签目标分类，支持文件夹与书签上下排序）；去掉预览层数切换；页头统一压成单行；导航按功能优先级重排；整理范围 token 提示拆分为指令/书签两部分；主题切换用默认渐变（0.35s 颜色过渡）；全站页头高度与标题位置统一对齐（切换页面不跳动）；总览步骤条只显示未完成待办、扣分明细独立成卡；左下角反馈改为弹窗（预填反馈内容、复制内容/邮箱、打开邮件客户端）；智能整理方案与对话过程切换标签页不再丢失；新增思考强度选择（low/medium/high，默认 low，网关不支持时自动重试去掉该参数）；设置页新增「恢复出厂设置」（清空全部 baozi.* 存储与内存状态并整页重载，新手引导会像新装一样重新弹出）；智能整理范围卡片压成两行紧凑布局；标签页全部标签默认 3 行，超出用同款虚线卡原位展开/收起；整站移动端适配（侧栏抽屉、顶栏与主区响应式、触屏操作按钮常显）

### 安全与隐私
- 本地优先：书签数据只存本机；AI 需自行配置服务商；发送前可去掉查询参数与登录信息；内网地址不发给 AI
- 权限最小化：`bookmarks`/`storage`/`unlimitedStorage`/`favicon`/`search`；`history` 与 `<all_urls>` 按需申请
- 全局页面文字禁止选中/复制（输入框与弹窗输入框除外）；「包子」左上角为 CSS 文字框，非图片

### 界面与体验
- 侧栏分组可折叠（分析/工具默认展开），全站页面统一 1120px 居中 + 滚动条槽位稳定，切页不抖动
- 多页重排：AI 助手两列表单、设置分组留白、分布仪表盘、标签卡片网格、全部书签表格/虚拟滚动（左侧文件夹与右侧列表等高）、双栏等高对齐
- 全部书签移除行内「打开」按钮（点标题即可打开）；重复书签用醒目「优化建议」胶囊替代判重解释；去掉页面上多余的说明段（时间线/标签/规则/导入导出/恢复与撤销/智能整理等），只保留明确要求的智能文件夹简介
- 所有展示书签名称的位置统一为「名称 + 下一行小字完整网址」，标题可直接点击在新标签页打开；时间线很久没打开支持单条删除
- 主题切换 0.35 秒颜色渐变；toast 最多 5 条并去重同文案
- 文案去旧版措辞（体检/健康度/一键更新）与拗口表达（不上送/完全离线等）
- 性能：`npm run bench` 核心基准（1k–50k）；10k 真实扩展切页 66–173ms、堆 6–7MB；标签筛选与列表最多渲染 100 条；侧栏统计 memo

### 修复
- 标签删除/改名/合并记 op 可撤销；恢复点 id 加随机后缀；未扫描计数口径统一（跳过非法 URL）；安全清理跳过 ignored；撤销后 meta 同步 sync
- 空状态不再在生产显示「加载示例数据」；dev 脚本强制 development 环境
- 搜索 / 智能文件夹的 `is:*` 过滤跳过 ignored 书签
- 标签撤销、扫描实时状态、批量确认框列出具体书签/文件夹名

### 文档与目录
- docs 收敛为 `handoff.md` / `architecture.md` / `contracts.md` + `store/`；删除 specs、plans、ADR、features 零散文档并合并冲突内容

### 代码优化
- 核心 URL 解析/跟踪参数判断复用；`planFlatten`、`bookmarksInFolder`、`countDuplicateExtras`、搜索匹配与 token 估算去重复计算
- 扫描结果 50ms 批量写入 + `liveMeta` 缓存 id→key；历史读取并发 6 + 进度节流；导入进度节流 + 重计算 memo
- 标签批量写入合并 meta 复制、改名改站内弹窗并抽出重复逻辑；智能整理范围/行统计/目标查找优化；规则命中数预计算
- 删除未使用导出与 CSS，合并重复触屏媒体查询，主题常量抽取共享

### 移除
- 下线整理度趋势（`core/trend.ts`/`baozi.trend`/总览卡片/命令面板动作）
- 下线失效链接「查看快照」（`core/wayback.ts`）
- 下线侧栏固定集合（智能文件夹固定功能）
- 下线恢复与撤销中的系统日志 UI（审计仅内部记录）
- 移除扫描页「只看原因」下拉与混杂的「检查概览 / 选择范围」弹窗

### 测试
- vitest 93 项；`npm run typecheck`、`npm run build` 通过
- Edge headless + 真实扩展（`--load-extension=dist`）18 页冒烟通过；性能数据见 `docs/handoff.md`

## 0.1.0 — 初始骨架
