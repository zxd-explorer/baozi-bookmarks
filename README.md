# 包子书签整理（Baozi Bookmark Organizer）

本地优先的 MV3 书签整理扩展（Chrome / Edge / Firefox 142+）。书签与整理数据只存本机；仅失效链接扫描和你主动使用 AI 时联网。

## 快速开始

需要 Node.js `22.12+` / `24.x` / `26+`。

```bash
npm ci
npm run build           # Chrome/Edge 产物 → dist/
npm run build:firefox   # Firefox 产物 → dist-firefox/
npm test                # vitest
npm run verify          # typecheck + test + lint:firefox + bench（CI 同此命令）
```

加载：Chrome/Edge 打开扩展管理页 → 开发者模式 → 加载解压缩的扩展 → 选 `dist/`。Firefox 142+ 打开 `about:debugging#/runtime/this-firefox` → 临时载入附加组件 → 选 `dist-firefox/manifest.json`。

Firefox 发布：`npm run package:firefox` 构建 + lint + 生成 `release/baozi-bookmarks-<版本>-firefox.zip` 与 `-source.zip`；`npm run lint:firefox` 只构建并 lint。

## 功能

- 整理：失效链接扫描（Web Worker、并发限流、暂停/续扫、不带凭据、跳过内网、可选 `webRequest` 跳转链）、重复书签、空/单条/同类文件夹、网址去跟踪参数、规则与智能文件夹、问题书签搜索
- 标签与 AI：手动或 AI 打标签（OpenAI 兼容，BYOK）、标签改名/合并/删除、备注/别名、AI 重命名、自然语言整理指令
- 数据：导入导出（HTML/JSON/Markdown/AI 上下文包）、恢复点与撤销、离线分享码、分布/时间线/收藏习惯/很久没打开（可选 `history`）
- 体验：拼音首字母搜索、≥1k 增量索引与 ≥5k 倒排候选、四语界面（中/英/西/日）、18 页 + popup + 右键菜单、命令面板、亮/暗主题、移动端适配

## 文档

- `docs/handoff.md`：当前状态、未完成/下一步、关键约束与设计边界（交接卡）
- `CHANGELOG.md`：版本变更与流水细节
- `docs/architecture.md`：模块、数据流、存储键、关键决策
- `docs/contracts.md`：功能行为契约
- `docs/store/`：上架文案、隐私政策、截图与宣传图
- `AGENTS.md`：Agent 项目规则

## 说明

- `bookmark-checkup/` 是旧版构建产物，仅作行为参考，已 gitignore，不参与构建。
- 图标由 `npm run icons`（`scripts/gen-icons.mjs`）生成到 `public/icons/`：橙色圆角框 + 「包子」文字。
