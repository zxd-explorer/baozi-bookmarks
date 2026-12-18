# 项目规则（给 agent）

## 项目是什么
「包子书签整理」：本地优先的 MV3 书签整理扩展。设计见 `docs/specs/2026-12-18-design.md`，实施计划见 `docs/superpowers/plans/`。

## 命令
- `npm test`：vitest（改代码前先跑）
- `npm run typecheck`：tsc --noEmit
- `npm run build`：产物到 `dist/`，必须包含 `manifest.json`、`background.js`、`dashboard.html`、`assets/`

## 目录约定
- `src/core/`：纯函数（不碰 chrome API，`storage.ts` 除外），新逻辑必须有单测
- `src/dashboard/`：React 页面、组件、store、chrome 副作用封装（`lib/`）
- `src/worker/`：扫描 Worker
- `docs/features/`：每个功能的行为契约，改行为必须同步改契约
- `docs/decisions/`：关键决策 ADR
- `docs/handoff.md`：当前状态、下一步、坑，每次改动后更新
- `CHANGELOG.md`：版本变更

## 边界与禁止
- 不改无关文件；一个 commit 只做一件事
- 文案禁止复用旧版「体检 / 健康度 / 一键更新」等措辞
- manifest 不得出现 `key`、`update_url`
- 权限最小化：`history` 与 `<all_urls>` 只能 optional，用时再申请
- 不引字体文件、shiki、mermaid、动画库；包体 < 300KB gzip
- `bookmark-checkup/` 是只读参考，不修改、不提交
- storage 键统一 `baozi.` 前缀；meta 按规范化 URL（`urlKey`）存，不按 bookmarkId
- 破坏性操作必须走 `askConfirm` + 记录到 `ops`（可撤销）+ `audit`

## 开发流程
1. 写失败测试（`src/core/*.test.ts`）
2. 实现
3. `npm test` + `npm run typecheck` + `npm run build`
4. 独立验证 subagent（模型 `opencode-go/hy4-flash`）确认
5. 主会话 commit；里程碑打 tag

## 已知 shortcut（代码里有注释）
- `src/dashboard/App.tsx`：书签变更 200ms 防抖后全量重建索引，>20k 再改增量
- `src/core/search.ts`：线性过滤，>20k 再改倒排索引
