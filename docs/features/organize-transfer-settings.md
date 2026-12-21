# 功能契约：规则 / 智能文件夹 / 导入导出 / 恢复点 / 设置

## 规则引擎
- 规则：`{ match: { domain?, keyword? }, action: { tag?, folder? }, enabled }`，至少一个 match 与一个 action。
- 匹配：domain 按 host 相等或子域后缀；keyword 按标题+URL 包含（大小写不敏感）。
- 目标文件夹：统一存完整路径（如 `书签栏/开发/前端`，相对路径也兼容）；应用时按 `/` 分段 `findOrCreateFolder`，首段匹配顶层根目录时从该根开始。
- 应用：先算计划（`planAllRules`），确认后执行：打标签（写 meta）与移动（按上述路径解析）；每条写 op。
- 存 `baozi.rules`。

## 智能文件夹
- `{ id, name, query }` 存 `baozi.smartFolders`；实时用 `filterBookmarks` 求值，展示前 30 条。

## 导入导出
- HTML：Netscape 书签格式；`serializeBookmarksHtml` 导出；`parseBookmarksHtml` 解析（容错 `<DT>` 前缀、实体）。
- 导入：预览总数/已存在/新增（按 `core/url.ts` 的 `urlKey` 判重，含文件内重复）；导入到书签栏下「导入的书签」，按路径惰性创建目录（不创建全空目录），保留目录结构；可选「只导入没有的」；记 op（可撤销）+ audit。
- JSON：导出含 meta；导入合并标签/备注。
- Markdown 报告：见 insight。

## 恢复点
- 快照 = `{ id, createdAt, bookmarkCount, tree, meta }`，保留最近 10 份（`addSnapshot`）。
- 恢复：先自动为当前状态建快照（作为回退手段）→ 清空当前根文件夹子节点 → 按快照重建 → `mergeMetaOnRestore` 合并 meta。
- 恢复前确认；恢复记 audit（action=restore），不走操作记录撤销栈（靠自动快照回退）。

## 操作记录与撤销
- `OpRecord` 存 `baozi.ops`，最多 200 条，最新在前。
- 可撤销动作：delete（书签重建；文件夹则重建空文件夹）、move（仅当当前父目录仍等于 after 时移回）、update/rename（仅当当前标题/URL 仍等于 after 时改回）、tag（仅当当前 tags 仍等于 after 时恢复）、import（删除导入项）。
- 撤销后标记 `undone`，按钮消失；审计日志 `baozi.audit` 最多 500 条（仅内部记录，不在界面展示）。

## 设置
- AI：预设、baseUrl、apiKey、model、privacy、reasoningEffort、测试连接。
- 恢复出厂设置：确认后先 `useScanStore.cancel()` 停止扫描，再 `clearAllStored()` 清空 `chrome.storage.local` / `sync` / `session` 中所有 `baozi.*` 键（书签本身不动），重置内存 store，然后 `location.hash = #/overview` + `location.reload()`，等同新装插件：存储为空、设置回落默认值、`ui.onboarded` 为 false 所以新手引导自动弹出。
- 扫描：并发 1–16、超时 ≥1000ms。
- 外观：暗色、重新看引导。
- 存 `baozi.settings`；加载时与 `DEFAULT_SETTINGS` 深合并。

## 测试
- `src/core/features.test.ts`（rules / smart-folders / importexport / snapshots）
- `src/core/core.test.ts`（undo / audit）
- `src/core/storage.test.ts`（在 features.test.ts 内 storage 段）
