# Handoff（新会话入口）

日期：2026-12-18（最近更新：真实扩展冒烟通过）
基线提交：`bec750b`（工作区当前有未提交改动，见下）
状态：`npm test` 75 项通过 / `npm run typecheck` 通过 / `npm run build` 通过（约 83KB gzip）

## 本轮新增进展（发布前第一批）
- 真实扩展无头冒烟通过：`msedge --headless=new --load-extension=dist`，真实 `chrome.bookmarks` 造数据，18 个路由渲染无报错；重复检测、网址优化、创建恢复点写 `chrome.storage` 正常；mask 未进入生产构建
- 空状态：`加载示例数据` 仅 `import.meta.env.DEV` 显示；生产环境 0 书签显示「导入书签备份 / 看使用指南」
- 文案清理：移除禁用词「体检/健康度/一键更新」；扫描概览首项改「还没扫描」；时间线术语（我的收藏习惯 / 很久没打开）；分布「列表/方块」；设置「AI 密钥/只清记录不删书签」；AI 页补「需另外购买服务」与普通样例 URL；重复书签「为什么说它重复」
- 确认框补充具体对象（重复/失效批量删除、空文件夹、网址优化）；书签导航失效标「已失效」并排末尾、提示在新标签页打开；智能文件夹删除文案区分
- 导入导出按钮/说明改为白话；恢复与撤销顶部补说明；`npm run dev` 用 `scripts/dev.mjs` 强制 `NODE_ENV=development`（已验证 `NODE_ENV=production` 下 200）
- 文档：更新 `CHANGELOG.md`、`README.md`，新增 `docs/release-checklist.md`
- 上一版 10 个卡通包子 logo preview 已被用户否决并删除；已换成极简方向：橙色圆角方块 + 奶油色书签与三道包子褶线（无卡通脸/蒸汽），已写入 `BaoziLogo.tsx` / `scripts/icon.svg` 并生成全套 icons
- 商店材料：`docs/store/listing.md`、`privacy-policy.md/.html`、`screenshots/01..06.png`、`promo-*.png` 已齐
- 已提交并打 `v0.3.0-rc1` tag；剩余仅用户真实扩展手工验收

> 完整历史见 `docs/handoff.md`；行为契约见 `docs/features/*.md`；项目规则见根目录 `AGENTS.md`。
> 本文件只记录「现在在哪、接下来做什么」。

---

## 1. 项目速览

- 项目：包子书签整理（MV3 扩展，Edge/Chrome；`npm run build:firefox` 出 Firefox 版）
- 技术栈：Vite 8 + Preact（alias react→preact/compat）+ TS strict + Tailwind v4 + zustand + @tanstack/react-virtual + lucide-react + vitest
- 命令：
  - `npm test` / `npm run typecheck` / `npm run build`
  - `npm run dev` → `http://localhost:5173/`（`src/dev/mockChrome.ts` 提供 59 条示例数据，仅 DEV 生效）
  - `npm run icons`（`scripts/icon.svg` → `public/icons/` 16/32/48/128 PNG）
  - 若已有 dev server 占用 5173，再起会报 `vite:command-lock`，加 `--bypass-lock` 或直接用现有进程
- 目录：
  - `src/core/*` 纯函数（新逻辑必须有单测）
  - `src/dashboard/store/{app,ui,scan}.ts`
  - `src/dashboard/lib/*` chrome 副作用封装
  - `src/dashboard/pages/*` 18 个页面；`src/dashboard/components/*`
  - `src/index.css` 设计令牌与公共样式
- 路由：`#/<route>`；侧栏：总览 / 书签 / 整理 / 分析（可折叠）/ 工具（可折叠）/ 底部
- 约束（AGENTS.md）：文案禁止「体检 / 健康度 / 一键更新」；manifest 禁止 `key`、`update_url`；`history` 与 `<all_urls>` 只能 optional；不引字体/shiki/mermaid/动画库；包体 < 300KB gzip；`bookmark-checkup/` 只读；破坏性操作必须 `askConfirm` + `ops`（可撤销）+ `audit`；storage 键 `baozi.` 前缀；meta 按 `urlKey` 存

---

## 2. 当前未提交改动（相对 `bec750b`）

### 功能下线 / 精简
- 侧栏固定集合：整块功能已删除（`SmartFolder.pinned`、侧栏固定块、固定/取消固定按钮、定位高亮状态）
- 智能文件夹固定按钮、`ui.smartFolderFocus` 状态已删
- 整理度趋势下线：删除 `src/core/trend.ts`、`TrendPoint`、`baozi.trend` 读写、总览趋势卡与「记录今天」、时间线趋势区、命令面板动作、mock 趋势数据
- 失效链接「查看快照」下线：删除 `src/core/wayback.ts` 与单测、扫描页按钮
- 恢复与撤销「系统日志」UI 下线（`audit` 仍内部记录，不在界面展示）；设置页清除确认文案同步
- 侧栏「分析」「工具」可折叠但默认展开

### 交互 / 文案修正
- 侧栏固定集合之前的按钮无反应问题已随功能下线移除
- 失效链接原因筛选：14 个原因标签条改为单个下拉「只看原因」
- `is:*` 搜索/智能文件夹过滤跳过 `ignored` 书签（与 `computeTaskCounts` 口径一致，单测覆盖）
- 网址优化：副标题/空态去掉「（utm_source、fbclid 等）」
- 标签选择用浏览器原生 `prompt()`（重命名标签）
- 文件夹「深层书签」改为「层级太深的书签」，说明：两层以上目录 → 移到最外层文件夹，原文件夹名记为标签；按钮/确认/toast/预览/扫描范围项同步；底部「书签栏顶层」条跨两列
- 全部书签：显示方式移到页头；筛选栏单行；目录树去横向滚动 + 固定缩进；表格统一五列网格；滚动区按视口适配；行分隔与 hover
- 使用指南：删「遇到问题？」卡片（只保留侧栏左下角「反馈」邮件入口）；修正 AI 助手 / 恢复与撤销 / 去 AI 助手 的菜单名与跳转；五步上手 | 常见问题两列，导出步骤三列
- 设置页清除确认文案去掉「系统日志」

### 页面排版 / 对齐（近几轮重点）
- 全站 `.page` 仍为 `max-width: 1120px` 居中；`main { scrollbar-gutter: stable; }` 解决「有些页面有滚动条导致切换页面左右偏 7px」；实测 18 个路由 `.page` 左边界均 333、宽度均 1120（1600 宽窗口）
- AI 助手：接口配置改全宽卡片 + 内部两列表单；下方「发送内容样例 | 隐私与数据」两列等高
- 设置：外观与显示合并为全宽卡片（内部两列）；其余卡片按「扫描方式 | 多设备同步」「已忽略的链接 | 帮助与数据」成对等高
- 恢复与撤销：操作记录 | 恢复点 两列
- 分布：左侧排行 + 右侧三张占比卡与按年份图表的仪表盘布局
- 智能整理：未配置 AI 时「怎么用 | 整理范围 + 示例方案」两列
- 时间线：收藏时间线改两列月份卡片
- 导入导出：导入卡片补说明面板；回写步骤改用 `Steps` 编号样式
- 文件夹：同排卡片等高、底部条跨两列
- `Section` 组件支持 `className`；`.tag-card/.tag-glyph/.tag-preset/.bookmark-row` 等新样式
- 标签页标签重做：带首字色块的卡片网格 + 数量胶囊（hover 显示重命名/删除）+ 预设分类描边胶囊；书签列表加分隔、hover、清除筛选

### 文档已同步
- `docs/features/overview-search.md`（`is:*` 跳过 ignored、趋势下线）
- `docs/features/insight.md`（趋势下线、报告保留）
- `docs/features/cleanup.md`（wayback 删除、层级太深文案）
- `docs/features/organize-transfer-settings.md`（audit 仅内部）
- `docs/handoff.md`（第十九至二十五轮记录）

### 改动文件清单
- `src/core/`：`search.ts`、`core.test.ts`、`features.test.ts`、`smart-folders.ts`、`storage.ts`、`types.ts`、删除 `trend.ts`、删除 `wayback.ts`
- `src/dashboard/`：`components/{CommandPalette,Guide,Sidebar}.tsx`、`pages/{AiPage,BookmarksPage,Distribution,Folders,GuidePage,OrganizePage,Overview,SafetyPage,ScanPage,SettingsPage,SmartFolders,TagsPage,Timeline,Transfer,UrlCleanPage}.tsx`、`store/app.ts`
- 其他：`src/dev/mockChrome.ts`、`src/index.css`、`docs/features/*.md`、`docs/handoff.md`

---

## 3. 回家后先做

1. `npm test && npm run typecheck && npm run build` 确认基线
2. `npm run dev` 在浏览器里实际走一遍最近改过的页面：AI 助手、设置、标签、全部书签、文件夹、失效链接、恢复与撤销、分布、时间线、导入导出、智能整理、使用指南、网址优化
3. 确认无误后提交（当前改动跨多轮，建议按主题拆 commit：下线功能 / UI 排版 / 文档；项目规则要求主会话 commit，一个 commit 只做一件事）
4. 用真实扩展加载 `dist/` 走一遍手工验收（此前一直是 Edge headless + mock 验证）

---

## 4. 还没做的（优先级参考）

### 上一份用户审查清单 `docs/handoff-user-review.md` 里仍未做的
- 全站去术语：扫描页 HTTP 码降级小字、「快照」改「网页存档」、AI 页字段说明、导入导出白话等
- 总览/侧栏部分数字口径与说明（侧栏徽标 title 说明、未扫描表述等）
- 删除/优化确认框列出具体书签名（重复书签、失效链接批量删除、文件夹删除、网址优化批量）
- 总览空状态重做：0 书签文案、加载示例数据在真实扩展中隐藏
- AI 未配置引导细化、AI 页顶部说明
- 书签导航页失效书签「已失效」标记与排末尾

### 长期 backlog（见 `docs/handoff.md` 末尾）
- 增量索引（>20k 书签）
- 真拼音首字母匹配
- 多浏览器适配 / Firefox 验收
- optional `webRequest` 捕获真实重定向链
- optional `<all_urls>` / `history` 权限在真实扩展中的引导体验
- 包体监控（当前 273KB JS / gzip 83KB，< 300KB 限制）

---

## 5. 坑

- `chrome.bookmarks.getTree()` 根节点 id 不要硬编码
- meta 一律按 `urlKey` 存，不按 bookmarkId
- 破坏性操作三件套：`askConfirm` → `snapshotBeforeChange` / op → `audit`（audit 记录保留，只是 UI 不展示）
- 扫描结果写入 `meta` 后才 `saveScanState`
- `docs/handoff.md` 里历史轮次提到的旧功能（趋势、Wayback、固定集合、系统日志）均已下线，以本文件和 `docs/features/*.md` 为准
- 旧存储 `baozi.trend` 可能残留，代码已不读取，无害
- headless 截图/自动化测试时：先 `Page.bringToFront` + `Emulation.setFocusEmulationEnabled`，否则 `document.hidden` 会让 `startViewTransition` 抛 `InvalidStateError`
- 自动化点按钮时不要点文件选择框（会挂起）；ConfirmDialog 的确认要拦截取消，避免真的改 mock 数据
