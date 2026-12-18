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

## 2026-12-18 第二轮审查（代码 + UI）
- 修复：RulesPage 硬编码根目录 id、重复 load、setRoute 后退失效、恢复点错配根目录、ScanPage 过期闭包、导入重复建目录、习惯统计未读历史显示 0%
- 删除死代码：treeNodesFromIndex、findFolderByTitlePath、isRootLevelFolder、countNodes、rootBarId、createSnapshotNow、ScoreInput.bookmarkCount
- UI（hallmark / impeccable / ui-ux-pro-max / design-taste 审核）：加 focus-visible、prefers-reduced-motion、overflow-x clip、meta-sep 分隔、icon-btn、nav-item、对比度提至 4.5:1、字号最小 12px、图标库替换 Unicode、命令面板 ↑↓ 选择、顶部栏改页标题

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

## 2026-12-18 第三轮：UI 重做（小白向 + 现代交互）
- 新色板与框线：`--frame` / `--frame-soft`，卡片 `.card` + `.card-head` + `.card-body`，`.panel` 列表，`.stat-tile`，`.tab-strip`，`.progress`
- 新增「使用指南」页（`pages/GuidePage.tsx`）：五步上手 + FAQ + 名词解释；总览加「三步搞定」引导；每页 `PageHeader` 一句人话说明
- 设置页改写：AI 助手（可选）、扫描方式收进 `<details>`、密钥/接口地址通俗标签
- 现代交互：原生 `<dialog>`（`components/Dialog.tsx`）用于确认框/引导/命令面板；`startViewTransition` 切换页面；右上角深色模式开关
- 已用 Edge headless 截图核对（1440×900）：总览 / 使用指南 / 设置 / 引导弹窗居中
- 组件：`PageHeader`、`Guide.tsx`（Steps/Tip/Section）、`Dialog`

## 2026-12-18 第四轮：去"后台感"重做
- 色板改为中性 Slate/Zinc + 单一橙色强调色（`--accent #f97316`，`--on-accent` 深色字）；浅色 `#f8fafc/#ffffff`，深色 `#0b0f17/#0e1116/#161a22/#1d222c`
- 主题设置 `settings.ui.theme: 'system' | 'light' | 'dark'`，默认跟随系统（`matchMedia` 监听）；顶栏按钮三态循环；设置页分段选择
- 侧栏分组：整理 / 分析 / 工具 / 底部（设置、使用指南、版本）；选中态橙色 12% 底 + 3px 左条
- 重画 `BaoziLogo`（橙色渐变包子 + 蒸汽 + 腮红）
- 去掉所有页面说明文字 / Tip / Section hint / 总览「三步搞定」；标题只在侧栏 + 顶栏出现一次（`PageHeader` 只渲染操作区）
- 总览按规格重排：统一 36px 数字、整理度下方改「失效 0 / 重复 0 / ...」不再写扣分公式、需要处理 2×2 无边框项 + 36px 图标底 + 胶囊状态、趋势空态虚线框
- 嵌套边框去除：`.panel` 改纯底色无边框；卡片 hover 边框变亮；自定义 8px 滚动条

## 2026-12-18 第五轮：总览细节收尾
- 页面标题+副标题移到正文顶部（`PageHeader title subtitle`，12 页统一），顶栏改为弱化小字面包屑
- 总览需要处理：全 0 时折叠为绿色健康横幅 + 四项计数；有数据时为 2×2 带淡底可点项，空项写「0 项」
- 绿色调柔（`#10b981` / 暗色 `#34d399`），进度条 5px 渐变
- 指标卡统一结构（标题 / 大数字 / footer），右上角 6% 透明度图标水印
- 趋势空态加图表图标与两行文案；「记录今天」改 `.btn-soft`
- 0 书签时显示紧凑横向三步引导条，有数据自动隐藏
- 侧栏选中竖条贴边（圆角右 3px），主题按钮 36px 与搜索框等高

## 2026-12-18 第六轮：按审查逐页修 UI
- 新增 `EmptyState` / `AiNotice` 组件；空模块改 120–160px 虚线空态；空状态合并
- 顶栏左侧改全局状态（书签数 + 上次扫描时间），主题改 3 态下拉菜单
- 总览：0 书签整理度显示 `--` + 副标题「待导入书签」；三步条改可点击快捷入口 + 完成态（有数据才显示）
- 文件夹：量词统一（个/条/份）；空文件夹加全选/删除所选工具栏；2×2 网格 + EmptyState
- 标签：AI 未配置显示 `AiNotice` banner，按钮禁用带锁；0 标签隐藏合并表单；书签空态用 EmptyState；文案全角括号
- 规则：匹配方式切换（域名/关键词/网址包含）+ 输入标签；一句话整理先预览再执行；应用规则按钮改 soft 次按钮
- 导入导出：左右对齐；JSON 合并移到导入侧；拖拽导入区；导出 HTML 主按钮其余次按钮；操作记录改名「可撤销操作记录」；操作日志改名「系统日志（高级）」折叠；恢复点独立卡片
- 设置：表单限宽 640px；密钥可切换显示；服务商联动预设模型；保存反馈「已自动保存」；测试连接内联状态；新手引导移到「帮助」
- 使用指南：返回按钮改幽灵；FAQ 带跳转链接；步骤 1 文案同步
- 危险操作统一红色（`btn-danger` / `btn-danger-solid` 确认按钮，`askConfirm(..., true)`）
- 规则模型支持 `urlContains`

## 2026-12-18 第七轮：P0 增强（闭环/任务中心/AI/规则/书签主界面/安全）
- 新增 `core/tasks.ts`（体检计数）、`core/changes.ts`（变更汇总/变更清单/导出差异/导入来源识别/判重原因）
- 导入导出：导出前差异预览 + 导出整理后 HTML / 仅导出变更清单 / JSON(version 2 + checksum) / 报告；导入来源识别；回写指引；恢复点摘要+删除
- 扫描：体检范围弹窗（6 项勾选）+ 当前 URL + 设置摘要（并发/超时/内网/重定向）；设置新增 checkIntranet/followRedirects；worker 支持
- 重复：保留策略（最早/最新/手动）+ 判重原因 + 保留更完整标题
- 标签：AI 预估弹窗（先试 10 条/全量）、自定义分类、AI 改标题对比确认、按规则本地打标签
- 规则：启用开关/上移下移/编辑/复制/删除/导入导出 JSON/干跑预览；一句话整理输出规则卡片（保存为规则/执行一次）
- 全部书签：表格列 + 域名/标签/状态筛选 + 多选批量（移动/打标签/生成规则/删除）+ 行内编辑标题/网址/标签 + 移动后询问保存规则
- 命令面板新增动作组（开始扫描/记录今天/创建恢复点/切换主题/新建规则）
- 分布：HTTPS/未贴标签/失效比例 + 按年份柱状 + 点击跳转书签筛选
- 智能文件夹：条件构建器
- 总览：加载示例数据（书签栏下「包子示例」）；指南补浏览器导出路径
- 设置：预设分类、脱敏样例、清除 AI 配置/操作记录、离线功能说明、测试延迟、Ollama/LM Studio 预设

## 2026-12-18 第八轮：预览数据 / 服务商 / 反馈 / 拆页 / 减步骤
- 开发预览：`index.html` + `src/dev/mockChrome.ts`（仅 `import.meta.env.DEV` 且无 chrome.bookmarks 时安装内存 mock），`npm run dev` 打开 http://localhost:5173/ 即有 32 条示例书签、失效/重复/标签/操作记录/恢复点/趋势/规则/智能文件夹；扩展构建不含任何示例数据
- AI 服务商新增（curl 验证接口可达）：Moonshot Kimi、智谱 GLM、硅基流动、百川、MiniMax、阶跃星辰、Groq、OpenRouter、讯飞星火、Ollama、LM Studio
- 反馈入口：`src/config.ts` 的 `FEEDBACK_EMAIL`（当前占位 your-email@example.com，需替换），侧栏底部「反馈」+ 使用指南
- 主题切换改为顶栏内联 3 段按钮（跟随系统/浅色/深色），一次点击
- 页面拆分：新增「恢复与撤销」（操作记录 + 恢复点 + 系统日志）、「AI 助手」（AI 配置 + 隐私）；导入导出只留导入导出；设置只留显示/外观/扫描/忽略/帮助
- 减少点击：AI 打标签直接执行（旁边「先试 10 条」）；失效页「开始扫描」直接开始，「选择范围」单独按钮

## 2026-12-18 第九轮：先做批次
- 扩展图标：`scripts/icon.svg` + `scripts/gen-icons.mjs`（sharp）生成 16/32/48/128 PNG 到 `public/icons/`，manifest 已写 icons；`npm run icons` 可重生成
- 每日自动快照：`store.load()` 当天没有快照且有书签时自动创建（summary「每日自动快照」）
- 拍平深层目录后清理空出来的原文件夹并写审计
- 自然语言指令预览列出前 20 条匹配书签
- 进度与取消：HTML 导入进度条；历史记录读取进度条；AI 打标签进度 + 取消（AbortController）；AI 改标题/智能整理可取消
- 全部书签列表改 @tanstack/react-virtual 虚拟滚动（去掉 300 条上限）

## 2026-12-18 第十轮：再做批次
- 同义文件夹合并：`core/similar-folders.ts`（同父目录同义名分组，含开发/Dev/编程等映射），文件夹页新增合并区（移动子项 + 删空壳 + 自动快照）
- 标签颜色：`core/tags.ts` 确定性 8 色（light/dark 各一套 `.tag-c0..7`），标签页与全部书签页生效
- 智能文件夹：可固定到侧栏（侧栏显示实时数量）；每个集合支持导出 HTML、批量移动/打标签/删除（自动快照）
- 时间线：新增整理度趋势柱状
- 恢复点逐条变更明细：Snapshot 增加 `changes`，自动/手动/恢复前快照都记录（Safety 页可展开）
- 扫描明细：正常 / 已跳过列表可展开查看（跳过原因）

## 2026-12-18 第十一轮：最后批次 + 体积优化
- 体积优化：vite alias react→preact/compat（react-dom 620KB 源码换成 preact），构建 451KB→255KB、gzip 135KB→77KB；dev 截图验证渲染正常
- 顶栏搜索框加宽到 w-80，文字与 Ctrl K 两端对齐
- 「拍平深层目录」改名「深层书签提到上一层」+ 直白说明（原文件夹名变标签）
- 拖拽移动：全部书签页书签行与目录树均可拖拽，拖到目录即移动（防拖进自身子目录）
- 多设备同步：settings.sync 开关，开启后用 chrome.storage.sync 同步 meta/rules/smartFolders/settings（API Key 不上传）
- Firefox：main.tsx 将 browser 映射为 chrome；`npm run build:firefox` 生成 dist-firefox（background.scripts + gecko id）
- 扫描：loop 原因码（无限跳转）、站点级「整个网站当前无法访问」聚合、dns/refused 标「可能需要 VPN」
- 智能整理：预览后可输入调整要求，让 AI 多轮调整分类方案

## 2026-12-18 第十二轮：侧栏重排 + 数字徽标 + UI 复查
- 侧栏重排：总览独立置顶（不再放整理里）；分组改为 书签（书签导航/全部书签）、整理（失效/重复/文件夹/标签/智能整理）、分析（分布/时间线）、工具（规则/智能文件夹/导入导出/恢复与撤销）、底部（AI/设置/指南/版本/反馈）
- 侧栏数字徽标：失效链接（死链+待确认，红）、重复书签、文件夹（空+单条）、标签（未归类）、全部书签（未扫描，灰）
- 侧栏压缩行高（nav-item 33px、分组标题 10px 上下），900px 高度可完整显示全部导航
- 总览「需要处理」奇数项最后一项跨两列
- 三步引导条加 hover 与 pointer

## 2026-12-18 第十三轮：输入框高度 + 代码优化
- 输入框：`.input` 36→42px（字号 14px）、`.search-field` 46px（书签导航搜索）、命令面板输入 44px、顶栏搜索按钮 40px
- subagent 代码优化：合并进度条组件 `components/Progress.tsx`；共享 JSON 提取/书签行格式化（ai/providers）；`isTrackingParam` 复用；HTML 导入 HREF 实体解码修复；mock 键修正；`updateMetaEntry` 走 `setMeta` 同步；扫描 worker 出错保留已完成项；恢复点恢复区分书签/文件夹删除；标签重命名/删除审计补齐；`--amber/--amber-soft/--frame` 补定义；删除 `.menu*` 等死 CSS
- 追加修复：扫描范围勾选生效、扫描完成 acknowledge 防重复 toast；AI 改标题分批全量 + 进度；按标签的 NL 指令不再错误存为关键词规则；分布「无标签/根目录」跳转筛选修正；智能整理清空目录限定在范围内

## 2026-12-18 第十四轮：UI 硬伤修复
- 图表：新增 `components/BarChart.tsx`（SVG，Y 轴刻度+网格线+数值+日期标签+hover title），用于总览趋势、时间线趋势、分布按年份；分布排行改网格三列 `域名 | 条 | N 条 · X%`
- 数字口径统一：侧栏失效徽标=打不开条数（红）、重复/文件夹/标签中性灰、全部书签=总数 32；总览待处理=6 项之和（不含未扫描），未扫描改底部弱提示条；扫描原因筛选只统计打不开+待确认，已搬家单独显示「网址已搬家」
- `flattenTree` 修复 parentId 由遍历得出（不依赖节点自带），空文件夹判定正确
- AI 未配置：智能整理主按钮禁用态改为「去设置 AI 助手」+ 三步引导与示例分类
- 滚动条 6px 细条 + scrollbar-width thin；焦点环改柔和橙（rgba .55 / .15）
- 主按钮禁用态改灰底灰字；按钮层级/徽章语义统一；侧栏/topbar 精简（topbar 只留上次扫描，主题改纯图标三段）
- 书签导航：`components/Favicon.tsx`（真实 favicon → 首字母色块兜底）、文件夹标题只显示末级+路径副标题
- 全部书签：显示方式移入筛选栏、目录树加文件夹图标与缩进线、表头加「操作」列、操作图标间距 8px+删除 hover 变红、状态胶囊统一、表格高度自适应视口
- 重复：保留项行高亮、无访问记录显示添加时间
- 文件夹：网格 items-start、书签栏顶层改细条、深层列表标数量
- 标签：合并表单折叠、预设分类可点击筛选、备注按钮 hover 显示
- 时间线：行加时间轴圆点、路径截断 hover 显示

## 上下文快照（压缩用，2026-12-18）

### 项目
- 名称：包子书签整理（MV3 扩展，Edge/Chrome；`npm run build:firefox` 出 Firefox 版）
- 仓库：本地 git，`main`；最近提交 `7571465`
- 技术栈：Vite 8 + Preact（alias react→preact/compat）+ TS strict + Tailwind v4 + zustand + @tanstack/react-virtual + lucide-react + vitest + sharp(仅生成图标)
- 体积：`dist/` JS 263KB / gzip 80KB

### 命令
- `npm test`（70 项）/ `npm run typecheck` / `npm run build`
- `npm run dev` → `http://localhost:5173/`（`src/dev/mockChrome.ts` 提供 32 条示例数据，仅 DEV 生效，不进构建）
- `npm run build:firefox` → `dist-firefox/`
- `npm run icons`（`scripts/gen-icons.mjs` 从 `scripts/icon.svg` 生成 16/32/48/128 PNG）

### 结构
- `src/core/*` 纯函数（url/tree/search/dedupe/folder/tasks/overview/changes/organize/rules/snapshots/similar-folders/tags/importexport/ai/providers/scanner/classify/storage/undo/audit/trend/report/wayback/dormant/pollute/flatten/timeline/habits）
- `src/dashboard/store/{app,ui,scan}.ts`；`lib/{chrome-bookmarks,ops,snapshot-ops,permissions,history,autoSnapshot,download}.ts`
- `src/dashboard/components/`：Sidebar、PageHeader、Dialog、EmptyState、AiNotice、Guide(Section/Steps)、BarChart、Favicon、Progress、CommandPalette、Onboarding、ConfirmDialog、Toast、ThreeState、BaoziLogo
- `src/dashboard/pages/`：Overview、LauncherPage、BookmarksPage、OrganizePage、ScanPage、Duplicates、Folders、TagsPage、Distribution、Timeline、RulesPage、SmartFolders、Transfer、SafetyPage、AiPage、SettingsPage、GuidePage
- 路由：`#/<route>`；侧栏分组：总览置顶 / 书签 / 整理 / 分析 / 工具 / 底部（AI 助手、设置、指南、版本、反馈）
- 反馈邮箱：`src/config.ts` → `FEEDBACK_EMAIL = '785454339@qq.com'`

### 关键决策
- meta 按 `urlKey` 存（不按 bookmarkId）；存储键前缀 `baozi.`
- 破坏性操作：确认 + 自动快照（`snapshotBeforeChange`）+ op（可撤销）+ audit
- 扫描在 Web Worker，结果写 `meta[urlKey].check`，`baozi.scanState` 存 pending+results
- AI：OpenAI 兼容 `/chat/completions`，BYOK，脱敏（去 query/hash/凭据），内网不上送；预设 14 家
- 同步：`settings.sync` 开关，`chrome.storage.sync` 同步 meta/rules/smartFolders/settings（不含 apiKey）
- UI 规范：中性色板 + 橙色 `#f97316` 强调；`--ok #10b981`；一屏一个主按钮；危险红；禁用灰；6px 细滚动条；主题 `system|light|dark`（顶栏三段图标一键）

### 未做（低优先级）
- optional `webRequest` 捕获真实重定向链；站点级聚合已做部分；AI 工具调用式多轮 agent；独立搜索页；自定义快捷键；窄屏侧栏折叠；本地直写回写（需 Electron/Tauri）

## 2026-12-18 第十五轮：采纳外部 UI/UX 意见
- 总览：整理度加评级与可展开扣分明细；书签栏顶层改「N 条 + 胶囊」；未扫描改进度条「已扫描 7/32」；新增「安全清理」按钮（重复按推荐保留 + 空文件夹 + 搬家网址，疑似不动，自动快照）
- 重复书签：推荐保留角标 + 人话理由（keepReason：无跟踪参数/主域名/无斜杠/https/访问最多/最早添加）+ 按钮改「保留此条，删除其余 N 条」+ toast 撤销
- 失效链接：原因加建议文案（reasonHint）；「查看快照」；顶部 5 张统计卡可点击筛选；打不开组加「重新检测」；toast 撤销
- 文件夹：单条文件夹「合并到「父文件夹」」；同类文件夹合并文案；提到顶层 title 提示可撤销；深层列表「将新增标签：X」
- 文案：AiNotice「未配置 AI 助手；不影响本地整理 / 去配置 →」（修正跳转 ai 页）；标签「全部书签 (N)」；智能整理「将处理 N 条（内网地址不会上传）」
- 视觉：重复状态胶囊紫色 badge-purple；全部书签多选栏吸底 sticky；分布条 2.5px；搜索框聚焦环 2px
- Toast 支持撤销按钮（Duplicates/Scan/Folders）

## 2026-12-18 第十六轮：网址优化
- 新增 `core/url-clean.ts`：`cleanUrl`（去掉 utm_*/fbclid/gclid/msclkid/yclid/igshid/mc_cid/mc_eid/_ga，保留其他参数与锚点）、`planUrlCleanup`
- 新增页面 `UrlCleanPage`（路由 `#/url-clean`，侧栏「整理」组「网址优化」+ 数量徽标）：列出 旧网址 → 新网址 + 移除的参数 chips，支持全选/逐条/批量优化（自动快照 + op + audit + toast 撤销）
- 测试 76 项

## 2026-12-18 第十七轮：模拟数据重做
- `src/dev/mockChrome.ts` 重写数据：59 条书签 / 18 个文件夹，覆盖：3 组重复（github/mdn/dribbble，含 http、www、utm 差异）、10 条失效（not_found/gone/dns/timeout/refused/cert/loop + dead-site 3 条触发站点级聚合）、2 条已搬家、6 条待确认（login/rate_limit/server_error/homepage/insecure/forbidden）、内网+凭据跳过、1 条已忽略、2 条空文件夹（含嵌套空子目录）、1 个单条文件夹、2 条三层深层书签、2 条散落未归类、8 条 URL 可优化、4 条规则、3 个智能文件夹（2 个固定侧栏）、2 份快照（含树与变更明细）、6 个趋势点、3 条操作记录、明确访问次数 map（部分 0 用于沉睡书签）、2021-2026 跨年份收藏时间
- 移除原 hash 随机访问次数，改为固定 visitsByUrl
