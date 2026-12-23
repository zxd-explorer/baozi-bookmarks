# Handoff

> 唯一 handoff：当前状态、未完成、发布清单、坑、最近 10 条记录。已完成版本变更归档在 `../CHANGELOG.md`；功能契约见 `contracts.md`；模块与决策见 `architecture.md`。

## 当前状态（2026-12-23）
- 版本 `0.14.0`；`dist/` 可加载到 Edge 开发者模式测试；0.14.0 新增自定义搜索引擎（Bing/Google/百度/DuckDuckGo/自定义模板，设置页去掉说明小字）与已编辑内容圆角框（显示实际改动的标题/网址）；0.13.1 批量操作栏紧贴最后勾选行；0.13.0 问题书签搜索（默认 Bing、行内搜索按钮、已编辑标记）；0.12.0 已完成 backlog 收口（大值同步分片与分片事件串行处理、触屏移动替代、HTML 解析健壮性、tab-strip/引导圆点键盘 roving、webRequest 跳转链监听收窄/异常清理、tn 单复数、manifest `_locales` 本地化、AI/Organize/Tags/Rules 卸载 abort、Popup 加载序号防竞态、background/popup/worker/scan-store 单测、smoke 每次重建产物、bench 阈值收紧、清理 4 个遗留旧文件、顶栏重叠与主题折行修复、限高面板滚动修复）；已通过 `npm test`（38 文件 257 项）、`npm run typecheck`、`npm run build`、`npm run build:firefox`、`npm run bench`；四语 18 页 × 320/390/768/1280 宽逐页审计无横向溢出/占位符残留，顶栏 320–1440 无重叠/折行；限高面板（恢复点展开变更明细等）已验证可滚动；待用户真机验收。
- `0.12.0` 新增/修复：同步存储超 8KB 自动按 generation 分片（原键存标记，`getSynced` 拼装，失败回滚新分片、旧值不坏；`App` 同步监听经 `getSynced` 还原）；书签导航每条书签和全部书签左侧非根文件夹增加「移」按钮（确认 + op + audit + 撤销，禁止移入自身/子目录）；`parseBookmarksHtml` 改标签扫描（单行多 `<DT>/<A>`、跨行、单/双/无引号属性）；`TabStrip` + `core/roving.ts` 接管全部 tab 条键盘导航（方向键/Home/End/跳过禁用项）；`webRequest` 仅 `main_frame`、注册失败回滚、60s 过期请求清理；英西词典 16 个计数模板 `单数|复数` 并切 `tn()`；manifest `default_locale=zh_CN` + `_locales` 四语；AI/Organize/Tags 卸载 abort 并忽略后续状态/toast；`smoke.test.ts` 每次构建并校验 `_locales`/popup；bench 阈值收紧。
- 版本号规则（`AGENTS.md`）：`0.0.0`，加功能第二个数字 +1，修 bug 第三个数字 +1。
- 界面多语言：中文 / 英文 / 西班牙语 / 日语，默认跟随浏览器语言，设置页「界面语言」可切换；`src/core/i18n.ts` + `i18n.{en,es,ja}.ts`（1392 条词典，含单复数形式）；manifest 名称/描述/action 标题走 `_locales` 四语。
- `0.11.1` 审计修复：存储串行写队列与同步失败提示/加载失败重试/同步结果落本地/全键 storage.onChanged 实时同步；`updateMeta/updateSettings` 去闭包覆盖；AI/扫描隐私加固（内网网段/尾点/云元数据、凭据永不上送、HTTPS 接口、重定向逐跳复检）；分享码防炸弹/字段上限/括号 URL/非 http 过滤；JSON 合并白名单+校验+恢复点+op+audit；HTML 导入过滤/复用目录/逐项容错；扫描 runToken 防并发、结果按开始时 urlKey、落盘后 acknowledge、标记跨刷新保留；空目录实时复核；批量移动/删除逐项记录；undo 逆序/note/alias/新 id 回填；恢复点 check 取新/根 id 匹配；`pendingFilter` 消费；Organize 调整只发结构；URL 清理跳过 ignored；界面统一 token/对比度/16px 移动输入/抽屉遮罩焦点陷阱/BulkBar 固定避让/Toast aria-live/长标题与四语布局/触屏合并按钮；四语 1390 条；测试 30 文件 223 项。
- `0.11.0` 新增（UX 规格阶段 2 + 3）：B2 筛选状态进 URL（`core/bookmark-query.ts` / `core/hash.ts`）；C2 `BulkBar` + `core/bulk-actions.ts`；C5 排除域名 + 抽查最久未查 50 条（`core/scan-select.ts`）；D3 确认框要点/示例/目标下拉；D4 恢复点重命名/导出导入/恢复前差异（`core/snapshots.ts`）；E2 扫描预计剩余（`core/scan-eta.ts`）；E3 `runBatch` + `BatchProgress` 批量进度可取消；A2 总览整理向导 6 步 + A3 理由含后果（`core/tasks.ts:buildCleanupSteps`）；B3 面包屑/返回上一级/搜索历史；B4 命令面板最近项；C3 `contextMenus` 网页/链接右键菜单（Chromium 无书签管理器上下文）+ `popup.html` 轻量弹窗（构建产出 `popup-*.js`）；C4 重复/网址优化行内编辑 + 批量编辑；F1 `core/run-summary.ts` 本次整理摘要 + 报告导出；F2 空状态动作；四语词典 + 权限/隐私文案同步；测试 29 文件 208 项通过。
- `0.10.0` 新增（阶段 1）：B1 跳转定位+高亮（`ui.focus` / `FocusTarget`）；A1 总览「下一步」卡（`core/next-step.ts` + `lib/scan-start.ts`）；D1 toast 计时移入组件 + 8s/3.2s + 进度条 + 悬停暂停 + `undoAll` 补齐批量撤销；D2 toast 第二行「已自动创建恢复点」提示；E1 扫描完成摘要卡（`core/scan-diff.ts` + `store/scan.lastDiff/lastDiffIds`）；C1 网址优化页批量替换 URL（`core/url-replace.ts` + `lib/ops.updateBookmarkUrlWithRecord`）。测试 20 文件 171 项。
- `0.9.0` 新增：分享码导入前预览清单（逐条勾选、新增/已存在标记、全选/只选新增/取消全选、已选计数）；导入位置可选（新建「导入的书签」或任意现有文件夹）；「同时导入标签」开关；10 条四语词条。
- `0.8.0` 调整：导入导出与恢复与撤销合并为「备份与恢复」单页（`#/transfer`，旧 `#/safety` 映射；导航 18 页；两列紧凑布局、恢复点/操作记录限高滚动）；根目录精简（删 `index.html`、`scripts/dev.mjs`，bench 配置移入 `bench/vitest.config.ts`）；「恢复与撤销」文案统一改「备份与恢复」。
- `0.7.0` 新增：离线分享支持范围选择（全部/文件夹含子文件夹/标签）+ 三种输出（分享码/纯文本清单/导出 .html）；`decodeShareInput` 自动识别码或文本清单；新增 12 条四语词条与范围/文本解析单测。
- `0.6.4` 修复：总览整理度卡片扣分统计行可换行（去掉 meta-sep 分隔符）、无待处理横幅与链接检查设置摘要行可换行。
- `0.6.3` 修复：引导弹窗多语言适配（统计胶囊换行、示意卡头部换行、浮动标签重排不压 logo 且可折行、弹窗 max-height 92vh 可滚动、移动端隐藏浮动标签）。
- `0.6.2` 修复：离线分享页布局（生成/导入分区 + 小标题、文本框加高 160/128px、长码换行、新增 2 条四语词条）。
- `0.6.1` 修复：离线分享码拆为独立页「离线分享」（`#/share`，19 页）；链接检查行内编辑 + 更新/编辑网址后清理旧检查结果；导入导出页加「创建恢复点」；多语言布局修复（顶栏 Ctrl K/搜索占位/上次扫描、链接检查左列、恢复点日期行、全部书签列宽、快照 summary 显示时翻译）；dev mock 书签事件补参数。
- `0.6.0` 新增：离线分享码 MVP（`core/share-code.ts` + 独立「离线分享」页）；商店文案与隐私政策补齐英文 / 西班牙语 / 日语版本（`docs/store/listing.md`、`privacy-policy.md`、`privacy-policy.html`、`partner-center-copy.md`）。
- 本轮 bug 修复全部完成（P0/P1/P2 + 低风险 + 修复中记录的问题），详见 `../CHANGELOG.md` 的 `0.5.2` 与下方「最近 10 条记录」。
- **接续先看**：`docs/handoff.md`（本文件）→ `docs/contracts.md`（唯一行为契约）→ `docs/architecture.md`；改动前先跑 `npm test`，改行为同步 contracts/handoff/CHANGELOG 与版本号。
- 版本号规则（`AGENTS.md`）：`0.0.0`，加功能第二个数字 +1，修 bug 第三个数字 +1。
- 界面多语言：中文 / 英文 / 西班牙语 / 日语，默认跟随浏览器语言，设置页「界面语言」可切换；`src/core/i18n.ts` + `i18n.{en,es,ja}.ts`（1390 条词典）。
- `npm test` 38 文件 / 257 项通过，`npm run typecheck`、`npm run build`、`npm run build:firefox`、`npm run bench` 通过；构建产物含 `popup.html` + `popup-*.js` 与 `_locales/` 四语；构建产物 JS 合计约 235KB gzip + CSS 约 11.4KB gzip（预算 < 300KB）。
- `0.5.0` 新增：侧栏徽标 `title`/`aria-label`；>20k 书签增量索引（`core/incremental.ts`）；拼音首字母搜索（`core/pinyin.ts`）与 >20k 字符倒排候选（`core/search.ts`）；optional `webRequest` 捕获真实跳转链（`lib/redirect-chain.ts` + `core/redirects.ts`，ScanPage 展示）；AI 上下文包 Markdown/JSON 导出（`core/ai-context.ts` + 导入导出页）；移动端 390px 18 页走查修复（`.tab-strip` 不折行滚动、`Ctrl K` 移动端隐藏、全部书签文件夹区限高 38vh）。
- 隐私政策 URL 已填进 `docs/store/partner-center-copy.md`（https://zxd-explorer.github.io/baozi-privacy/），隐私页与 `release/privacy-site/index.html` 同步为 2026-12-23 / 版本 0.12.0。
- `0.5.2` 修复批次：状态筛选国际化、Guide/预设/时间线/报告等 i18n、ignored 重复书签与安全清理、扫描忽略 op/audit、全局扫描结果回写、书签筛选清选择、重复清理最长标题、导入撤销删新建目录、标签 customTags 撤销与 AI 预览 op、切换服务商清 API Key、规则保存/导入校验、恢复点按 id 校准保留日期、跳转链重入/竞态、AI 内网 URL 硬过滤、分类总数 30、同步首次开启本地 seed、Onboarding aria-label。
- `0.5.1` 移动端/样式优化：顶栏移动端改两行 grid（143→101px，桌面保持 65px）；`page-actions` 移动端整行均分；`Section` 标题/操作区可折行；修复重复书签卡片头 badge 与删除按钮重叠、条目元信息折行、恢复与撤销快照书签数截断；移动端卡片内边距/间距收紧；扫描统计末项跨列；侧栏底部按钮加大触控高度；390px 18 页走查无溢出（320/360/768/1280 同步通过）。
- 核心基准 0.5.0 重跑 10k：`flattenTree` 103ms、`computeTaskCounts` 7.5ms、`computeOverviewData` 3.2ms、`searchText` 8.1ms（20k 走倒排 6.3ms / 50k 13.2ms）、`planUrlCleanup` 49.1ms、`groupTimeline` 4.8ms、`computeHabits` 15.6ms、`buildReport` 7.0ms；20k flatten 188ms；UI 10k 历史基准切页 66–173ms、堆 6–7MB（最近未重跑）。
- 文档收敛为 `handoff.md`（本文件）、`architecture.md`、`contracts.md` + `store/` 上架素材；不再保留 specs/plans/ADR/features 零散文档。
- 真实扩展无头冒烟（0.3/0.5 历史）已通过；0.5.1/0.5.2 验证了 `tsc`、`vitest` 15 文件 134 项、`vite build`、390/320/360/768/1280 宽 dev 页面走查、桌面 1280 截图回归与真实扩展手工验收未重跑（待真机）。商店素材已按最终 UI 重拍：6 张 1280×800 截图 + 440×280 / 1400×560 宣传图。
- 上架素材统一在 `docs/store/`（`listing.md`、`partner-center-copy.md`、`privacy-policy.html`、`logo-300.png`、宣传图与 6 张截图）；`release/` 只放临时打包与隐私站嵌套仓库（已 gitignore），不再重复存放素材。

## 后续构想（仅记录，未开工）

> 用户 2026-12 提出的想法、可行性判断与成本估算。当前只记录不实现；后续若开工，按下方版本号规则推进。

### 1. 多语言（已落地）

- 支持：中文、英文、西班牙语、日语；默认跟随浏览器语言，设置页「界面语言」可覆盖。
- 实现：`src/core/i18n.ts` + `i18n.{en,es,ja}.ts` 词典（1390 条），无第三方 i18n 库；单测守护词典覆盖/占位符/预设名；新增文案时补三语词条。
- 后续：商店文案（`docs/store/listing.md`）与隐私政策后续可出多语言版本。

### 2. Chrome / Firefox 扩展

- 现状：Chrome / Edge MV3 已可用；仓库有 `scripts/build-firefox.mjs`（生成 `dist-firefox/`），Firefox 未做真机验证。
- 主要差异与工作项：
  - manifest：`background.service_worker` → `background.scripts` + `browser_specific_settings.gecko.id`（脚本已处理）；Firefox 对 `optional_host_permissions`、`downloads`、`favicon` API 支持下限需实测（`strict_min_version: 128.0`）。
  - API：`chrome.*` 与 `browser.*` 兼容层（`main.tsx` 已有 `browser → chrome` 桥接），`promise` 返回风格差异需逐处核验。
  - 打包：Chrome 用 zip（`dist/`），Firefox 用 `web-ext build` 生成 `.xpi`/zip。
- 上架成本：Chrome Web Store 一次性 $5；Edge 免费；Firefox AMO 免费（需源码打包/审核说明）。
- 建议：先完成 Chrome/Edge 上架与手工验收，Firefox 作为 1.x 版本（版本号第二位 +1）。

### 3. 手机端展示

- 扩展本体无法在手机浏览器运行（iOS/Android 浏览器不支持 MV3 扩展）。
- 两条路：
  - A. 仅做 dashboard 响应式适配（已做侧栏抽屉、顶栏换行、触屏常显按钮），手机浏览器打开开发版/托管版做只读查看；成本低，但不触达真实书签数据。
  - B. 做只读「查看端」（导出备份上传或分享码打开），见第 4 节；成本中，需后端或本地文件。
- 已做（0.5.0/0.5.1）：无头浏览器 320/360/390/768/1280 宽遍历 18 页，无横向溢出/控制台错误；修复 tab 条折行、移动端 `Ctrl K` 残留、全部书签目录区过高、顶栏过高、重复书签头部重叠、恢复点信息截断、扫描分组标题被挤压；触屏拖拽仍需事件替代（未做）。
- 建议：分享码落地后自然带出 B。

### 4. 书签分享（独有码）—— 0.6.0 已落地 MVP

目标：用户 A 生成一段「独有码」，用户 B 输入后看到 A 的收藏（只读）。

现状参考（已有人做过的形态）：
- Raindrop.io 共享集合（云端账号 + 公开链接）；
- Pocket / Pinboard 公开列表；Are.na、Bento 频道；
- 浏览器自带「导入书签 HTML」/导出 JSON（文件级分享）；
- 二维码/短链分享（本质是云端短链 + 存储）。

可选技术路线与成本：

| 方案 | 做法 | 成本 | 隐私 | 局限 |
|---|---|---|---|---|
| A 本地分享码（MVP 推荐） | 书签 `{title,url,tags}` 压缩（如 `CompressionStream('deflate-raw')` + base64url）生成 `BZ1-...` 码；对方粘贴即解压成只读列表，一键导入 | 0 元、纯前端、无后端 | 最好（不上传） | 码长：1 条 URL ≈ 60–150 字节压缩；100 条约 4–8KB，适合复制粘贴，不适合扫码 |
| B 云端短码 | Map 码→压缩数据/对象存对象存储（Cloudflare Workers + KV/R2、Vercel、GitHub Gist） | 免费额度内 0–5 美元/月；开发 2–4 天 + 域名可选 | 中（数据上云，需端到端加密或明示） | 需要账号/运维/滥用与内容安全/合规（GDPR 删除权） |
| C 文件/二维码 | 导出 JSON/HTML 上传网盘；码内压 URL 生成二维码 | 0 元 | 最好 | 扫码容量小，几 KB 已难扫 |
| D P2P（WebRTC） | 双方同时在线直连 | 0–低 | 好 | 在线要求高、NAT 穿透复杂，不划算 |

- 建议：先 A（离线分享码，零成本和零隐私风险），后续若需要短码再叠 B（短码只是 A 的短链索引，数据模型不冲突）。
- 后续要做的事：分享范围（全部/选中文件夹/标签）、是否带上标签与备注、是否脱敏（去掉内网与本地地址）、导入前差异预览、撤销导入（复用备份机制）、分享码版本号前缀（`BZ1-` 便于以后升级格式）。
- 合规：公开分享链接需过滤内网/带凭据 URL（复用 `isIntranet`、`hasCredentials`）；隐私政策需同步更新。

### 5. AI 时代的优势与微创新

趋势判断：浏览器入口可能被 AI 助手/代理削弱，但「个人收藏与知识入口」的需求仍在，竞争点从「能存」转向「整理、可信、可迁移、可被 AI 使用」。

可做的微创新（按性价比排序）：

| 方向 | 点 | 成本 | 价值 |
|---|---|---|---|
| 本地优先 + 可撤销 | 已有：一次性撤销、恢复点、审计；强化「不上传」卖点 | 低 | 高（差异化信任） |
| AI 入口（BYOK） | 已有：打标签、改标题、智能整理、自然语言指令；加「按用途/主题做周报」「帮我找出重复主题」 | 低-中 | 高 |
| 本地导出给 AI 用 | 一键导出「AI 上下文包」（Markdown/JSON，去重+标签+摘要），或提供本地 MCP/CLI 暴露书签给桌面 AI 工具 | 中 | 高（AI 时代的新接口） |
| 分享码 | 离线分享收藏清单，零后端 | 低 | 中（传播/社交） |
| 书签订阅/变更 | 链接检查 + 时间线已有素材；可做「收藏主题趋势」「失效提醒」 | 中 | 中 |
| 语义搜索 | 本地关键词搜索已有；离线向量（transformers.js）会显著增包体，需权衡 | 高 | 中 |
| 整理建议引擎 | 基于规则 + 已有统计给出「下一步建议」 | 低 | 中 |
| 多语言 | 已落地 4 语，利于海外商店 | 已付 | 中 |

- 护城河不是功能堆砌，而是：本地优先信任 + 极简可撤销 + 打开即用的整理度反馈 + 可导出/可迁移/可分享。
- 已落地（0.5.0）：5.1 本地导出 AI 上下文包（Markdown/JSON，去重+标签+摘要，自动跳过内网/含凭据/已忽略）；手机端 390px 走查与修复。
- 下一步优先：分享码（方案 A）→ Firefox 构建与上架。

### 6. 建议排期（版本号规则下）

- `0.5.0`（已完成）：AI 上下文包导出、拼音/增量索引、跳转链、移动端走查修复。
- `0.5.1`（已完成）：移动端布局/交互优化，桌面回归。
- `0.5.2`（已完成）：状态筛选/i18n/ignored/恢复点/导入撤销/规则/AI 提示与同步等 bug 修复。
- `0.6.0`（已完成）：离线分享码 MVP（`core/share-code.ts`：`BZ1-z<base64url>` + `deflate-raw`，过滤内网/凭据/已忽略/跟踪参数，导入前预览 + 恢复点 + 可撤销 op；100 条约 1KB）+ 商店文案/隐私政策英西日三语。
- `0.6.x`：触屏拖拽替代、云端短码（可选）。
- Firefox 构建与真机验证：**用户要求暂停**，等用户明确确认后再做。

## 已完成：UX 规格阶段 2 / 阶段 3（0.11.0）

> 阶段 1（B1/A1/D1/D2/E1/C1）见 0.10.0；阶段 2（B2/C2/C5/D3/D4/E2/E3）与阶段 3（A2/A3/B3/B4/C3/C4/F1/F2）已在 0.11.0 落地，`npm test` 29 文件 208 项通过。以下保留原规格作为验收对照。执行时沿用统一约定：新增 UI 文案走 `t()`/四语词典、纯逻辑放 `core/*.ts` 配 `*.test.ts`、副作用放 `dashboard/lib/*.ts` 配测试、破坏性操作 `askConfirm + snapshotBeforeChange + op + audit`、存储键 `baozi.` 前缀、不加依赖/动画库、动效需 reduced-motion、改行为同步 contracts/architecture/handoff/CHANGELOG、每项完成后 `npm test` + `npm run typecheck` + `npm run build`（改页面结构跑 headless 冒烟）。版本号：加功能第二位 +1。

### 阶段 2（互相独立，可并行）

- **B2 筛选/搜索/文件夹进 URL**
  - 改哪里：新增 `core/bookmark-query.ts` + 测试；`store/ui.ts` 的 `parseRoute`/`toHash` 扩展；`BookmarksPage.tsx`。
  - 怎么改：`parseRoute` 仍返回 `Route`（现有测试不能破），新增 `parseBookmarkQuery(hash)` / `buildBookmarkHash(p)`（纯函数可测）；BookmarksPage 挂载时读 query 初始化 `folderId/search/domain/tag/status`；变更时 `history.replaceState(null,'',buildBookmarkHash(state))`（不触发 hashchange 跳路由）；监听 `popstate`/`hashchange` 还原；刷新后状态保持。
  - 测试：`bookmark-query.test.ts` 往返、encode/decode、缺省/非法值。
- **C2 选中后统一悬浮操作栏**
  - 改哪里：新增 `components/BulkBar.tsx`；`BookmarksPage.tsx`、`ScanPage.tsx` 接入；`index.css`。
  - 怎么改：props `{ count, actions: { label, icon?, onClick, danger?, disabled? }[], onClear }`，`position: sticky; bottom: 0`（避免与 toast 的 fixed bottom-5 重叠）；按钮显示计数（删除所选 N / 移动 N / 打标签 N / 编辑 N / 取消选择）；BookmarksPage 现有顶部批量操作接入；ScanPage 按选中项分组给动作（dead：删除/重扫/忽略/编辑；redirected：更新/忽略/编辑；needs-review：重扫/忽略/编辑）；无选中不渲染；切换筛选/分页清空选中（现有逻辑保持）。
  - 测试：纯 helper `bulkActionsFor(group, count)`（可放 `core/bulk-actions.ts` 或 `lib`）+ 测试；无 React 测试基建不强求组件测试。
- **C5 扫描抽查最久未查 + 排除域名**
  - 改哪里：新增 `core/scan-select.ts` + 测试；`Settings.scan` 加 `excludedHosts?: string[]`（默认 `[]`，同步 `DEFAULT_SETTINGS`/`store/app.ts` 合并与 sync 分支）；`SettingsPage.tsx` 扫描区 textarea；`ScanPage.tsx` 按钮；`beginScan`/`lib/scan-start.ts` 过滤。
  - 怎么改：`selectStaleBookmarks(index, meta, limit, excludedHosts)`：跳过 ignored、排除 host（等于或 `.` 结尾匹配子域）、按 `check.checkedAt ?? 0` 升序取前 limit；设置页 textarea 一行一个域名（trim/去空/小写/去重）；扫描页按钮「抽查最久没查的 50 条」；全量扫描也跳过 excluded，页面提示「已跳过 N 个域名」。
  - 测试：`scan-select.test.ts`（无 check 优先、排序、排除、忽略、limit）。
- **D3 确认框信息增强**
  - 改哪里：`store/ui.ts` 的 `ConfirmState`/`askConfirm`；`components/ConfirmDialog.tsx`；调用点 Folders.archiveBar / Folders.mergeGroup / Duplicates 单组清理 / ScanPage 批量删除与更新 / Overview.safeClean / UrlCleanPage 批量替换。
  - 怎么改：`askConfirm(text, onOk, danger?, opts?: { bullets?: string[]; sample?: string[]; select?: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void } })`；ConfirmDialog 渲染 bullets（会做什么/影响什么）、sample（前 3 条等宽截断，可 hover title）、select（可改目标文件夹）；archiveBar 改为先让用户选目标根目录（默认「其他书签」），文案给路径 + 前 3 条标题。
- **D4 恢复点命名 / 导出导入 / 恢复前预览差异**
  - 改哪里：`core/snapshots.ts` 加纯函数 + 测试；恢复点 UI 在 `Transfer.tsx`（原 SafetyPage 已合并进「备份与恢复」页）；`lib/download.ts`；i18n。
  - 怎么改：`renameSnapshot(list, id, summary)`、`exportSnapshot(snap): string`（`format:'baozi-snapshot', version:1`）、`parseSnapshot(text): Snapshot`（校验 id/tree 数组，失败抛错）、`diffSnapshot(snap, index, meta): { added, removed, changed, metaChanged }`；每行加重命名（行内 input 或 prompt 弹窗）/ 导出（`downloadText(t('包子书签恢复点.json'), exportSnapshot(s), 'application/json')`）；页头加「导入恢复点」（file input → parseSnapshot → addSnapshot，超 10 份按现有规则截断并提示）；恢复前确认框显示 diffSnapshot 结果（当前 N 条 → 快照 M 条，将新增 x / 删除 y）；旧快照无 summary key 用 `t(s.summary)` 回退原文（已有）。
  - 测试：往返、损坏 JSON、超 10 截断。
- **E2 扫描预计剩余时间**
  - 改哪里：`core/scan-eta.ts`（纯 `formatEta(done, total, elapsedMs)`）+ 测试；`store/scan.ts`；`ScanPage.tsx` 进度区。
  - 怎么改：store 记录 `startedAt`/`elapsedMs`（暂停累计不清零）；done>0 时显示 `t('预计剩余 {v0}', { v0: '2分10秒' })`（纯函数按秒/分格式化），完成后不显示。
- **E3 批量任务统一进度 + 可取消**
  - 改哪里：新增 `dashboard/lib/batch.ts` + `batch.test.ts`；新增 `components/BatchProgress.tsx`；接入 BookmarksPage（批量删除/移动/打标签）、ScanPage（删除/更新）、Duplicates、Folders（flatten/合并）、TagsPage（批量）、Overview.safeClean。
  - 怎么改：`runBatch(items, { concurrency?, worker, onProgress, signal })`：可取消、按 100ms 节流进度、取消后已处理项照常记录 op（不丢已做部分）；`BatchProgress { done, total, label, onCancel }` 复用 ProgressBar，取消按钮调 controller；取消后 toast「已取消，完成 {done}/{total}，可撤销」；`lib/ops.ts` 现有逐个调用循环不删，只在外层包 `runBatch`。
  - 测试：`batch.test.ts` 进度单调、取消停止、并发有序收集。

### 阶段 3

- **A2 整理向导**
  - 改哪里：`core/tasks.ts` 新增 `buildCleanupSteps(index, meta): CleanupStep[]`；`Overview.tsx` 现有 `allSteps`/`mini-steps` 区域替换；`next-step.test.ts` 加 steps 测试。
  - 怎么改：步骤顺序 ① 扫描链接 ② 清理重复 ③ 清空/单条文件夹 ④ 顶层收起 ⑤ 深层扁平 ⑥ 打标签；每步 `{ id, title, reason, count, done, route, canRunInline }`；`canRunInline` 复用已有执行函数（安全清理、顶层收起、重复清理），否则按钮「去处理」跳转；每步 0 条显示已完成态；跳转自动带筛选/聚焦（用 B1 的 `setFocus`）。
- **A3 每条建议带理由**
  - 改哪里：`next-step.ts`/`buildCleanupSteps` 的 `reason` 字段；各页确认框文案（配合 D3）；i18n 四语。
  - 怎么改：理由一句话说明「为什么」和「不做的后果」（如「顶层书签太多，收起后按分类更好找」）；不改数据结构。
- **B3 面包屑 + 返回上一级 + 搜索历史**
  - 改哪里：`BookmarksPage.tsx` 顶部文件夹区；`Settings.ui.recentSearches?: string[]`；`store/app.ts` 合并与默认值；`CommandPalette.tsx`；i18n。
  - 怎么改：选中文件夹时显示 `全部书签 / 开发 / 前端` 可点面包屑 + 「返回上一级」（`foldersById` 的 parentId 到 depth 0 或 `FlatFolder.path` split）；非空搜索提交/离开写入 `settings.ui.recentSearches`（去重、最多 10）；搜索框下拉或空结果显示最近 6 条，点选即搜；`core/recent.ts` `pushRecent(list, id, max)` 纯函数 + 测试；`store/app.test.ts` 合并新字段。
- **B4 命令面板最近项置顶**
  - 改哪里：`Settings.ui.recentRoutes?: string[]`（最多 5）；`CommandPalette.tsx`。
  - 怎么改：`setRoute` 时记入（`store/ui.ts` 或 App effect，避免在 store 里引 app store 循环依赖）；空输入时先列「最近」再列全部页面；复用 `core/recent.ts` `pushRecent` 并测。
- **C3 右键菜单 + 图标弹窗（单独 commit；新增权限）**
  - 改哪里：`public/manifest.json`（permissions 加 `contextMenus`；`action.default_popup: "popup.html"`）；`src/background.ts`（onInstalled 注册网页/链接菜单；contextMenus.onClicked 打开/聚焦 dashboard 带参数；用 `storage.session` 记 dashboard tabId 聚焦）；`vite.config.ts` 多入口加 `popup: 'popup.html'`；新建 `popup.html` + `src/popup/main.tsx` + `src/popup/Popup.tsx`；`core/hash.ts` 或复用 B2 `buildHash`；权限文案同步 5 处（listing 中英西日、partner-center 中英、privacy md/html 三语）。
  - 怎么改：Chrome/Edge `contextMenus` 无书签管理器上下文类型，采用合法右键网页/链接菜单「在包子书签整理中查找当前页面 / 此链接」→ `#/bookmarks?q=<url>`；书签/文件夹定位仍支持 `#/bookmarks?focus=<bookmarkId>` / `#/folders?focus=<folderId>`（弹窗/列表入口）；popup 轻量读 `chrome.bookmarks` + `chrome.storage.local`（遵守 settings.sync 读 sync 设置/meta，不加载整个 app store）：显示「失效 / 重复 / 空文件夹 / 顶层超标」四个数字（复用 `computeTaskCounts` + `barTopLevelCount`，用 `flattenTree` 构建轻量索引），按钮「打开整理」「开始扫描（跳 scan）」「创建恢复点（同 takeSnapshotNow 逻辑）」；popup 用 `t()`，语言取 `settings.ui.lang ?? 'auto'` + `navigator.language`（`resolveLang`/`setLang`）。
  - 测试：`smoke.test.ts` 断言 `manifest.permissions` 含 `contextMenus`、`action.default_popup=popup.html` 且 dist 存在时含 `popup.html` 与 `popup-*.js`；`core/hash.test.ts`；build 产物必须含 `popup.html` 与 `popup-*.js`。
- **C4 所有列表统一行内编辑 + 批量编辑**
  - 改哪里：`Duplicates.tsx`、`UrlCleanPage.tsx` 行内加「编辑」（标题/URL，参照 BookmarksPage 现有 editing 块）；`BookmarksPage.tsx` BulkBar 加「批量编辑」入口（批量设置标签 / 批量替换 URL，后者跳 C1）。
  - 怎么改：编辑保存用 `updateBookmarkWithRecord` + op + audit；URL 变更走 `updateBookmarkUrlWithRecord`（清旧 check）；输入校验 `parseHttpUrl`，无效 toast；验收：重复页/网址优化页每行有编辑，保存后 toast 可撤销。
- **F1 本次整理摘要 + 报告导出**
  - 改哪里：`core/run-summary.ts`（`buildRunSummary(before, after, ops)`）+ 测试；`store/ui.ts` 加 `lastRun?: RunSummary`；`Overview.tsx` 顶部（A1 卡片下方）可关闭摘要条。
  - 怎么改：`Overview.safeClean` 成功后计算 `computeOverviewData` before/after → `{ deleted, updated, folders, scoreBefore, scoreAfter }` 写入 `lastRun`；摘要条显示「本次：清理 N 条 / 整理度 +X」+ 按钮「导出报告」（复用 `buildMarkdownReport` + `downloadText`）+ 关闭按钮（dismiss 清空）。
- **F2 空状态带下一步动作**
  - 改哪里：`components/EmptyState.tsx` 加可选 `action?: { label: string; onClick: () => void }`；调用点 ScanPage（还没有需要处理的链接 → 去总览/扫描）、Duplicates、Folders、TagsPage、Timeline、BookmarksPage 等空状态。
  - 怎么改：只加按钮不改布局；沿用 `.btn btn-sm`。

### 阶段 1 已完成的实现备忘（便于后续复用）
- `ui.focus`（`FocusTarget`：scan-group / bookmark / folder / dup-group，页面消费后 `setFocus(null)`；`folder` 的 `__bar__` 指文件夹页「批量收起」区）；`.row-highlight` 1.2s 淡出，reduced-motion 静态描边。
- `core/next-step.ts` `pickNextStep` + Overview 下一步卡；`lib/scan-start.ts` `startFullScan`（顶栏与总览共用）。
- Toast 计时在 `Toast.tsx`（`pushToast` 只入队，不再 setTimeout）；`toastDuration`（action 8000 / 普通 3200）；`ToastItem.hint`；`lib/undo-many.ts` `undoAll`。
- `core/scan-diff.ts` + `store/scan.before/lastDiff/lastDiffIds` + ScanPage 摘要卡（删除/更新/忽略/查看详情）。
- `core/url-replace.ts` + `lib/ops.updateBookmarkUrlWithRecord` / `clearCheckForUrlChange` + UrlCleanPage 批量替换区块。

## 未完成（集中，给下一个 session）
- **0.14.0 已完成**：自定义搜索引擎（含自定义模板）+ 设置页去掉说明小字；已编辑内容圆角框（`editedChanges`，只显示当前有效改动）；问题书签搜索与行内批量栏；0.12.0 backlog 已收口；无待做代码项。
- **用户真机验收（唯一阻塞项）**：扫描权限弹窗与结果、AI 测试连接（可选 Key）、导入 HTML（含旧版单行/单引号文件）、拖拽移动与新增「移」按钮、撤销/恢复、离线分享码生成/解析/导入、右键菜单/popup、批量取消、恢复点导入导出、URL 筛选刷新保持、tab 条方向键、四语界面抽查、搜索引擎设置切换（Bing/Google/百度/DuckDuckGo/自定义模板）与问题书签搜索新标签、编辑后「已编辑」按钮与改动内容圆角框、勾选后行内批量操作栏位置；未验收前不要打 tag。
- **正式发版（验收后）**：打 `v0.14.0` tag（本地当前只有 `v0.3.0`/`v0.3.0-rc1`）并提交商店审核；主仓与隐私站嵌套仓本轮已提交并推送（隐私仓提交 `ea6b21f`）；验收后再打 tag；商店后台还需手动填写隐私政策 URL https://zxd-explorer.github.io/baozi-privacy/（文案已写入 `docs/store/partner-center-copy.md`）。
- **隐私站嵌套仓**：`release/privacy-site/index.html` 已同步 2026-12-23 / 0.12.0，已本地提交（commit `11ab15a`）；`git push` 因网络连接被重置未成功，待网络恢复后推送并确认 Pages 刷新（不在主仓）。
- **Firefox（暂停）**：用户明确暂停真机验证；`npm run build:firefox` 已确认可产出 `dist-firefox/`（含 `_locales/`、`browser_specific_settings`），待用户确认后再做真机。
- **可选后续**：云端短码（基于 `BZ1-` 码加云存储索引，需后端，本轮不做）。
- **开发约束**：不新增零散 md（只维护本文件、`contracts.md`、`architecture.md`、`docs/store/`）；版本号 `0.0.0` 加功能第二位 +1、修 bug 第三位 +1（同步 package/manifest/config/CHANGELOG/商店文案/隐私页 chip）；权限保持最小化（`history`/`webRequest`/`<all_urls>` 仅 optional）；破坏性操作必须有确认 + 恢复点 + op + audit。

## 发布清单（Edge / Chrome）
### 技术与验证
- [x] `npm test`、`npm run typecheck`、`npm run build`、`npm run build:firefox`、`npm run bench` 通过（38 文件 257 项）
- [x] 真实扩展无头冒烟：`msedge --headless=new --load-extension=dist`，18 个页面加载正常、无控制台报错
- [x] 真实扩展基础功能：读到真实 `chrome.bookmarks`、重复检测、URL 优化列表、创建恢复点写入 `chrome.storage`
- [ ] 0.12.0 真机手工验收（扫描权限与结果、AI 测试连接、导入 HTML、拖拽与新增移按钮、撤销/恢复、分享码、右键菜单/popup、tab 方向键）
- [x] `src/dev/mockChrome.ts` 不进入生产构建；`manifest.json` 无 `key`/`update_url`，`history`/`webRequest` 为 optional；`_locales/` 四语随产物复制
- [x] 提交改动并打 `v0.3.0-rc1` tag
- [x] 0.13.0 改动已提交并推送；待验收后打 `v0.13.0` tag

### 视觉与资产
- [x] 左上角为带边框的「包子」文字框（`BaoziLogo.tsx`）；扩展图标为橙底圆角框 +「包子」PNG（`npm run icons`）
- [x] 检查 `public/icons/` 生成并进入 `dist/icons/`
- [x] 商店截图（1280×800，6 张）：`docs/store/screenshots/01-overview.png` ～ `06-guide.png` 已按最终 UI 重拍
- [x] 宣传图：`docs/store/promo-small-440x280.png`（440×280）、`docs/store/promo-marquee-1400x560.png`（1400×560）已重拍

### 商店文案与合规
- [x] 商店文案：`docs/store/listing.md`
- [x] 隐私政策：`docs/store/privacy-policy.md` + 自包含单文件 `docs/store/privacy-policy.html`（图标已内联，可直接上传托管）
- [x] 隐私政策托管为公开可访问 URL：https://zxd-explorer.github.io/baozi-privacy/（已可访问 200）
- [x] 把隐私政策 URL 填进 `docs/store/partner-center-copy.md`
- [ ] 商店后台填写隐私政策 URL：https://zxd-explorer.github.io/baozi-privacy/
- [x] 权限说明与隐私披露见 `docs/store/listing.md`

## 已知坑 / 约束
- 根节点 id 不硬编码；meta 按 `urlKey` 存，不按 bookmarkId。恢复点根目录匹配优先按快照 id（跨语言稳定），标题兜底。
- 存储写入统一走 `core/storage.ts` 队列；页面更新 meta/settings 用 `updateMeta/updateSettings`（读 getState 最新值），不要用渲染闭包整表写回；`storage.onChanged` 监听全 `baozi.*` 键。
- 同步大值由 `core/storage.ts` 分片（`setSynced` 超 8KB 自动写 `baozi.<key>.chunk.<gen>.<i>` + 原键标记）；读取必须用 `getSynced`，同步监听事件里不要直接信任 `change.newValue`（可能是标记），要经 `getSynced` 取完整值；`background` 仍只监听 local settings。
- 所有 tab-strip 用 `components/TabStrip.tsx`（`core/roving.ts`），不要新增裸 `<div className="tab-strip" role="tablist">`；`t()` 不得用于英西词典含 `单数|复数` 的计数键，改用 `tn(n, key, vars?)`；新增计数文案在英/西给两段式。
- 内网判定 `isIntranet` 覆盖尾点/localhost 子域/云元数据/CGNAT；AI 无论 privacy 开关都跳过 credentials；AI 接口强制 HTTPS（localhost http 例外）；扫描重定向逐跳校验；分享码有输入/解压/字段上限；JSON 导入白名单+校验+恢复点+op+audit；HTML 导入过滤非 http 并复用子目录。
- 界面规范：断点 480/640/1024；移动输入 16px；Dialog 最大高 92vh 滚动；BulkBar 改为选中行下方行内显示（`.bulk-bar-inline`，`lastSelectedId` 定位）；抽屉遮罩/ESC/inert/焦点陷阱；触屏合并标签按钮、Launcher 书签与全部书签文件夹树「移」按钮已补。
- 顶栏约束：`.topbar-right` 必须 `flex:1 1 auto` 且 `.topbar-right > .tab-strip` / `.topbar-tools` 不收缩；`≤1023px` 隐藏 `.topbar-lastscan` 与 `.topbar-scan-label`；改顶栏后回归桌面 65px、移动两行 101px 与四语 320–1440 宽无重叠。（0.12.0 截图重叠问题根因）
- 控件层级约束：`.input` 基础样式必须在 `@layer components` 内（否则非分层规则会压过 Tailwind 的 `sm:w-* / min-h-* / py-*`）；新增表单控件优先使用工具类控制宽高，别再往非分层 `.input` 加宽度；紧凑工具栏输入用 `min-h-9 sm:min-h-[30px] py-1 text-xs` 与 `btn-sm` 对齐。
- 滚动面板约束：非分层自定义样式（如 `.panel { overflow:hidden }`）优先级高于 Tailwind 分层 `overflow-*` 工具类，直接写 `className="panel max-h-72 overflow-y-auto"` 会被裁切；已在 CSS 显式加 `.panel.overflow-auto/.overflow-y-auto/.overflow-x-auto`，新增限高面板优先加 `overflow-y-auto` 并验证 computed `overflowY==='auto'`（回归：恢复点展开变更明细、可撤销记录、分享预览、网址优化、整理预览、确认框示例）。
- Chrome/Edge 的 `contextMenus` 不支持书签管理器上下文（无 `bookmark`/`folder` 类型，`OnClickData` 也无 `bookmarkId`）；C3 已按网页/链接菜单落地并通过 `info.pageUrl` / `info.linkUrl` 打开 `#/bookmarks?q=<url>`，不要再写非法的 bookmark/folder contexts，也不要在无 tabs 权限时依赖 `tab.url`（dashboard 聚焦用 `baozi.dashboardTabId` + `storage.session`）。
- 破坏性操作：确认框 + 自动恢复点 + `ops`（可撤销）+ `audit`（内部记录，不在 UI 展示）。
- `src/dev/mockChrome.ts` 仅 DEV 生效；生产空状态不出现「加载示例数据」。
- 禁用旧版文案「体检 / 健康度 / 一键更新」；文案避免「不上送 / 完全离线」这类拗口说法。
- Edge headless 测试先 `Page.bringToFront` + `Emulation.setFocusEmulationEnabled`；不要点文件选择框；确认框拦截取消。
- 页面统一 `max-width: 1120px` 居中 + `main { scrollbar-gutter: stable }`；标签页结果最多渲染 100 条；toast 最多 5 条并去重。
- 移动端断点 640px；桌面断点 1024px。改移动样式一律放进 `@media (max-width: 640px)`，避免影响桌面；顶栏移动端用 grid areas + `display: contents`，改结构后需回归 1280px 顶栏高度（应为 65px）与 390px 两行布局。
- `npm run bench` 跑核心性能基准；`npm run icons` 重新生成图标。
- 文档只维护 3 个文件 + `docs/store/`；改行为同步 `docs/contracts.md`，改状态/坑/待办同步本文件，不新增零散 md。
- 根目录入口：`dashboard.html` 主页面入口（dev `/` 由 `vite.config.ts` 中间件重写到 `/dashboard.html`）+ `popup.html` 扩展图标弹窗入口；`npm run bench` 用 `bench/vitest.config.ts`。
- 备份与恢复页（`Transfer.tsx`）已合并原恢复与撤销页；`#/safety` 旧链接由 `parseRoute` 映射到 `transfer`。
- toast 计时只在 `Toast.tsx`（`pushToast` 不再 setTimeout）；新增 toast 操作后别忘了 `{ label: t('撤销'), run }` 与可选 hint；改网址统一用 `updateBookmarkUrlWithRecord`。
- `ui.focus` 由任务卡/跳转按钮设置（`nonce` 区分重复点击），页面消费后 `setFocus(null)`；`folder` 焦点用 `__bar__` 指文件夹页「批量收起」区域。
- `webRequest` 仅 optional（扫描时与 host 一起申请，拒绝仍可扫描但无跳转链）；拼音首字母依赖 `Intl.Collator`（Edge/Node 正常，无 ICU 时仅 ASCII 首字母）；>20k 增量索引某事件失败自动回落全量 `reload`。
- `ignored` 书签现在全局排除在重复分组/重复计数/任务/报告/安全清理之外；扫描忽略与设置页取消忽略都会写 `meta` op + audit（可撤销）。新增任何统计/清理逻辑必须先过滤 `meta[urlKey].ignored`。
- 扫描完成结果由 App 全局 effect 统一写回 `meta.check`（不依赖 ScanPage 挂载）；扫描起点在 TopbarScan 与 ScanPage，两处都走 `requestScanPermissions()`（host + optional webRequest）。
- 恢复点 `restoreSnapshot` 现在按 id 校准当前树：现存节点保留 id/dateAdded，缺失节点重建（Chrome API 无法设置 `dateAdded`，重建节点时间为当前）；新增恢复/书签操作须经 `lib/snapshot-ops.ts`。
- 多设备同步首次开启会把本地 meta/rules/smartFolders/settings 上传 sync；已开启时 `load()` 读 sync 值覆盖本地；改同步逻辑先看 `store/app.ts` 与 `store/app.test.ts`。
- AI 预设切换会清空旧 `apiKey`；AI 提示词构造器（`core/organize.ts:bookmarkLine`、`core/ai/providers.ts:formatItems`）对内网地址硬返回空/过滤，不要回退 `redactUrl`；`webRequest` 跳转链 `onBeforeRequest` 重入不覆盖原 requestId 链。
- 规则导入走 `sanitizeRules`；自然语言保存规则走 `ruleMatchFromFilter`（site+text 同时保留，folder/tag/is 拒绝）；标签改名/删除/合并撤销依赖 op 的 `customTagsBefore/After` + `restoreCustomTags`。
- 离线分享码 `core/share-code.ts`：`BZ1-` + 模式字符（`z` = `deflate-raw`，`r` = 原文）+ base64url；解码校验版本/结构并丢弃非 http(s) 地址；导入走「导入的书签」根目录（新建则记入 import op），有标签时额外写一条 tag op，两者均可撤销；修改格式必须保留 `BZ1-` 前缀与版本字段；页面在独立路由 `#/share`（`SharePage.tsx`）。
- 扫描页 `applyUpdate`：改网址时清旧 `urlKey` 的 check 并记 meta op，避免同一 urlKey 残留；行内编辑用同一函数。
- 快照 `summary`/`changes` 存中文源 key，显示用 `t()`；新增快照 summary 不要再传 `t(...)`。
- 问题书签搜索/编辑：引擎设置 `settings.ui.searchEngine`（默认 `bing`，可 `custom` + `customSearchUrl` 模板，用 `normalizeSearchEngine` 归一化）；需要搜索按钮的页面用 `BookmarkSearchButton`；保存编辑后写 `meta[urlKey].editedAt/editedTitle/editedChanges`（`core/edited.ts` 维护，不要按 bookmarkId 存）；`BookmarkEditedBox` 用 `visibleEditedChanges` 只展示当前仍有效的改动字段。

## 最近 10 条记录

0. **0.14.0 自定义搜索引擎与已编辑内容圆框**：设置页搜索引擎增加自定义模板（`{query}`/`%s`，非法回退 Bing）并移除说明小字；`core/edited.ts` 合并记录 `editedChanges`；链接检查/重复书签/网址优化/全部书签行内用绿色圆角框展示已编辑的标题/网址（只显示当前仍为改动后值的字段）；测试 38 文件 257 项
1. **0.13.1 批量操作栏就近显示**：扫描页/全部书签 BulkBar 改为紧贴最后勾选行下方的行内栏（`.bulk-bar-inline`，`lastSelectedId`），折叠网站时挂站点面板头下；去除固定底栏遮挡与长距离鼠标移动；测试 37 文件 253 项
2. **0.13.0 问题书签搜索与编辑标记**：新增 `core/search-engine.ts`（Bing/Google/百度/DuckDuckGo，默认 Bing，非法值回退）；设置页「外观与显示」新增搜索引擎四选一；链接检查/重复书签/网址优化「编辑」旁新增「搜索」按钮，用书签名称（空则 URL）在新标签页搜索；保存标题/URL 编辑（含扫描页更新重定向）写 `meta[urlKey].editedAt/editedTitle`，按钮标为「已编辑」（仍可再次搜索）；扫描页/全部书签 BulkBar 改为紧贴最后勾选行的行内栏（折叠网站回退站点头下）；四语 7 条词典；测试 37 文件 253 项
3. **0.12.0 backlog 收口与交付准备**：同步存储超 8KB 自动 generation 分片 + 回滚/清理 + `App` 分片子键/标记事件串行还原；书签导航书签与全部书签文件夹树加触屏「移」按钮（确认/op/audit/撤销，排除自身/父级/子目录）；`parseBookmarksHtml` 改标签扫描支持单行多 DT 与单/双/无引号属性；`TabStrip` + `core/roving.ts` 全站 tab 条与引导圆点方向键/Home/End/roving tabindex；`webRequest` 仅 `main_frame` + 注册回滚 + 60s 过期清理；16 个计数模板接入 `tn()` 与英西单复数词典；manifest `default_locale=zh_CN` + `_locales` 四语；AI/Organize/Tags/Rules 卸载 abort/忽略结果、Popup 加载序号防竞态；新增 background/popup data/worker/scan store/storage/roving 单测（36 文件 250 项）、smoke 每次重建并校验 `_locales`、bench 阈值收紧；删除 4 个遗留未跟踪旧文件；顶栏 `.topbar-right flex:1` + 不缩放的 tab/工具组 + ≤1023 隐藏次要素修复截图重叠与主题折行，四语 18 页 × 多宽审计通过；`.panel.overflow-*` 显式放行滚动修复变更明细等限高面板被裁剪；版本 0.12.0 同步各端
4. **0.11.1 审计修复**：存储串行写/全键实时同步/加载失败重试；AI 与扫描隐私安全加固；分享码/JSON/HTML 导入上限与白名单；扫描 runToken/结果映射/落盘顺序/标记持久；空目录删除复核、undo 逆序与新 id 回填、恢复点 check 新值与根 id 匹配；界面 token/对比度/移动抽屉/BulkBar/Toast/四语布局与 a11y 修复；测试 30 文件 223 项
5. **0.11.0 UX 阶段 2/3**：B2 URL 筛选状态 + 面包屑/搜索历史/最近路由；C2 BulkBar 批量栏；C5 排除域名 + 抽查最久 50 条；D3 确认框要点/示例/下拉；D4 恢复点重命名/导出导入/差异预览；E2 扫描 ETA；E3 runBatch 批量进度取消接入全部书签/扫描/重复/文件夹/标签/总览；A2 总览整理向导 + A3 理由；C3 contextMenus 网页/链接右键菜单 + popup 弹窗（manifest/vite/background/popup + 文档权限说明）；C4 重复/网址优化行内编辑 + 批量编辑；F1 本次整理摘要；F2 空状态动作；四语词典补齐；29 文件 208 项测试通过
6. **0.10.0 阶段 1 体验改进**：B1 focus/highlight（ScanPage 展开分组、BookmarksPage 定位虚拟行、Folders/Duplicates 定位高亮）；A1 `core/next-step.ts` + Overview 行动卡 + `lib/scan-start.ts` 复用；D1 Toast 计时迁入组件、8s/3.2s、进度条、暂停、`undoAll` 与各页撤销/提示补齐；D2 toast hint；E1 `core/scan-diff.ts` + `store/scan.before/lastDiff` + 扫描摘要卡一键处理；C1 `core/url-replace.ts` + UrlCleanPage 批量替换 + `ops.updateBookmarkUrlWithRecord`（ScanPage 复用）；新增 next-step/scan-diff/url-replace/undo-many 测试（171 项）；dev 实测下一步卡、网址替换 17 条 + 撤销 + 备份提示
7. **0.9.0 分享码导入预览与选择**：解析后条目清单（前 200 条渲染 + 总数提示、新增/已存在徽标、逐条勾选、默认勾新增、全选/只选新增/取消全选、已选计数）；导入位置下拉（新建「导入的书签」或现有文件夹）；同时导入标签开关；确认框显示目标；10 条四语词条；dev 实测解析 51 条→选 2 条导入、选「书签栏」为目标导入 51 条均成功
8. **0.8.0 合并页面 + 根目录精简**：导入导出与恢复与撤销合并为「备份与恢复」（`#/transfer`，`#/safety` 映射；导航 18 页）；紧凑两列布局（导入/导出差异预览、恢复点/可撤销记录限高滚动、导出按钮两列、差异预览 3 列）；删 `index.html`（dev 中间件重写）与 `scripts/dev.mjs`、bench 配置移入 `bench/vitest.config.ts`；「恢复与撤销」文案统一改「备份与恢复」；新增 `parseRoute` 映射单测
9. **0.7.0 离线分享范围选择 + 三种输出**：`collectShareItems` 支持 `ShareScope`（all/folder/tag，文件夹含子文件夹）；`SharePage` 顶部范围下拉 + 本范围计数；同一范围可生成 `BZ1-` 分享码、复制纯文本清单（`buildShareText`）、导出 `.html`（`serializeBookmarkListHtml`）；导入框 `decodeShareInput` 同时接受分享码与文本清单（宽松解析、去重）；12 条四语词条；单测 144 项通过；dev 实测文件夹范围 51→25 条、文本清单解析预览正常
