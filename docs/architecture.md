# 架构

## 总览
- MV3 扩展，单页面 dashboard（`dashboard.html` → `src/dashboard/main.tsx`），无 popup。
- `src/background.ts`：图标点击 → 打开 dashboard。
- 扫描在 Web Worker（`src/worker/scan.worker.ts`）里执行，Vite 以 `new Worker(new URL(...))` 打包。
- 书签数据只读 `chrome.bookmarks`；扩展只存索引与元数据在 `chrome.storage.local`（键前缀 `baozi.`）。

## 分层
```
src/core/        纯函数（可单测，无 chrome 依赖；storage.ts 薄封装）
  types.ts       共享类型与 DEFAULT_SETTINGS
  url.ts         规范化/urlKey/去跟踪参数/内网/凭据判定
  tree.ts        书签树扁平化、索引、未归类统计
  search.ts      搜索语法解析与过滤
  storage.ts     chrome.storage.local 封装（无 chrome 时内存兜底）
  undo.ts        操作记录模型与上限
  stats.ts       整理度公式
  audit.ts       审计日志
  overview.ts    总览聚合
  dedupe.ts      重复分组与保留建议
  folder.ts      空文件夹/单书签文件夹
  pollute.ts     书签栏污染
  flatten.ts     拍平深层目录计划
  scanner/       失效判定分类
  ai/providers.ts OpenAI 兼容调用、提示词、响应解析、脱敏
  importexport.ts HTML/JSON 导入导出
  snapshots.ts   恢复点与 meta 合并
  rules.ts       规则匹配与计划
  smart-folders.ts 智能文件夹求值
  timeline.ts / habits.ts / trend.ts / report.ts / wayback.ts / dormant.ts

src/dashboard/
  store/app.ts   主状态（index/meta/ops/settings/rules/snapshots/trend...）
  store/scan.ts  扫描状态（Worker 生命周期、暂停/续扫）
  store/ui.ts    路由、toast、确认框、命令面板
  lib/           chrome API 副作用封装（书签增删改、权限、历史、下载、快照恢复）
  components/    Sidebar/ThreeState/Toast/ConfirmDialog/Onboarding/CommandPalette/BaoziLogo
  pages/         11 个页面
```

## 数据流
1. 启动：`store.load()` 并行读 storage + `chrome.bookmarks.getTree()` → `flattenTree` → 内存索引。
2. 变更：监听 `chrome.bookmarks` 事件，200ms 防抖后 `reload()`（shortcut，>20k 改增量）。
3. 写操作：`lib/ops.ts` 捕获 before/after → 执行 chrome 调用 → 返回 `OpRecord` → `pushOp` 持久化 → `audit` → `reload()`。
4. 扫描：`ScanPage` 申请 `<all_urls>` → `useScanStore.start()` 起 Worker → 结果写 `meta[urlKey].check`。
5. AI：`callChat` 直连用户配置的 OpenAI 兼容 `/chat/completions`，发送前 `redactUrl`。

## 存储键
`baozi.settings`、`baozi.meta`、`baozi.ops`、`baozi.audit`、`baozi.rules`、`baozi.smartFolders`、`baozi.trend`、`baozi.snapshots`、`baozi.scanState`。
