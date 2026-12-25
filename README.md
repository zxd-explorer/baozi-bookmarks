# 包子书签整理（Baozi Bookmark Organizer）

一个本地优先的浏览器书签整理扩展（Edge / Chrome / Firefox MV3）。书签与整理数据存在本机；只有失效链接扫描和你主动使用 AI 时才联网。

## 功能

- 总览：整理度、书签数、待处理项
- 失效链接扫描（Web Worker、并发限流、可暂停/续扫、不带凭据、内网跳过）
- 重复书签（URL 规范化分组、保留建议）
- 空文件夹、单书签文件夹合并、书签栏污染提醒
- 标签体系：AI 打标签（OpenAI 兼容接口，BYOK）、标签改名/合并/删除、备注/别名
- 网址优化：去掉跟踪参数，保留其他参数与锚点
- AI 重命名、自然语言整理指令
- 分布视图（按域名/目录/标签，列表/方块）
- 收藏时间线、收藏习惯、很久没打开的书签（按需申请 history 权限）
- 规则引擎、智能文件夹
- 导入导出（HTML/JSON/Markdown 报告、AI 上下文包 Markdown/JSON）、恢复点、操作记录撤销
- 搜索支持拼音首字母（如 `bzsqzl`）；>20k 书签走增量索引与倒排候选
- 界面多语言：中文 / 英文 / 西班牙语 / 日语（默认跟随浏览器语言）
- 失效链接扫描可选记录真实跳转链（optional `webRequest`）
- 问题书签旁可一键用搜索引擎核对新网址（默认 Bing，可在设置切换 Google / 百度 / DuckDuckGo 或自定义模板；编辑后标记「已编辑」并用圆角框展示改过的标题/网址）
- 命令面板（Ctrl/Cmd+K）、首次引导、暗色/浅色主题、移动端适配

## 开发

需要 Node.js `22.12+` / `24.x` / `26+`。

```bash
npm install
npm test          # vitest
npm run typecheck
npm run build     # 产物在 dist/（Chrome/Edge）
npm run build:firefox   # 产物在 dist-firefox/（Firefox）
npm run lint:firefox    # 构建并跑 web-ext lint（0 errors）
npm run package:firefox # 构建 + lint + release/baozi-bookmarks-<版本>-firefox.zip 与 -source.zip
npm run verify          # typecheck + test + lint:firefox + bench（CI 同此命令）
```

加载扩展：Edge 打开 `edge://extensions` → 开发者模式 → 加载解压缩的扩展 → 选 `dist/`。Firefox 142+ 打开 `about:debugging#/runtime/this-firefox` → 临时载入附加组件 → 选 `dist-firefox/manifest.json`；AMO 上传用 `npm run package:firefox` 生成的包。

## 文档

- `docs/handoff.md`：当前状态、待办、发布清单、已知坑
- `docs/architecture.md`：模块、数据流、存储键、关键决策
- `docs/contracts.md`：功能行为契约
- `docs/store/`：上架文案、隐私政策、截图与宣传图

Agent 规则见 `AGENTS.md`；版本记录见 `CHANGELOG.md`。

## 说明

- `bookmark-checkup/` 是旧版构建产物，仅作行为参考，已 gitignore，不参与构建。
- 图标由 `npm run icons`（`scripts/gen-icons.mjs`）生成到 `public/icons/`：橙色圆角框 + 「包子」文字。
- 发布前清单见 `docs/handoff.md` 的「发布清单」。
