# 行为契约

> 唯一功能契约源。改行为必须同步本文件；测试映射见文末。

## 总览与搜索

### 总览
- 统一统计入口：`computeOverviewData(index, meta)`；总览页、顶栏整理度、报告共用。`deriveOverview` 可传入覆盖项。
- 整理度：`100 - 3*broken - 2*dup - 1*emptyFolders - 1*unclassified`，下限 0（`core/stats.ts`）。
- 未归类：`folderDepth <= 0` 且无标签且未 `ignored`（`core/tree.ts`）。
- `ignored` 书签不计入失效/待确认/未归类、重复分组/重复计数等统计；`is:*` 搜索也跳过 ignored；`安全清理` 同样跳过 ignored 书签。
- 书签栏顶层计数 = 书签栏直属书签 + 直属子文件夹；`> 50` 提示偏多（`core/pollute.ts`）。
- 整理度首次达到 100：写 `settings.ui.perfect100=true`，弹一次 toast，卡片持续显示「完美出笼」徽章；空索引显示 `--`，不出现 NaN。
- 页面：顶部「下一步」卡与「整理向导」6 步（扫描链接 / 清理重复 / 清空或单条文件夹 / 顶层收起 / 深层扁平 / 打标签，`core/tasks.ts:buildCleanupSteps`，0 条即完成，理由含原因与不做的后果）；重复/文件夹/顶层收起可内联执行并走确认+恢复点+op+audit，其余跳转并带焦点；「扣分明细」独立折叠卡；待处理项跳转对应页面；「安全清理」删重复（重复分组已排除 ignored）、清空文件夹、更新搬家网址，跳过疑似失效与 ignored；安全清理可批次进度/取消，完成后展示本次整理摘要（清理/更新/文件夹/整理度变化，`ui.lastRun`，可导出报告或关闭）。
- 开发环境空状态可加载示例数据；生产环境不出现。

### 全部书签页状态与 URL
- 文件夹/搜索/域名/标签/状态同步到 `#/bookmarks?folder=&q=&domain=&tag=&status=`（`core/bookmark-query.ts` + `core/hash.ts`）：挂载读取、变更 `history.replaceState`、前进后退与刷新保持；`focus=<bookmarkId>` 定位并高亮书签；`#/folders?focus=<folderId>` 定位文件夹/收起区。
- 选中文件夹显示面包屑（全部书签 / …）与「返回上一级」；搜索提交写入 `settings.ui.recentSearches`（去重最多 10），搜索框下拉展示最近 6 条。
- 选中书签后在最后勾选的条目下方紧贴显示行内批量栏 `BulkBar`（取消选择 + 批量移动/打标签/生成规则/批量编辑/删除）；「批量编辑」弹窗可批量设置标签或跳转网址优化做批量替换。

### 搜索
- 语法：`site:` `folder:` `tag:` `is:dead|dup|untagged`，其余为文本。
- 文本匹配标题/URL/目录路径包含、标题子序列模糊（`fuzzyMatch`），或标题拼音首字母子序列（≥2 位纯字母查询，如 `bzsqzl` → 包子书签整理；`core/pinyin.ts` 用 `Intl.Collator('zh...co-pinyin')` 对 23 个声母边界字取首字母，无词库依赖，按字/标题缓存）。
- `is:dup` 按 `urlKey` 计数 > 1；`is:untagged` 与总览定义一致；`is:*` 跳过 `meta[urlKey].ignored`，普通文本/站点搜索不过滤。
- `≥5k`（`SEARCH_INDEX_THRESHOLD`）且有文本查询时使用字符倒排索引（`core/search.ts`，含标题拼音首字母字符；按 `BookmarkIndex` 对象弱引用缓存）取候选，再由 `matchBookmark` 校验；<5k 或纯标点查询走线性过滤；`site:` 无文本查询走按 host 预分组缓存（`getHostMap`）。

## 链接检查

- 首次扫描申请 optional `<all_urls>` + optional `webRequest`（`requestScanPermissions`，`webRequest` 仅观察跳转链）；`webRequest` 被拒绝或不可用时仅 host 继续扫描；都拒绝则禁用扫描、其他功能正常。
- Worker：`src/worker/scan.worker.ts`；并发 1–16（默认 8）、超时默认 10000ms、`credentials: 'omit'`、`cache: 'no-store'`。
- 默认跳过内网地址与含凭据 URL；设置开启 `checkIntranet` 后检查内网，含凭据始终跳过。
- 分类：2xx → ok；404/410 → dead；其余状态与 Abort/Timeout → needs-review；网络错误 → dead。
- 跳转：`finalUrl` 规范化后与原地址不同 → redirected；跳到首页 → needs-review(`homepage`)；https 降 http → needs-review(`insecure`)；关闭 followRedirects 且 opaqueredirect → redirected。
- 跳转链：授予 `webRequest` 时 `lib/redirect-chain.ts` 用 `onBeforeRequest/onBeforeRedirect/onCompleted/onErrorOccurred` 按扫描 URL 旁路收集重定向链（不读 body/Cookie），`normalizeRedirectChain` 规范化去连续重复后写入 `CheckResult.redirectChain`；结果行显示「跳转链：A → B → C」；未授权、无链或刷新后没有该字段时省略。
- 书签变更索引：监听 created/removed/changed/moved/onImportEnded/onChildrenReordered，200ms 防抖成事件队列；书签数 ≥1k 时 `store.applyBookmarkEvents` 用 `core/incremental.ts`（`applyIndexEvent` + `applyTreeEvent`）增量更新，批末 `reorderIndex` 按同步后的树重排 `bookmarks`/`folders` 回 DFS 顺序（增量 patch 不维护数组顺序）；`created` 遇到已存在节点（页内写入后已 `reload` 过的迟到事件）幂等返回不重复插入；单事件失败/父节点未知/重排对不上则回落全量 `reload`；<1k 仍全量重建。导入结束/子节点重排强制全量。
- 排除域名：`settings.scan.excludedHosts`（设置页 textarea 一行一个，去空/小写/去重）；全量扫描与「抽查最久没查的 50 条」（`core/scan-select.ts` 跳过 ignored/排除域名并按 checkedAt 升序取前 50）均跳过等于或子域匹配的域名，页面与启动提示「已跳过 N 个域名」。
- 进度：running / paused / done；暂停 terminate Worker 并保留未完成项，继续用剩余项重启，放弃清空；`startedAt`/`elapsedMs` 记录本次耗时（暂停累计不清零），done>0 且运行中显示 `core/scan-eta.ts:formatEta` 的「预计剩余 …」。
- 行内单条动作：链接检查未选中行右侧固定位置操作簇：主操作（待确认「其实能用」/ 已搬家「更新」）→ 搜索 → 编辑 → 忽略 → 删除（删除最右，走确认+恢复点+可撤销）；单条处理无需勾选，选中后该行按钮收起交给批量栏。
- 批量操作：选中后在最后勾选的条目下方紧贴显示行内 `BulkBar`；已选 1 条显示该条完整动作（其实能用、更新所选、搜索、编辑、重新检测、忽略、删除所选、取消选择）；已选多条只保留批量动作（其实能用、更新所选、重新检测、忽略、删除所选、取消选择），不显示编辑/搜索；折叠站点时清掉该站点内勾选并隐藏批量栏；删除/更新走 `runBatch` + `BatchProgress` 可取消，取消后已完成项照常记 op 可撤销。
- 断点：暂停/异常存 `{ pending, done, total, results }` 到 `baozi.scanState`；下次打开扫描页 `hydrate()` 恢复 paused。
- 结果写 `meta[urlKey].check`；完成后清空 `baozi.scanState`；Worker 结果按 50ms 批量写入 store。
- 页面：实时统计与分组（打不开/网址已搬家/待确认/其他结果）；左侧黏性跳转；按网站分组默认折叠、可全选该网站；每条显示标题与完整网址；死链聚合提示整站异常。
- 操作：删除/更新地址先确认；每条问题书签都有「编辑」（行内改标题/网址，网址需 http(s)，保存写 update op + audit）；「其实能用」标 ok（无 HTTP code）并写 op+audit，书签移出待确认分组与计数，集中显示在页面底部「已标记能用 {v0} 条」区，可点「已标记能用（取消）」恢复为待确认；忽略写 `ignored` 并以 `meta` op + audit 记录（toast 可撤销）；设置页取消忽略同样写 `meta` op + audit；均记 op/audit。
- 更新/编辑网址后清理旧检查结果：`applyUpdate` 在 `urlKey` 变化时删旧 key 的 `check`，更新为新地址（跳转更新）时给新 key 写 ok、旧 key 清空，并记 `meta` op（可撤销）；同一 `urlKey` 的更新不再残留在「网址已搬家」列表。
- 扫描完成的结果统一由 App 全局 effect 写回 `meta[urlKey].check`（不再依赖 ScanPage 是否挂载），避免后台完成后新开扫描覆盖旧结果。

## 重复与文件夹

### 重复书签
- 分组：`urlKey` 相同且非空（`core/dedupe.ts`）；`meta[urlKey].ignored` 的书签排除在分组和重复计数之外（`groupDuplicates/countDuplicateExtras` 传 meta）。
- 默认保留：访问最多（有 history 时），否则最早创建；页面可切换保留访问最多/最早/最新，并可单选。
- 单组删除、一键清理全部重复：确认（含要点/示例）+ 自动恢复点 + 批量进度/可取消的 delete op（可撤销）+ audit + toast 撤销；单组和一键清理都会把同组最长标题应用到保留项（记 update op），toast 撤销会按逆序同时撤销删除与改名；取消时已完成部分仍记 op 可撤销。
- 每条重复书签支持行内编辑标题/网址（校验 http(s)、URL 变更走 `updateBookmarkUrlWithRecord` 清旧检查结果、op+audit，可撤销）。

### 文件夹
- 空文件夹：子树书签数为 0 且 depth ≥ 1；批量删除只删最上层选中节点，delete op 记录完整子树，撤销可还原嵌套目录。
- 单书签文件夹：直属 1 条书签且无子文件夹 → 合并到上级（移动 + 删空文件夹）。
- 书签栏顶层 > 50：提示 + 批量收起；确认框可选目标根目录（默认「其他书签」）、显示要点与示例标题。
- 层级太深：depth ≥ 2 的书签移到最外层文件夹，并用原文件夹名打标签（`core/flatten.ts`），按标签分组写 tag op；合并/整理删除目录写 delete op。
- 同类文件夹：同父目录下按同义词规范化同名（开发/dev/编程等）合并；移动书签/子目录后删空目录，写 op；合并与深层扁平走 `runBatch` + `BatchProgress` 可取消。
- 撤销目录删除：记录旧 id → 新 id 映射并回填到待撤销 move op；撤销失败不标记 undone。

## 标签与 AI

### AI 接口（BYOK）
- 预设见 `AI_PRESETS`（含 OpenCode Go）；预设显示名走 `t(p.name)`，中英西日词典均覆盖；协议 OpenAI 兼容 `POST {baseUrl}/chat/completions`；切换服务商预设会清空旧 `apiKey`（同一预设不变）。
- 必填 baseUrl/apiKey/model（`isAiConfigured`，忽略首尾空白）；AI 页测试连接先校验配置再申请权限；其他入口统一 `ensureAiReady`（校验 + 申请 `<all_urls>`）。
- 思考强度 `settings.ai.reasoningEffort`（low/medium/high，默认 low），请求体带 `reasoning_effort`；网关返回 400/422 时去掉该字段重试一次。
- 请求头：`opencode.ai` 的 `/inference/go/` 端点自动带 `x-opencode-session`。
- 超时 120s；外部取消保留 AbortError；HTTP 错误用 `AiHttpError` 标记（不靠语言文案前缀判断），取消与 HTTP 错误竞争时保留 HTTP 错误；按状态码映射中文提示并优先取服务端 `error.message`（截断 120 字）。
- 脱敏：`settings.ai.privacy` 默认开，发送前 `redactUrl`（去用户名密码、query、hash）；内网地址永不上送（`bookmarkLine` 返回空、`formatItems` 过滤内网且不再回落 `redactUrl`）；打标签、改标题、智能整理、一句话指令均遵守。
- 流式：带 `onDelta` 时请求 `stream:true`，按 SSE `delta.content` 逐块追加；服务端忽略 stream 返回普通 JSON 时回退并一次性填充；处理无尾换行尾行。
- API Key 只存 `baozi.settings.ai.apiKey`，不进导出、不进日志、不同步。

### 智能整理
- 范围：全部或某文件夹（含子树）；可选分类层级 1/2/3（默认 2）；可选一级分类数量：自动（系统决定，最多 6 个）或用户指定 1–10 个（`organizeDraft.rootCount`，`normalizeRootLimit` 截断上限 10、空/非法回 自动）；内网地址不发送。
- 提示词 `buildOrganizePrompt` / `buildTaxonomyPrompt` / `buildRefinePrompt`：隐私开只发 `id | 标题 | 域名`，关发完整网址；自动时提示「一级分类最多 6 个」，用户指定时写「一级分类不超过 N 个（用户指定）」。
- Token：`breakdownPromptTokens` 前 4 行为指令、其余为书签内容；中文 1 字≈1 token、其余 4 字符≈1 token；显示「指令 + 书签 = 总 token」。
- 超过 `ORGANIZE_TOKEN_BUDGET=30000` 走两阶段：抽样 100 条设计分类树（`buildTaxonomyPrompt/parseTaxonomy`），再按每批 200 条分配（`buildAssignPrompt/parseAssignments`），路径限制在已有路径。
- 解析：`parseTaxonomy` 只保留已知 bookmarkId、去重、一级上限取用户指定值（自动时 6 个，最大 10 个）、总分类数最多 30、深度不超过所选层数；`parseAssignments` 丢弃未知 id 与不存在路径。
- 兜底：`fillUnassigned` 按标题/网址匹配已有分类名，不匹配归入当前语言的「其他」（如 `t('其他')` → Other）；预览按本地化后的路径判断并显示覆盖率，已归类为 0 时禁用确认。
- 预览：左右双栏；左栏分类树（最多 20 个大类可展开全部），右栏书签明细（favicon+标题+域名）。排序支持鼠标拖动：分类大类/同级子类拖到目标块前/后（`reorderPlanRow`，整块含子树移动，不同层级/父级不处理；行内 `GripVertical` 手柄，落点上下指示线）；当前分类内书签拖到目标书签前/后（`reorderPlanBookmark`）；桌面端隐藏上下按钮，移动端触屏保留上下按钮兜底；拖动手柄可 Tab 聚焦并用 ↑/↓ 键盘排序；`movePlanRow` 修复整块交换不丢子行。
- 本地编辑：子类重命名/合并/删除；「让 AI 调整」只发方案结构与路径，不带书签清单；层级只在范围处设置。
- 目录策略：新建 `AI 整理`（已存在则编号）或合并到已有 `AI 整理`。
- 空目录：整理后不自动删源目录，toast +「清理空目录」卡片确认后单独记 op。
- 状态：`organizeDraft` 与 `organizeTurns` 存 ui store（切页不丢，刷新丢）；对话过程默认折叠，含隐私状态条、复制、导出；提示词默认摘要可展开完整。
- 执行：确认 → 自动恢复点 → 建目录移动书签 → 写 move op + audit；清理空目录单独确认。

### AI 打标签 / 改标题
- 打标签：未打标签书签过滤内网/含凭据后每批 10 条，`parseTagResponse` 容错 ```json、字符串 index、逗号/顿号分隔的 tags 字符串与单数 `tag` 字段，每条最多 5 个标签；每批独立容错并自动重试一次，失败/取消不再丢弃已生成批次，预览保留并显示「AI 未返回 N 条」「不会发给 AI 的未打数（内网/含账号密码）」，可「重试未返回」继续补齐；预览勾选后在内存合并到 `tagUpdates`，结束后基于最新 `getState().meta` 合并并单次 `setMeta` 写入 `meta[urlKey].tags`（合并，最多 12 个，`mergeTags`），有变更时写 tag op 可撤销。
- 改标题：`buildRenamePrompt/parseRenameResponse`；确认后逐条更新书签，记 rename op + audit。
- 按规则打标签：应用带 tag 动作的规则，写 tag op + audit。

### 标签管理
- 列表按数量排序，合并 `settings.customTags` 中 0 条的新建标签；点击筛选书签。
- 默认 3 行，列数按容器宽度自适应（≥900px 4 列、≥560px 3 列、其余 2 列）；最后两格为「新建标签」与「还有 N 个」；可原位展开/收起。
- 改名/删除：站内弹窗 + 确认；批量改 `meta[].tags`，写 tag op（可撤销）+ audit，同步 `customTags`；op 同时记录 `customTagsBefore/After`，撤销时若当前 customTags 仍等于 After 则恢复 Before（改过则跳过）。
- 互拖合并：A 拖到 B 弹合并弹窗可改合并名；确认后合并并写 op + audit。
- 标签↔书签互拖打标签；页面滚动时「全部标签」吸顶放大（scale 1.02），松手/回顶恢复。
- 无头浏览器验收（CDP/Edge，见 handoff 验证记录）：覆盖 18 路由、全部书签筛选/编辑/批量/悬浮栏、链接检查单条操作/折叠/全选/取消选中/已编辑区、标签 AI 全量与缺失重试/实时同步/管理、智能整理一级数量与分类/书签拖拽/执行、规则/分享/备份/时间线/分布/设置/popup。
- 备注/别名写 `meta[urlKey].note/alias`，列表别名优先；手动/规则/智能文件夹/文件夹扁平打标签统一经 `mergeTags`，单条最多 12 个标签（超限且无变化不写 affected）；变更清单的「标签：N 个」按去重标签数统计。

### 自然语言指令
- `buildNlCommandPrompt/parseNlCommand`；仅 move/tag/delete；解析后展示匹配数并确认才执行；匹配复用搜索语法。
- 保存为规则：仅 site/text 条件 + move/tag 动作可保存；`ruleMatchFromFilter` 同时保留 domain + keyword，遇到 folder/tag/is 条件明确拒绝（不静默丢弃）；删除动作不保存。

## 规则 / 智能文件夹 / 导入导出 / 恢复与设置

### 网址优化
- 批量替换（`core/url-replace.ts`）：前缀替换（from/to 均 http(s) 前缀，`to + slice`）或域名替换（精确或含子域，保留 path/query/hash）；`planUrlReplace` 跳过 ignored、不匹配、替换后无效或未变化并计数；网址优化页「把旧地址改成新地址」实时预览影响条数与前 20 条对照；执行前确认 + 恢复点，逐条走 `updateBookmarkUrlWithRecord`（清旧 urlKey 检查结果，记 update + meta op）+ audit + toast 撤销 + 已自动备份提示。

### 规则
- 结构：`{ match: { domain?, keyword?, urlContains? }, action: { tag?, folder? }, enabled }`；至少一个 match 与 action。
- 匹配：domain 按 host 相等或子域；keyword 按标题+URL 包含；urlContains 按 URL 包含（均大小写不敏感）。
- 目标文件夹：完整路径按 `/` 分段 `findOrCreateFolder`，首段匹配顶层根目录时从该根开始。
- 应用：`planRule/planAllRules` 先算计划，确认 + 恢复点后执行打标签/移动，写 op + audit。
- 列表支持启用/禁用、上移/下移、拖动排序、复制、编辑、删除；导出/导入 JSON（导入经 `sanitizeRules` 校验/裁剪，丢弃格式错误与重复 id）；命中数预计算。

### 智能文件夹
- `{ id, name, query }` 存 `baozi.smartFolders`；实时 `filterBookmarks` 求值；页面列表最多显示 50 条。
- 支持导出 HTML、批量移动、打标签、删除书签（确认 + 恢复点）；删除集合本身不动书签。

### 导入导出
- AI 上下文包 `core/ai-context.ts`：`collectAiContext` 按 `urlKey` 去重（合并标签、保留更长标题）、去跟踪参数（`stripTracking`）、跳过 ignored / 内网 / 含凭据 URL；`buildAiContextMarkdown` 输出摘要 + 按目录分组（可含别名/备注）；`buildAiContextJson` 输出 `{format:'baozi-ai-context', version:1, generatedAt, summary, bookmarks}`；导入导出页「导出前差异预览」下提供 .md / .json 导出按钮。
- HTML Netscape 格式：`serializeBookmarksHtml(tree)/parseBookmarksHtml`（容错 `<DT>`、实体、单/双/无引号属性；`<H3>` 缺 `<DL>` 当空目录、不吞兄弟节点；按树顺序保留目录与书签的交错顺序）；`serializeBookmarkListHtml` 导出集合。
- 导入：预览总数/已存在/新增（`urlKey` 判重，含文件内重复）；导入到书签栏下「导入的书签」，按路径惰性建目录；可选「只导入没有的」；记 import op（可撤销）+ audit；进度按时间节流。import op 同时记录本次新建的文件夹（含新建的根目录），撤销时先删导入书签再按逆序删除新建文件夹；`summarizeChanges` 只把带 `bookmarkId` 的条目计为导入书签数。
- 来源检测：`detectImportSource` 识别 Chrome/Edge、Firefox、Safari、未知，统计书签/文件夹/重复/最早/最新时间（书签/目录/重复复用 `parseBookmarksHtml`，与导入预览同口径；`ADD_DATE` 支持单/双/无引号）。
- JSON：`exportJson` 含 meta + checksum；导入合并标签/备注。
- Markdown：`buildMarkdownReport`（统计+重复分组）；`buildChangeListMarkdown`（整理记录）；导出前差异 `buildExportDiff`。
- 离线分享 `core/share-code.ts`：`collectShareItems(index, meta, scope)` 按 `ShareScope`（`all` / `folder`（含子文件夹）/ `tag`）过滤后收集 `{title,url,tags}`（跳过 ignored / 内网 / 含凭据，`stripTracking` 去跟踪参数，按 `urlKey` 合并重复并合并标签）；`encodeShareCode` 输出 `BZ1-z<base64url>`（`deflate-raw` 压缩，无 `CompressionStream` 时 `BZ1-r<base64url>` 原文）；`decodeShareCode` 校验前缀/版本/结构（`v:1`，最多 50000 条），丢弃非 http(s) 地址，格式错误抛错；`buildShareText`/`parseShareText` 纯文本清单（每行「标题 网址」，解析宽松：项目符号/裸网址/尾部标点/去重）；`decodeShareInput` 自动识别 `BZ1-` 码或文本清单。独立页面「离线分享」（`SharePage`，工具组，路由 `#/share`）：顶部「分享范围」下拉（全部 / 文件夹 / 标签）与「本范围共 N 条」；同一范围三种输出：生成分享码、复制文本清单、导出书签文件（`.html`，`serializeBookmarkListHtml`）；导入框接受分享码或文本清单 → 解析后显示条目清单（标题/网址/标签、新增/已存在标记，最多渲染前 200 条并提示总数），逐条勾选（默认勾新增，可全选/只选新增/取消全选，显示已选条数与新增/已存在数）；「导入位置」下拉可选新建「导入的书签」根目录或任意现有文件夹；「同时导入标签」开关（默认开）→ 确认框显示目标位置 → 恢复点 + import op +（有标签且开启时）tag op + audit，可撤销。纯本地，不上传任何数据。

### 恢复点与撤销
- 快照 `{ id, createdAt, bookmarkCount, summary?, changes?, tree, meta }`，保留最近 10 份（`addSnapshot`）；启动时若当天无快照且有书签，自动建「每日自动恢复点」；`summary`/`changes` 存中文源 key，显示时经 `t()` 翻译（切换语言后旧快照也跟随当前语言）。
- 手动创建恢复点：备份与恢复页页头有「创建恢复点」按钮（`takeSnapshotNow`，summary「手动创建」）；恢复点与可撤销记录列表各自限高滚动（`max-h-72`）。
- 恢复点重命名/导出/导入：每行可行内重命名、导出 `.json`（`{format:'baozi-snapshot', version:1, snapshot}`）；页头「导入恢复点」经 `parseSnapshot` 校验 id/createdAt/bookmarkCount/tree/meta 后 `addSnapshot`（最多 10 份，超出截断并提示），重复 id 自动改名。
- 恢复前确认：`diffSnapshot` 比较当前索引与快照，显示当前 N 条 → 快照 M 条、将新增/删除/修改条数及 meta 合并变化。
- 破坏性操作前 `snapshotBeforeChange` 自动建恢复点。
- 恢复：先为当前状态自动备份 → 对每个匹配的根目录按快照校准：删除快照外的当前节点，仍存在的节点按 id 移动/修改（保留 Chrome 分配的 id 与 `dateAdded`），缺失节点按快照重建（Chrome 无法自定义新建节点的 `dateAdded`）→ `mergeMetaOnRestore` 合并 meta（标签并集）；恢复前确认；记 audit（restore），不进入撤销栈（靠自动快照回退）。
- `OpRecord` 存 `baozi.ops`，最多 200 条，最新在前；可撤销 delete/move/update/rename/tag/meta/import/create；撤销后标 `undone`；后续手动改过的项跳过。
- 审计日志 `baozi.audit` 最多 500 条，仅内部记录不在 UI 展示。

### 设置
- AI：预设（名称本地化；切换预设清空 apiKey）、baseUrl、apiKey、model、privacy、reasoningEffort、测试连接、清除 AI 配置。
- 扫描：并发 1–16、默认 8、超时 ≥1000ms、检查内网、跟随重定向、排除域名（`excludedHosts`，一行一个）；高级设置说明 `webRequest` 为可选权限（不授权也能扫描，只是不显示跳转链）。
- 外观：主题（system/light/dark）、界面语言、书签显示方式（title/title_domain/title_url）、重新看引导；`ui.recentSearches`（最多 10）、`ui.recentRoutes`（最多 5）。
- 多设备同步：同步 settings（不含 apiKey）、meta、rules、smartFolders 到 `chrome.storage.sync`；首次从关→开时先把当前本地 meta/rules/smartFolders/设置上传到 sync，避免旧同步数据覆盖本地。
- 已忽略链接：列出 `ignored` meta，取消忽略写 `meta` op + audit（可撤销）。
- 恢复出厂：`await useScanStore.cancel()` → `clearAllStored()` 清空 local/sync/session 中所有 `baozi.*` 键（书签不动）→ 重置内存 store → 回总览并整页重载。
- 清除操作记录：清空 `baozi.ops` 与 `baozi.audit`。
- 存储键统一 `baozi.` 前缀；settings 加载时与 `DEFAULT_SETTINGS` 深合并。

## 洞察（分布 / 时间线 / 习惯 / 沉睡 / 报告）

- 分布：维度域名（`hostOf`）、目录（`folderPath` 第一段）、标签（每个标签各计一次，无标签归「无标签」）；取前 20；列表比例条/方块两视图；右侧 HTTPS/未贴标签/失效占比与按年份柱状图。
- 时间线：按 `dateAdded` 年月分组最新在前，无日期归「未知时间」；分组标题用 `Intl.DateTimeFormat(localeTag(), { year:'numeric', month:'long' })` 生成当前语言月份标签（如 `June 2025` / `2025年6月`）；每组最多展示 20 条并显示余数。
- 习惯：需 optional `history` 权限，按需申请；`collectVisits` 并发 6 读取 `chrome.history.getVisits`（进度节流 100ms），映射回 bookmarkId；指标为每月新增、Top 10 域名、从未打开、打开比例。
- 很久没打开：从未打开 + 上次打开超过 1 个月/3 个月/半年/1 年/3 年 共 6 个桶（`findDormant/findStaleBookmarks`）；列表最多 100 条；支持单条/整桶删除（确认 + 恢复点 + op + audit）。
- 报告：`buildMarkdownReport` 生成统计 + 重复分组 Markdown（重复分组排除 ignored；书签行使用本地化模板），导入导出页下载；变更清单的 `(无标题)` 也走 i18n。

## 外壳 / 导航 / 移动端

- 路由保活（`lib/keep-alive.ts:syncKeepAlive` + `App.tsx`）：当前页始终挂载；页面任务登记在 `ui.navProgress` 时，切到其他页只隐藏不卸载，任务继续执行、结果/预览保留、侧栏进度条继续；隐藏期间任务结束的页面保留到用户回来查看一次（最多保留 6 个，当前页另计，超限丢最早并 toast 提示），看过后离开且无任务才卸载；隐藏页重新开始任务会从待回访集合移除；未回访的待回访页保留到本次 dashboard 会话结束（刷新/关闭释放）；无任务页面切走立即卸载。页面隐藏用 `hidden`（不参与布局/可访问树）。
- **Firefox 兼容（MV3，最低 Firefox 142）**：构建改用 `background.scripts:['background.js'] + type:'module'`（去掉 `service_worker`）；`src/browser-alias.ts` 在 background/popup/dashboard 入口最先执行并把 `chrome` 指向 Firefox Promise 版 `browser`；background `runtime.onStartup` 用可选监听（事件缺失不抛错），`contextMenus.removeAll/create` 按原生 `browser` 存在与否分别走 Promise/回调并兼容不挂起；Firefox manifest 移除 Chrome 专用的 `favicon` 与 `search` 权限；`Favicon` 检测 `browser_specific_settings` 跳过 `/_favicon/` 改用字母头像（有意不为图标直连站点）；启动器回车搜网页在无 `chrome.search` 时回退到设置中的搜索引擎（默认 Bing）；`requestScanPermissions` 在点击回调内同步发起 `permissions.request`（Firefox 用户手势要求），之后再以 `contains` 收尾；`browser_specific_settings.gecko` 使用 `baozi-bookmarks@zxd-explorer.github.io`、`strict_min_version: 142.0`（`data_collection_permissions` 自 142 起支持）、`data_collection_permissions: { required:['none'], optional:['bookmarksInfo'] }`；`window` 书签监听对 Firefox 不支持的事件用动态 key 可选注册。`web-ext lint` 0 error（仅依赖内 `UNSAFE_VAR_ASSIGNMENT` 1 warning）；`npm test` 含 Firefox 产物 manifest/资源校验；`npm run lint:firefox` / `npm run package:firefox` 可复现 lint、Firefox 包与源码包。
- 单页 dashboard，hash 路由 `#/<route>`（带查询参数时按路由部分匹配），未知路由回落 `overview`；扩展图标点击弹出 `popup.html` 轻量面板（失效/重复/空文件夹/顶层超标 + 打开整理/开始扫描/创建恢复点）；`contextMenus` 注册网页/链接右键菜单「在包子书签整理中查找当前页面 / 此链接」并打开或聚焦 dashboard `#/bookmarks?q=<url>`（Chrome/Edge 不支持书签管理器右键上下文；书签/文件夹入口通过弹窗/总览/列表进行）；共 18 个页面；「导入导出」与「恢复与撤销」已合并为「备份与恢复」（`#/transfer`，旧 `#/safety` 映射到 `transfer`），内含导入、导出与差异预览、恢复点、可撤销操作记录、回写步骤。
- 侧栏：总览 + 书签/整理/分析/工具分组 + 底部 AI 助手/设置/使用指南；分析/工具可折叠；当前页高亮；徽标显示失效/重复/空与单条文件夹/未归类/可优化网址/书签数，徽标带 `title` 与 `aria-label` 描述（如「3 条失效链接」），>999 显示 999+。
- 侧栏任务进度条：对应导航项底部显示 3px 进度条（`.nav-progress`，装饰性 `aria-hidden`，按钮内 `sr-only` 文本播报 `done / total` 或「进行中」，reduced-motion 关闭动画）；扫描运行中由扫描 store（done/total）驱动、切页后仍保留；其余页面任务经 `lib/nav-progress.ts:useNavProgress` 写入 `ui.navProgress`，任务结束或真正卸载时清除；切页期间页面由路由保活继续执行（见「路由保活」）；覆盖批量操作（总览/全部书签/链接检查/重复书签/文件夹/标签/网址优化）、标记为能用（链接检查）、AI 生成/重命名（标签）、读取访问记录（时间线）、导入/恢复（备份与恢复）、智能整理生成/调整/执行、规则解析/应用/自然语言执行、分享导入、AI 测试连接；无总项数的忙碌态为不确定进度动画（`busy`）。
- 顶栏：上次扫描时间、整理度徽标、开始/暂停/继续扫描、搜索入口（Ctrl/Cmd+K）、主题切换。
- 命令面板：过滤页面与前 20 条书签；空输入先列「最近」（`ui.recentRoutes`）再列全部页面；Enter 跳页/打开书签；Esc 关闭。
- 三态组件：loading / error（可重试）/ empty / 正常。
- 首次引导 3 步（宽弹窗双栏，移动端堆叠），写 `settings.ui.onboarded=true`；设置页可重置；步骤文案与 aria-label 均走 i18n；示意卡统计胶囊 flex 换行、头部换行、浮动标签允许折行且不压 logo，弹窗内容 `max-height: 92vh` 可滚动，≤700px 隐藏装饰浮动标签。
- 主题：`html.dark` 类；切换带 0.35s 颜色过渡（reduced-motion 关闭）。
- 界面语言：`settings.ui.lang` 为 `auto | zh | en | es | ja`，默认 `auto` 跟随 `navigator.language`（zh*→中，es*→西，ja*→日，其余→英文；拿不到语言回退中文）；设置页「界面语言」可覆盖并持久化；切换后 `html lang` 与 `toLocale*` 同步更新；日期/数字用 `localeTag()`；切语言不重挂载 App（原 `key={lang}` 已移除），含 `t()/tn()` 的 `useMemo` 通过 `getLang()` 依赖刷新，进行中任务/页面本地状态不中断；已入队 Toast/确认框/运行中 label 为入队时字符串快照，保留旧语言直到消失或下次操作（设计边界）。
- 响应式：<1024px 侧栏变左侧抽屉（汉堡开关、路由切换自动关闭、带遮罩）；<640px 主区左右 12px；触屏下悬停才出现的按钮常显（`.hover-reveal` 与 `.group .opacity-0`）。
- 移动端布局（≤640px，桌面不变）：顶栏 grid 两行（第一行汉堡 + 整理度/扫描/主题、第二行搜索框占满；`topbar-lastscan` 隐藏，`topbar-score-label` 在 ≤380px 隐藏，桌面仍保留上次扫描文字）；顶栏高度约 101px（桌面 65px）。`.topbar-right` 在桌面 `flex:1 1 auto` 占满剩余宽度，主题 `.tab-strip` 与 `.topbar-tools` 不收缩；`≤1023px` 隐藏 `topbar-lastscan` 与 `topbar-scan-label` 避免平板宽度下重叠；四语在 320–1440 宽顶栏无重叠/折行。`.tab-strip` 单行横向滚动不折行（小屏按钮紧凑内边距 + min-height 30px）；<768px 隐藏 `Ctrl K`；`.card-head/.card-body` 移动端内边距 15/16px、`page` 间距 18px；`.page-actions` 移动端占满一行、直接按钮 `flex: 1 1 auto` 均分；`Section` 标题与操作区可折行（扫描分组按钮不挤压标题）；重复书签卡片头移动端换行、操作按钮独占一行、优化建议可换行，条目元信息（URL/目录/时间）移动端折行显示（`.meta-wrap`）；恢复与撤销快照/记录行文本可换行、操作按钮不缩；全部书签左侧文件夹列表移动端 `max-height: 38vh`；扫描统计最后一格奇数时跨两列；侧栏底部版本/反馈按钮抽屉态 min-height 32px。`display: contents` 用于移动端顶栏左右组内的元素参与 grid 排布。
- 移动端走查记录（0.5.1）：无头浏览器 320/360/390/768/1280 宽遍历 18 页，无横向溢出/控制台错误；390px 截图走查 + 引导弹窗（367×600）、命令面板/确认框（359 宽）无溢出；桌面 1280 顶栏 65px、侧栏 224px 与原布局一致。
- 全站页面 `max-width: 1120px` 居中，`main { scrollbar-gutter: stable }`；页头固定最小高度避免切页跳动；toast 最多 5 条且同文案去重；toast 计时在组件内（挂载开始、悬停/聚焦暂停），有操作按钮 8s / 普通 3.2s，操作 toast 带进度条（reduced-motion 关闭动画）；toast 支持第二行 hint（如「已自动创建恢复点，可在『备份与恢复』还原」）；全站禁止选中/复制（输入框与弹窗输入框除外）。
- 限高滚动面板：`.panel` 默认 `overflow:hidden` 仅用于圆角裁剪，`.panel.overflow-auto / .panel.overflow-y-auto / .panel.overflow-x-auto` 显式恢复滚动（因非分层自定义 CSS 优先级高于 Tailwind 分层工具类）；恢复点/可撤销记录列表（含展开变更明细）、分享导入预览、网址优化计划、整理预览、确认框示例等限高区域可正常滚动。
- 跳转定位：`ui.focus`（`FocusTarget`：scan-group / bookmark / folder / dup-group / tag）由任务卡/按钮设置，目标页消费后清空；整理向导的深层跳转定位文件夹页 `#folders-deep`、打标签定位标签页 `#tags-all`；`.row-highlight` 1.2s 淡出，reduced-motion 下静态描边。

## 稳定性 / 安全 / 实时与界面规范（0.11.1）
- **存储写入与加载**：`core/storage.ts` 本地与同步写入按 key 串行排队，避免并发覆盖；`setStored/setSynced` 在写入前登记待确认项（每 area+key 队列，上限 32 条、10s TTL 仅兜底无 onChanged 的写入），`isSelfWrite` 命中一次即消费一条，写入失败撤销登记，`clearAllStored` 清空队列；`App` 的 `storage.onChanged` 忽略自写回声，避免连续 meta 写入时旧回声回滚内存状态；一次性消费使跨标签页同值重放不再被长期误忽略；`setStored/setSynced` 返回成功状态，同步失败在设置页提示；`store/app.ts` 提供 `updateMeta(updater)` / `updateSettings(updater)`，页面禁止用渲染闭包整表写 meta/settings；启动加载失败保持 `loaded=false` 且 `reload()` 重试走完整 load；同步数据加载后立即回写本地，关闭同步时把当前内存 meta/rules/smartFolders 落本地；`App` 监听 `storage.onChanged`（local+sync）同步 `settings/meta/ops/audit/rules/smartFolders/snapshots`。
- **AI / 隐私 / 扫描安全**：`isIntranet` 覆盖 `0.0.0.0/8`、`10/8`、`127/8`、`169.254/16`、`100.64/10`、`172.16/12`、`192.168/16`、`198.18/15`、IPv6 本地/链路本地/唯一本地、`localhost`/`.localhost`/`.local`/`.internal`/`.lan`/`.home.arpa` 及尾点；AI 无论 `privacy` 开关都跳过内网与含账号密码 URL；自定义 AI 接口必须 `https://`（本机 localhost/127.0.0.1/[::1] 可 http）；扫描 Worker 手动逐跳跟随重定向并每跳复检内网/凭据/超过 10 跳循环，读不到 Location 时不盲目跟随。
- **分享/导入/恢复**：分享码限制输入长度/解压字节/条数/字段长度，纯文本解析保留配对括号 URL 并只收 http(s)；JSON 合并仅白名单合并 tags（并集）与保留的 note/alias，校验 version/checksum，走确认 + 恢复点 + tag op + audit；HTML 导入过滤非 http(s)、复用已有子目录、逐项失败计数并记录成功项；`downloadText` 延迟 revoke；恢复点 `mergeMetaOnRestore` 的 check 取 `checkedAt` 较新值，`restoreSnapshot` 根目录按 id 优先/标题兜底，无匹配根报错；`planUrlCleanup` 跳过 ignored。
- **整理正确性**：扫描 `runToken` 丢弃旧 Worker 事件、按开始时 `urlKey` 回写、落盘后 `acknowledge`、暂停恢复按已完成结果数计进度、运行中禁止再次全量启动；手动「其实能用」以 meta 无 code 的 ok 判定（`isManualUsableCheck`）并可从 op 撤销；待确认分组/计数不含已标记项；删除空目录前实时递归复核；批量移动/删除逐项记录成功项；undo tag/meta 逆序重放并支持 note/alias，删除恢复后回填 folder/bookmark id 映射；`pendingFilter` 消费后清空；Notes/备注保存写 tag op + audit + 撤销；Organize「让 AI 调整」prompt 仅含路径/数量并按返回结构本地映射，新目录名 `AI 整理` 走四语；空目录清理补确认 + 恢复点。
- **界面与可访问性**：统一 CSS token（颜色对比、`--tap-min`、`--z-*`、焦点环、16px 移动输入）；移动端抽屉带遮罩/Esc/inert/焦点陷阱/滚动锁；BulkBar 固定底栏 + 高度变量避让 Toast 与页面底部留白；Toast `role=status/aria-live`、Progress `role=progressbar`、Batch/Scan/Popup 状态播报；PageHeader 长标题断词、Share 下拉/Transfer 导出按钮与差异格/Tags 长标签与移动端吸顶/Organize 根分类操作/Bookmarks 筛选与最近搜索键盘可达修复；Dialog 统一 max-height 滚动；Onboarding 取消 autoFocus；触屏标签合并按钮。
- **四语/版本**：补齐动态快照 summary、JSON 导入、AI 接口校验、UI 标签等四语词条；日语清理残留中文与品牌名；版本 `0.11.1` 同步 package/manifest/config/lock/商店/隐私页；`package.json` 增加 Node engines。

## 0.12.0 收口 backlog
- **同步分片**：`setSynced/getSynced` 单键超过 8KB 时按 generation 分片写入（原键存 `__baoziSyncChunks/__baoziSyncGen` 标记），读取透明拼装；写入失败回滚新分片、不破坏旧值；缩小或改直存时清理旧分片；`App` 同步监听识别标记与分片子键（按基键归并）并从 `getSynced` 取完整值，异步事件串行处理避免乱序覆盖；分片 generation 防碰撞、JSON 字节计数覆盖孤立代理项。
- **移动端移动替代**：书签导航书签条与全部书签左侧文件夹（非根）均有「移」按钮；选择目标文件夹后经确认移动，文件夹移动记录 op（可撤销）+ audit；禁止移动到自身、当前父级或子目录。
- **HTML 导入**：`parseBookmarksHtml` 按标签扫描，支持单行多 `<DT>/<A>`、跨行标签、单/双/无引号属性；实体解码与文件夹嵌套保持。
- **tab-strip 键盘**：所有 tab 条经 `components/TabStrip.tsx` 渲染，roving tabindex（选中项或首个可用项 `tabIndex=0`），方向键循环、Home/End 跳首尾、跳过禁用项并激活；引导步骤圆点同用 `roving.ts`。
- **跳转链监听**：`webRequest` 仅订阅 `main_frame`；注册异常回滚已注册监听器；活跃请求超 60s 视为过期清理；`stop()` 容错逐项移除并清空缓存。
- **单复数**：`tn(n, zh, vars)` 用于主要计数文案；英/西词典以 `单数|复数` 存储，`t()` 不得用于含复数形式的键；四语词典键集与占位符保持一致。
- **manifest 本地化**：`default_locale: zh_CN`，名称/描述/action 标题用 `__MSG_extName__` / `__MSG_extDescription__` / `__MSG_extActionTitle__`；`public/_locales/{zh_CN,en,es,ja}/messages.json` 四语同键，构建产物包含 `_locales/`。
- **异步取消**：页面任务进行时由路由保活保持挂载（不因切页 abort）；真正卸载（无任务切页、已完成页面查看后离开、关闭标签）时 AI 测试连接、Organize 生成/调整、Tags 生成/改名、Rules 自然语言指令的在途请求 abort 并忽略后续更新；`ensureAiReady` 返回后重新检查挂载；TagsPage/OrganizePage/RulesPage 先置 busy 再 `ensureAiReady`，权限准备阶段同样被路由保活；Popup 异步加载按序号丢弃旧结果。
- **控件与布局对齐**：`.input` 基础样式位于 `@layer components`（Tailwind 宽度/最小高度/内边距工具类可覆盖）；全部书签筛选条单行对齐、清除按钮高 42px；智能文件夹工具栏、整理 AI 调整行、标签备注行输入与按钮统一 30px（移动 36px）；设置页分区间距 20px 与全站统一；文件夹页底层两块卡片 `self-start` 不拉伸；桌面/移动四语复核无横向溢出与控件错位。
- **交付与测试**：`smoke.test.ts` 每次构建并校验 `_locales`/popup 产物；新增 background/popup data/scan worker/scan store/storage 分片/roving 单测；bench 阈值收紧；顶栏响应式修复、`.panel.overflow-*` 滚动放行与四语 320–1440 宽度/18 页审计通过；版本 `0.12.0` 同步 package/manifest/config/lock/商店文案/隐私页。

## 问题书签搜索、编辑标记与就近批量栏（0.13.0–0.14.0）
- **搜索引擎设置**：`settings.ui.searchEngine` 取值 `bing | google | baidu | duckduckgo | custom`，默认 `bing`；非法/缺失值规范化为 Bing；设置页「外观与显示」提供五选一（含「自定义」），自定义时显示地址输入框并实时校验：以 `http://`/`https://` 开头合法，非法红字提示将回退 Bing，留空灰字提示使用 Bing；`customSearchUrl` 持久化/同步。
- **搜索按钮**：链接检查（打不开/网址已搬家/待确认）、重复书签、网址优化三类问题书签在「编辑」按钮旁显示「搜索」；点击在新标签页打开配置引擎搜索书签名称（标题为空回退网址，均为空则禁用）；Bing `/search?q=`、Google `/search?q=`、百度 `/s?wd=`、DuckDuckGo `/?q=`；自定义模板支持 `{query}` / `%s`，缺占位符追加 `?q=` / `&q=`，非 http(s) 或空模板回退 Bing；查询参数做 URL 编码；扩展环境用 `chrome.tabs.create`，页面环境回退 `window.open`。
- **行点击/展开与折叠**：链接检查与全部书签点击行内任意非交互区域等同勾选该行；链接检查展开站点只展开、不自动勾选任何条目；折叠站点时清掉该站点内已勾选项；勾选折叠站点的「全选该网站」或分组「全选」会自动展开对应站点，保证已选项始终可见、批量栏总贴在可见的选中行下。
- **跳出去核对即取消选中**：链接检查页点击条目标题外链（左键/中键新标签页）、行内「搜索」或操作栏「搜索」打开新标签页后，只取消该条书签的选中（`deselectId`），其他已选项保留，回来后该条直接显示行内 其实能用/编辑/搜索 按钮。
- **已编辑书签区**：改地址后离开问题分组的已编辑书签在扫描/重复/网址优化页的「已编辑的书签 {v0} 条」区域集中展示（位于页面最底部），带修改后的标题/网址圆角框；不做重复展示（仍在问题列表内的行内显示圆角框）。
- **批量选项统一**：`bulkActionsFor` 所有分组一致：选中 1 条返回 `ok/update/search/edit/recheck/ignore/delete`，多条返回 `ok/update/recheck/ignore/delete`（编辑/搜索仅单条可用）；`delete/ignore/recheck/update/ok` 作用于全部选中问题书签，不按分组区分；选中行隐藏行内操作簇；行内单条动作只清除自身及目标书签的选中，不清空无关已选项。
- **就近批量栏**：`BulkBar` 增加 `inline` 模式（`.bulk-bar-inline`）；ScanPage/BookmarksPage 记录 `lastSelectedId`，批量栏紧贴最后勾选行渲染（距行底约 0px）并随选中项移动，折叠网站时不显示；取消选择后自动清空。全部书签虚拟列表监听滚动/尺寸（scroll + ResizeObserver）：锚点行滚出可视区或未挂载时隐藏行内栏并回退到底部固定 `.bulk-bar` 悬浮栏，锚点回视口恢复行内栏。
- **已编辑标记**：仅在问题页/全部书签页手动保存标题/网址编辑（含扫描页「更新」重定向地址、标签页「AI 改标题」应用）后写入 `meta[urlKey].editedAt`、`editedTitle` 与 `editedChanges`（实际修改字段的 before/after）；全部书签页手动编辑标签、标签页手动保存备注/别名也写入 `editedChanges`（`tags/note/alias`，`EditedValues` 统一比较与过滤）；AI/批量/规则打标签只合并 tags 与 tag op，不写 `editedChanges`、不显示「已编辑」；对应条目的搜索按钮变为「已编辑」（绿色勾，仍可再次搜索）；仅当地址与标题匹配时显示，避免同 URL 的其他重复项被误标。
- **已编辑内容圆框**：`BookmarkEditedBox`（`.edited-box` 绿色圆角框）按实际变化显示「标题 / 网址 / 标签 / 备注 / 别名：新值」，只用 `visibleEditedChanges` 展示当前仍等于改动后值的字段；扫描页/重复页/网址优化/全部书签/已编辑集中区都传入当前 tags/note/alias，撤销或后再改后不再展示旧改动。

## 测试映射

| 文件 | 覆盖 |
|---|---|
| `src/core/core.test.ts` | tree/stats/overview/search/dedupe/folder/audit/undo |
| `src/core/features.test.ts` | storage/scanner/ai providers/importexport（含单行多 DT/单引号属性）/snapshots/rules/smart-folders/timeline/habits/report/dormant/pollute/flatten |
| `src/dashboard/lib/keep-alive.test.ts` | 路由保活：有任务隐藏保留、任务结束保留到访问、无任务立即卸载、待回访页上限 6 |
| `src/core/organize.test.ts` | 提示词、两阶段、层数投影、覆盖率、本地编辑、拖动排序（分类整块、书签前后） |
| `src/core/parity.test.ts` | 分类原因、展示模式、文件夹过滤、taxonomy、同义文件夹、标签颜色 |
| `src/core/url.test.ts` | URL 规范化/urlKey/跟踪参数/凭据/内网/跳转链规范化 |
| `src/core/share-code.test.ts` | 分享码收集过滤/编码往返/100 条码长/损坏码/非 http 过滤/范围过滤/文本清单往返与宽松解析 |
| `src/core/i18n.test.ts` | 四语词典覆盖/占位符/预设名/无残留中文 |
| `src/core/next-step.test.ts` | 下一步优先级 10 分支 + 全清空 null |
| `src/core/scan-diff.test.ts` | 扫描前后状态变化统计 |
| `src/core/url-replace.test.ts` | 前缀/域名替换、保留路径查询、跳过 ignored/无效/未变化 |
| `src/dashboard/lib/undo-many.test.ts` | 逆序撤销、失败继续并汇总 |
| `src/core/i18n.test.ts` | 语言解析/切换/插值/四语词典覆盖与占位符一致、单复数 |
| `src/core/search-engine.test.ts` | 搜索引擎 URL、默认/非法值与自定义模板回退 Bing、标题优先与网址回退 |
| `src/core/edited.test.ts` | 标题/网址/标签/备注/别名改动记录与当前值过滤 | 编辑变更合并、原值保留、按当前值隐藏过期改动 |
| `src/core/search-index.test.ts` | ≥5k 倒排候选、拼音首字母匹配、标签/重复过滤 |
| `src/core/incremental.test.ts` | 增量索引/树 patch（创建/改名/移动/删除/非法回落）、按树重排顺序（create-at-index/同目录重排） |
| `src/core/ai-context.test.ts` | AI 上下文包去重/隐私过滤/Markdown/JSON |
| `src/core/core.test.ts` | 另含拼音首字母匹配 |
| `src/dashboard/store/ui.test.ts` | 路由解析、toast 上限与去重 |
| `src/dashboard/store/app.test.ts` | 首次开启同步时从本地数据 seed sync |
| `src/dashboard/lib/ops.test.ts` | meta op 撤销（ignored/check）、import op 撤销书签与新建文件夹 |
| `src/dashboard/lib/snapshot-ops.test.ts` | 恢复点按 id 校准、保留 dateAdded、跨根目录移动 |
| `src/dashboard/lib/redirect-chain.test.ts` | 跳转链去重、目标 URL 也在扫描集时不覆盖、提前可见、main_frame 过滤、注册回滚、过期清理 |
| `src/core/storage.test.ts` | 同步 8KB 分片往返、直存/缩容清旧分片、配额失败保留旧值、并发写、孤立代理项、clearAllStored、自写待确认一次性消费/同值重放/失败撤销/TTL 过期（local/sync） |
| `src/core/roving.test.ts` | tab 方向键/Home/End/禁用跳过/空列表 |
| `src/background.test.ts` | 右键菜单注册与语言切换、菜单点击新建/聚焦 dashboard |
| `src/popup/data.test.ts` | 弹窗统计计算、同步优先合并与本地 apiKey 保留 |
| `src/worker/scan.worker.test.ts` | 跳过内网/凭据、重定向链、内网跳转拦截、循环上限 |
| `src/dashboard/store/scan.test.ts` | 扫描启动/结果映射/acknowledge、断点恢复、worker 异常暂停、取消与竞态丢弃 |
| `src/core/parity.test.ts` | 另含书签状态筛选（稳定代码） |
| `src/smoke.test.ts` | 每次重构构建产物冒烟、manifest 权限/本地化、`_locales` 与 popup 产物 |
| `src/core/security.test.ts` | AI 隐私过滤/HTTPS 端点/畸形指令/快照动态词条 |
| `src/core/bookmark-query.test.ts` | 书签筛选 URL 往返、缺省/非法值、编码 |
| `src/core/hash.test.ts` | hash 路由与查询参数编解码 |
| `src/core/recent.test.ts` | 最近项去重置顶与上限 |
| `src/core/bulk-actions.test.ts` | 扫描分组批量动作映射、单条/多条动作集（多条不含编辑/搜索） |
| `src/dashboard/store/ui.test.ts` | 路由/toast/确认选项/焦点与导航任务进度清理 |
| `src/core/scan-select.test.ts` | 排除域名规范化/匹配、抽查排序与限额、取消单条选中 |
| `src/core/scan-eta.test.ts` | 剩余时间格式化 |
| `src/core/run-summary.test.ts` | 本次整理摘要计算 |
| `src/core/snapshots.test.ts` | 恢复点导出导入校验/重命名/截断/差异 |
| `src/dashboard/lib/batch.test.ts` | 批处理并发有序、进度单调、取消保留已处理 |
| `bench/core.perf.ts` | 1k–50k 核心性能基准（`npm run bench`） |
