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

## 响应式与移动端
- `<1024px` 时侧边栏收成左侧抽屉（顶栏汉堡按钮开关，路由切换自动关闭，带遮罩），不写死像素宽度：抽屉 `min(84vw, 280px)`、搜索框 `flex: 1 1 160px`、`<640px` 顶栏换行且搜索框占满一行、主区内边距 12px。
- 触屏（`hover: none` / `pointer: coarse`）下 `.hover-reveal` 常显（原悬停才出现的重命名/删除/改分类按钮）。

## 主题切换动效
- 颜色过渡 `html.theme-transition` 0.22s。
- 支持 View Transitions 的浏览器（Edge/Chrome）在点击主题按钮时以点击坐标为圆心做 `circle()` 圆形揭示（`runThemeReveal`，坐标由 `e.clientX/clientY` 取，默认右上角），过渡 0.32s，结束后清理 `theme-reveal` 类与 CSS 变量；不支持或 `prefers-reduced-motion` 时退回普通 0.22s 颜色过渡。
