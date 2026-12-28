# 项目规则（给 agent）

## 项目是什么
「包子书签整理」：本地优先的 MV3 书签整理扩展。文档只有 `docs/handoff.md`（状态/坑/待办）、`docs/architecture.md`（模块/数据流/决策）、`docs/contracts.md`（行为契约）和 `docs/store/`（上架素材）。

## 命令
- `npm test`：vitest（改代码前先跑）
- `npm run typecheck`：tsc --noEmit
- `npm run build`：产物到 `dist/`，必须包含 `manifest.json`、`background.js`、`dashboard.html`、`assets/`

## 目录约定
- `src/core/`：纯函数（不碰 chrome API，`storage.ts` 除外），新逻辑必须有单测
- `src/dashboard/`：React 页面、组件、store、chrome 副作用封装（`lib/`）
- `src/worker/`：扫描 Worker
- `docs/contracts.md`：唯一功能行为契约，改行为必须同步
- `docs/architecture.md`：模块划分、数据流、存储键与关键决策
- `docs/handoff.md`：当前状态、待办、发布清单、坑，每次改动后更新
- `docs/store/`：上架文案、隐私政策、截图/宣传图（非 agent 必读）
- 不新增零散 md 文档；历史版本只记 `CHANGELOG.md`
- `CHANGELOG.md`：版本变更
- 版本号格式 `0.0.0`（主.次.修）：加功能时第二个数字 +1，修 bug 时第三个数字 +1；同步 `package.json`、`public/manifest.json`、`src/config.ts`、`CHANGELOG.md`

## 边界与禁止
- 不改无关文件；一个 commit 只做一件事
- 文档保持精简：只维护 `handoff.md` / `architecture.md` / `contracts.md`，不新增 specs/plans/ADR/features 目录
- 文案禁止复用旧版「体检 / 健康度 / 一键更新」等措辞
- manifest 不得出现 `key`、`update_url`
- 权限最小化：`history`、`webRequest` 与 `<all_urls>` 只能 optional，用时再申请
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
- 书签变更监听 200ms 防抖：<1k 全量重建，≥1k 走 `core/incremental.ts` 增量（失败回落全量）
- 搜索：≤5k 线性过滤；≥5k 用字符倒排索引候选 + `matchBookmark` 校验；`site:` 走 host 预分组缓存；拼音首字母走 `Intl.Collator`（无词库）
- 手机端触屏不支持 HTML5 拖拽，移动端主要用按钮操作（拖拽替代列 backlog）
