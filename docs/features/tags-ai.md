# 功能契约：标签与 AI

## AI 接口（BYOK）
- 预设见 `AI_PRESETS`（含 OpenCode Go）；协议 OpenAI 兼容 `POST {baseUrl}/chat/completions`。
- 必填 baseUrl、apiKey、model（判空统一走 `isAiConfigured`，忽略首尾空白）；AI 页「测试连接」先校验配置再申请权限；其它 AI 入口统一走 `ensureAiReady`（校验配置 + 申请 `<all_urls>`）。
- 请求头：`opencode.ai` 的 `/inference/go/` 端点自动带 `x-opencode-session`（否则网关报 `400 MissingSessionID`）。
- 超时 120s（不依赖 `AbortSignal.any`，兼容旧版 Chrome/Firefox）；外部取消保留 AbortError；HTTP 错误按状态码映射中文提示并优先提取服务端 `error.message`（截断 120 字）。
- 脱敏：设置项 `ai.privacy`（默认开）控制发送前是否 `redactUrl`（去用户名密码、query、hash）；内网地址永不上送（`aiEligible` / `aiSafeUrl`）；打标签、改标题、智能整理三处提示词都遵守该开关。
- API Key 只存 `baozi.settings.ai.apiKey`，不进导出、不进日志。

## 智能整理
- 输入：所选范围内书签（去内网地址），最多 300 条；可选择整理层数 1/2/3（默认 2）；提示词见 `buildOrganizePrompt`，遵守 `ai.privacy` 脱敏。
- 输出：`parseTaxonomy` 解析 `{folders:[...]}`，只保留已知 bookmarkId、去重、一级最多 6 个、深度不超过所选层数（超层子分类直接截掉）；分类名截断 30 字。
- **AI 对话过程**：页面展示每次调用的对话轮次（发给 AI 的提示词、AI 原始返回、解析结果或错误），默认折叠，标题行只一行（`AI 对话过程 · N 轮`），展开后提示词/返回 max-h-28 内部滚动；生成方案与「让 AI 调整方案」各记一轮；放弃/确认整理后清空。
- **先预览**：分类方案预览后才可确认，确认后自动建恢复点、在书签栏下建「AI 整理」目录并按路径建子目录移动书签，写 op（可撤销）+ audit；清理范围内空目录。
- 拒绝/无法解析：toast 提示，不写任何数据。

## AI 打标签
- 输入：未打标签的书签，过滤掉内网地址后每批 10 条；提示词见 `buildTagPrompt`。
- 响应解析 `parseTagResponse`：容错 ```json 代码块，取 index+tags，去重，每条最多 5 个标签。
- **先预览**：结果以列表展示（可逐行勾选/取消），点「写入选中标签」才写 `meta[urlKey].tags`（合并，最多 12 个）。

## AI 重命名
- 提示词 `buildRenamePrompt`，解析 `parseRenameResponse`；确认后逐条 `chrome.bookmarks.update`，记录 op（action=rename）+ audit。

## 标签管理
- 标签列表按数量排序（合并 `settings.customTags` 中 0 条的新建标签）；点击筛选书签；最后一个加号卡片可新建标签。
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
