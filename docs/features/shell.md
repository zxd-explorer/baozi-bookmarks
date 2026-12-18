# 功能契约：外壳（导航 / 三态 / 引导 / 命令面板）

## 行为
- 左侧导航 11 项，hash 路由 `#/<route>`，未知路由回落 `overview`（`store/ui.ts` 的 `parseRoute`）。
- 顶部栏显示日期 + 搜索入口；`Ctrl/Cmd+K` 打开命令面板。
- 命令面板：输入过滤页面（`NAV`）和前 20 条书签（`filterBookmarks`）；Enter 跳页或打开书签；Esc 关闭。
- 三态组件 `ThreeState`：loading / error（可重试）/ empty / 正常。
- 首次引导 3 步，写 `settings.ui.onboarded = true`；设置页可重置。
- 暗色模式：设置页开关，`html.dark` 类，色板在 `src/index.css`。

## 边界
- `chrome.bookmarks` 事件 200ms 防抖后 `reload()`（shortcut：全量重建，>20k 再改增量）。
- 无 chrome API 时 `lib/chrome-bookmarks.ts` 返回空树，不抛错。

## 测试
- `src/dashboard/store/ui.test.ts`（路由解析/序列化）
- 手工：Edge 加载 `dist/` 走一遍导航与命令面板。
