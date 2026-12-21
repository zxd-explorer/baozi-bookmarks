# 功能契约：标签与 AI

## AI 接口（BYOK）
- 预设见 `AI_PRESETS`（含 OpenCode Go）；协议 OpenAI 兼容 `POST {baseUrl}/chat/completions`。
- 思考强度：`settings.ai.reasoningEffort`（low/medium/high，默认 low），请求体带 `reasoning_effort`；网关返回 400/422 时去掉该字段重试一次；AI 页与智能整理页可切换。
- 必填 baseUrl、apiKey、model（判空统一走 `isAiConfigured`，忽略首尾空白）；AI 页「测试连接」先校验配置再申请权限；其它 AI 入口统一走 `ensureAiReady`（校验配置 + 申请 `<all_urls>`）。
- 请求头：`opencode.ai` 的 `/inference/go/` 端点自动带 `x-opencode-session`（否则网关报 `400 MissingSessionID`）。
- 超时 120s（不依赖 `AbortSignal.any`，兼容旧版 Chrome/Firefox）；外部取消保留 AbortError；HTTP 错误按状态码映射中文提示并优先提取服务端 `error.message`（截断 120 字）。
- 脱敏：设置项 `ai.privacy`（默认开）控制发送前是否 `redactUrl`（去用户名密码、query、hash）；内网地址永不上送（`aiEligible` / `aiSafeUrl`）；打标签、改标题、智能整理三处提示词都遵守该开关。
- API Key 只存 `baozi.settings.ai.apiKey`，不进导出、不进日志。

## 智能整理
- 输入：所选范围内书签（去内网地址），不设 300 条上限；可选择分类层级 1/2/3（默认 2）。
- 提示词：`buildOrganizePrompt`；隐私开关开时只发 `id | 标题 | 域名`，关时发完整网址。
- 预算与分批：`breakdownPromptTokens` 分别估算「指令（前 4 行）」与「书签内容（清单行）」的 token（中文 1 字≈1 token、其余 4 字符≈1 token），界面显示「指令约 X + 书签 N 条约 Y = 共 Z tokens」；超过 `ORGANIZE_TOKEN_BUDGET=30000` 时走两阶段：先抽样 100 条设计分类树（`buildTaxonomyPrompt` / `parseTaxonomy`），再按每批 200 条分配（`buildAssignPrompt` / `parseAssignments`），分配结果受限在已有路径内，输出 `{id,path}`。
- 输出：`parseTaxonomy` 解析 `{folders:[...]}`，只保留已知 bookmarkId、去重、一级最多 6 个、深度不超过所选层数；`parseAssignments` 丢弃未知 id 和不存在的路径。
- 覆盖率与兜底：`fillUnassigned` 把未归类书签按标题/网址匹配已有分类名，不匹配的归入「其他」；预览显示「已归类 X / Y」与未归类列表，已归类为 0 时禁用确认。

- 预览布局：左右双栏。左栏「分类结构」树（大类 + 子类，缩进与总数，最多显示 20 个大类可展开全部）；大类与子类行悬停可上移/下移（`movePlanRow`，大类整块含子路径一起移动）；点击大类或子类在右栏查看明细，选中行有左侧 accent 竖线与浅底。右栏显示「将放入 AI 整理/路径」、条数与书签列表（favicon + 标题 + 域名），每条书签悬停可上移/下移（`movePlanBookmarkOrder`）或改到其他分类（`movePlanBookmark`）。
- 预览工具栏：一行内放覆盖率徽标 + 「让 AI 调整」输入框（回车提交）；不再提供预览层数切换，层级只在整理范围的「分类层级」设置一次。
- 本地编辑：子类行悬停显示重命名/合并/删除图标按钮（`renamePlanPath` / `mergePlanPath` / `removePlanPath`），右侧书签行可改目标分类（`movePlanBookmark`），不消耗请求；「让 AI 调整」只发方案与路径，不带书签清单。
- 目录策略：预览底部选择「新建 `AI 整理`（已存在则自动编号）」或「合并到已有 `AI 整理`」；确认框写明目录策略与将移空的源目录数。
- 空目录清理：整理后不自动删源目录，弹出 toast 与「清理空目录」卡片，确认后单独记 op（可撤销）。
- **AI 对话过程与方案状态**：`organizeDraft`（范围/层级/方案/目录策略/待清理）与 `organizeTurns` 都保存在 ui store（切换标签页不丢，刷新丢失）；调用带 `onDelta` 时请求 `stream:true`，按 SSE `delta.content` 逐块追加到当前轮返回（服务端忽略 stream 或返回普通 JSON 时自动回退并一次性填充）；默认折叠，标题行含隐私状态条（已脱敏/未脱敏）、仅本机显示、复制与导出；展开后提示词默认摘要、可展开完整，返回 max-h-28 内部滚动并显示字数。
- **先预览**：确认后自动建恢复点、按路径建子目录移动书签，写 op（可撤销）+ audit。

## AI 打标签
- 输入：未打标签的书签，过滤掉内网地址后每批 10 条；提示词见 `buildTagPrompt`。
- 响应解析 `parseTagResponse`：容错 ```json 代码块，取 index+tags，去重，每条最多 5 个标签。
- **先预览**：结果以列表展示（可逐行勾选/取消），点「写入选中标签」才写 `meta[urlKey].tags`（合并，最多 12 个）。

## AI 重命名
- 提示词 `buildRenamePrompt`，解析 `parseRenameResponse`；确认后逐条 `chrome.bookmarks.update`，记录 op（action=rename）+ audit。

## 标签管理
- 标签列表按数量排序（合并 `settings.customTags` 中 0 条的新建标签）；点击筛选书签；最后一个加号卡片可新建标签。
- 默认只显示 3 行：列数按标签网格容器宽度自适应（≥900px 四列、≥560px 三列、其余两列），最后两格为同款虚线的「新建标签」和「还有 N 个」卡；点击「还有 N 个」在原位展开全部标签、「收起」折回，全部复用 `.tag-card` / `.tag-add-card` 样式。
- 标签改名 / 删除：先确认，批量改 `meta[].tags`，写 op（可撤销）+ audit，同步更新 `customTags`。
- 标签卡片互相拖动合并：把 A 拖到 B 上弹出确认框，可修改合并后的标签名称；确认后合并并记录 op + audit。
- 拖动标签卡片到书签行上可直接给该书签打标签；拖书签到标签卡片上也可打标签；拖拽且页面滚动时「全部标签」卡片吸顶并放大悬浮（scale 1.04），回到顶部或松手恢复。
- 备注/别名：写 `meta[urlKey].note / alias`，列表显示别名优先。

## 自然语言指令
- 设置页配好 AI 后可用；提示词 `buildNlCommandPrompt`，解析 `parseNlCommand`。
- 只允许 move / tag / delete 三种动作；解析后先展示匹配数量并确认，才执行。
- 匹配复用搜索语法（`site:` `folder:` `tag:` `is:` 文本）。

## 测试
- `src/core/features.test.ts`（ai providers 全部函数）
- `src/core/organize.test.ts`（提示词、两阶段、层数投影、覆盖率、本地编辑）
