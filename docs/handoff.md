# Handoff

## 当前状态（2026-12-18）
M1 + M2 + M3 + v2 + v3 功能已全部实现，`npm test`（57 项）、`npm run typecheck`、`npm run build` 通过，包体约 96KB gzip。版本号 `0.3.0`。

## 已修复的验证问题（hy4-flash 验证后）
- AI 不再上送内网地址；`ai.privacy` 开关生效；AI 调用前自动申请 `<all_urls>`
- AI 标签改为预览勾选后再写入
- 扫描断点持久化（`baozi.scanState` 存 pending，`hydrate()` 恢复 paused）
- 导入判重统一用 `core/url.ts` 的 `urlKey`
- 删除空文件夹/合并单书签文件夹记 op + audit；撤销带「用户后续改过就跳过」检查
- 恢复点记 audit（不走撤销栈，靠自动快照）
- 暗色模式加载时应用；hash 路由监听 `hashchange`
- 沉睡书签需先读取访问记录才显示删除按钮
- 版本号统一 0.3.0

## 已完成
- 骨架/构建/manifest/文档
- 核心纯函数 + 单测（url/tree/search/storage/undo/stats/audit/overview/dedupe/folder/scanner/ai/importexport/snapshots/rules/smart-folders/timeline/habits/trend/report/wayback/dormant/pollute/flatten）
- 11 个页面 + 命令面板 + 引导 + 三态 + 暗色模式
- 扫描 Worker（并发、暂停/续扫、超时、脱敏）
- 操作记录/撤销、审计日志、恢复点

## 下一步（可做）
- 生成包子图标（SVG → 16/32/48/128 PNG，用 `sharp` 作 devDependency），写回 manifest `icons`
- 用 Edge 实际加载 `dist/` 走一遍手工验收（清单见各 feature 契约）
- 增量索引优化（>20k 书签时）
- 真拼音首字母匹配（当前用子序列模糊）
- 多浏览器适配（Firefox manifest）

## 坑
- `chrome.bookmarks.getTree()` 的根节点 id 不要硬编码（测试用 `root-x` 验证过）
- meta 一律用 `urlKey` 做键，别用 bookmarkId（书签重建会换 id）
- 撤销 `delete` 只能重建书签，目录层级按 `before.parentId`，若父目录已被删会失败（已 catch 在调用侧）
- 扫描结果写入 `meta` 后才 `saveScanState`
- 图标未生成，manifest 暂不写 `icons`
