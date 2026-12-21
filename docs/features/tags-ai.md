# 功能契约：标签与 AI

## AI 接口（BYOK）
- 预设：OpenAI / DeepSeek / 通义千问 / OpenCode Go / Ollama / 自定义；协议 OpenAI 兼容 `POST {baseUrl}/chat/completions`。
- 必填 baseUrl、apiKey、model；设置页「测试连接」；调用前需已授权 `<all_urls>`（未授权会自动申请）。
- 脱敏：设置项 `ai.privacy`（默认开）控制发送前是否 `redactUrl`（去用户名密码、query、hash）；内网地址永不上送（`aiEligible` / `aiSafeUrl`）。
- API Key 只存 `baozi.settings.ai.apiKey`，不进导出、不进日志。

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
