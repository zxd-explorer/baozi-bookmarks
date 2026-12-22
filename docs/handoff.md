# Handoff

> 唯一 handoff：当前状态、未完成、发布清单、坑、最近 10 条记录。已完成版本变更归档在 `../CHANGELOG.md`；功能契约见 `contracts.md`；模块与决策见 `architecture.md`。

## 当前状态（2026-12-22）
- 版本 `0.10.0`；`dist/` 可加载到 Edge 开发者模式测试；主仓库与 `baozi-privacy` 均已提交并推送（`main`）。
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
- 界面多语言：中文 / 英文 / 西班牙语 / 日语，默认跟随浏览器语言，设置页「界面语言」可切换；`src/core/i18n.ts` + `i18n.{en,es,ja}.ts`（1129 条词典）。
- `npm test` 16 文件 / 139 项通过，`npm run typecheck`、`npm run build` 通过；构建产物 JS 约 183KB gzip + CSS 约 10.5KB gzip（预算 < 300KB）。
- `0.5.0` 新增：侧栏徽标 `title`/`aria-label`；>20k 书签增量索引（`core/incremental.ts`）；拼音首字母搜索（`core/pinyin.ts`）与 >20k 字符倒排候选（`core/search.ts`）；optional `webRequest` 捕获真实跳转链（`lib/redirect-chain.ts` + `core/redirects.ts`，ScanPage 展示）；AI 上下文包 Markdown/JSON 导出（`core/ai-context.ts` + 导入导出页）；移动端 390px 18 页走查修复（`.tab-strip` 不折行滚动、`Ctrl K` 移动端隐藏、全部书签文件夹区限高 38vh）。
- 隐私政策 URL 已填进 `docs/store/partner-center-copy.md`（https://zxd-explorer.github.io/baozi-privacy/），隐私页同步为 2026-12-22 / 版本 0.5.2。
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
- 实现：`src/core/i18n.ts` + `i18n.{en,es,ja}.ts` 词典（1129 条），无第三方 i18n 库；单测守护词典覆盖/占位符/预设名；新增文案时补三语词条。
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

## 未完成（集中，给下一个 session）
- **用户手工验收**：扫描权限弹窗与结果、AI 测试连接（可选 Key）、导入 HTML、拖拽移动、撤销/恢复、离线分享码生成/解析/导入；未验收前不要打 tag。
- **正式发版**：验收后打 `v0.10.0` tag（本地当前只有 `v0.3.0`/`v0.3.0-rc1`）并提交商店审核；隐私政策 URL 已写入 `docs/store/partner-center-copy.md`（https://zxd-explorer.github.io/baozi-privacy/），商店后台还需手动填写同一 URL，并同步隐私站版本 chip（`release/privacy-site/` 嵌套仓，不在主仓提交）。
- **Firefox（暂停）**：用户明确要求暂不做，等确认后再做；脚本 `npm run build:firefox` 保留未动。
- **其他 backlog**：手机端触屏拖拽替代（当前以按钮操作为主）；云端短码（可选，基于 `BZ1-` 码加云存储索引）。
- **开发约束**：不新增零散 md（只维护本文件、`contracts.md`、`architecture.md`、`docs/store/`）；版本号 `0.0.0` 加功能第二位 +1、修 bug 第三位 +1（同步 package/manifest/config/CHANGELOG/商店文案/隐私页 chip）；权限保持最小化（`history`/`webRequest`/`<all_urls>` 仅 optional）；破坏性操作必须有确认 + 恢复点 + op + audit；用户要求修复 bug 时先记录新发现的问题、整体完成后再统一处理。

## 发布清单（Edge / Chrome）
### 技术与验证
- [x] `npm test`、`npm run typecheck`、`npm run build` 通过
- [x] 真实扩展无头冒烟：`msedge --headless=new --load-extension=dist`，18 个页面加载正常、无控制台报错
- [x] 真实扩展基础功能：读到真实 `chrome.bookmarks`、重复检测、URL 优化列表、创建恢复点写入 `chrome.storage`
- [ ] 真实扩展手工验收（扫描权限与结果、AI 测试连接、导入 HTML、拖拽、撤销/恢复）
- [x] `src/dev/mockChrome.ts` 不进入生产构建；`manifest.json` 无 `key`/`update_url`，`history`/`<all_urls>` 为 optional
- [x] 提交改动并打 `v0.3.0-rc1` tag
- [x] 0.5.2 改动已提交并推送（`main` 远端同步，含 `baozi-privacy`）
- [ ] 待用户手工验收后打 `v0.5.2` tag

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
- 根节点 id 不硬编码；meta 按 `urlKey` 存，不按 bookmarkId。
- 破坏性操作：确认框 + 自动恢复点 + `ops`（可撤销）+ `audit`（内部记录，不在 UI 展示）。
- `src/dev/mockChrome.ts` 仅 DEV 生效；生产空状态不出现「加载示例数据」。
- 禁用旧版文案「体检 / 健康度 / 一键更新」；文案避免「不上送 / 完全离线」这类拗口说法。
- Edge headless 测试先 `Page.bringToFront` + `Emulation.setFocusEmulationEnabled`；不要点文件选择框；确认框拦截取消。
- 页面统一 `max-width: 1120px` 居中 + `main { scrollbar-gutter: stable }`；标签页结果最多渲染 100 条；toast 最多 5 条并去重。
- 移动端断点 640px；桌面断点 1024px。改移动样式一律放进 `@media (max-width: 640px)`，避免影响桌面；顶栏移动端用 grid areas + `display: contents`，改结构后需回归 1280px 顶栏高度（应为 65px）与 390px 两行布局。
- `npm run bench` 跑核心性能基准；`npm run icons` 重新生成图标。
- 文档只维护 3 个文件 + `docs/store/`；改行为同步 `docs/contracts.md`，改状态/坑/待办同步本文件，不新增零散 md。
- 根目录入口：`dashboard.html` 是唯一 HTML 入口（dev `/` 由 `vite.config.ts` 中间件重写到 `/dashboard.html`）；`npm run bench` 用 `bench/vitest.config.ts`。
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

## 最近 10 条记录

0. **0.10.0 阶段 1 体验改进**：B1 focus/highlight（ScanPage 展开分组、BookmarksPage 定位虚拟行、Folders/Duplicates 定位高亮）；A1 `core/next-step.ts` + Overview 行动卡 + `lib/scan-start.ts` 复用；D1 Toast 计时迁入组件、8s/3.2s、进度条、暂停、`undoAll` 与各页撤销/提示补齐；D2 toast hint；E1 `core/scan-diff.ts` + `store/scan.before/lastDiff` + 扫描摘要卡一键处理；C1 `core/url-replace.ts` + UrlCleanPage 批量替换 + `ops.updateBookmarkUrlWithRecord`（ScanPage 复用）；新增 next-step/scan-diff/url-replace/undo-many 测试（171 项）；dev 实测下一步卡、网址替换 17 条 + 撤销 + 备份提示
1. **0.9.0 分享码导入预览与选择**：解析后条目清单（前 200 条渲染 + 总数提示、新增/已存在徽标、逐条勾选、默认勾新增、全选/只选新增/取消全选、已选计数）；导入位置下拉（新建「导入的书签」或现有文件夹）；同时导入标签开关；确认框显示目标；10 条四语词条；dev 实测解析 51 条→选 2 条导入、选「书签栏」为目标导入 51 条均成功
2. **0.8.0 合并页面 + 根目录精简**：导入导出与恢复与撤销合并为「备份与恢复」（`#/transfer`，`#/safety` 映射；导航 18 页）；紧凑两列布局（导入/导出差异预览、恢复点/可撤销记录限高滚动、导出按钮两列、差异预览 3 列）；删 `index.html`（dev 中间件重写）与 `scripts/dev.mjs`、bench 配置移入 `bench/vitest.config.ts`；「恢复与撤销」文案统一改「备份与恢复」；新增 `parseRoute` 映射单测
3. **0.7.0 离线分享范围选择 + 三种输出**：`collectShareItems` 支持 `ShareScope`（all/folder/tag，文件夹含子文件夹）；`SharePage` 顶部范围下拉 + 本范围计数；同一范围可生成 `BZ1-` 分享码、复制纯文本清单（`buildShareText`）、导出 `.html`（`serializeBookmarkListHtml`）；导入框 `decodeShareInput` 同时接受分享码与文本清单（宽松解析、去重）；12 条四语词条；单测 144 项通过；dev 实测文件夹范围 51→25 条、文本清单解析预览正常
4. **0.6.4 总览统计行多语言换行**：`.stat-tile .footer` 加 `flex-wrap` + `gap: 4px 12px`；总览扣分统计行、无待处理横幅、链接检查设置摘要行去掉 `meta-sep` 改可换行 flex；en/es 桌面 + 390 移动端截图确认无挤压
5. **0.6.3 引导弹窗多语言适配**：`.onboard-stats` 改 flex 换行（西语统计胶囊不再溢出）、`.onboard-mock-head` 允许换行、`.onboard-float` 允许折行并重排到顶部/底部两端（不再压住欢迎页 logo）、弹窗 `max-height: 92vh` 可滚动、≤700px 隐藏浮动标签；4 语言 × 3 步 × 1280/390 截图走查
6. **0.6.2 离线分享页布局**：生成/导入分区 + 小标题（「分享给别人」/「导入别人的分享码」），生成码框 `!min-h-40`（160px，之前 `.input` 的 min-height 压过 Tailwind `min-h-*` 导致只有 68px）、导入框 `!min-h-32`（128px），长码自动换行；新增 2 条四语词条；dev 截图确认
7. **0.6.1 交互与多语言修复**：离线分享独立页 `SharePage`（`#/share`，导航 19 页）；链接检查行内编辑（标题/网址）+ 更新/编辑后清旧检查结果（meta op）；导入导出页加「创建恢复点」（`takeSnapshotNow`）；顶栏 `.kbd` 不换行、搜索占位与上次扫描文案缩短、链接检查左列 168px 不截断、恢复点日期行可换行、全部书签列宽调整（标题列 99→更宽）、快照 summary/changes 显示时 `t()`；dev mock 书签事件补参数；4 语言 × 19 页 × 1280/390 无横向溢出（headless 走查）
8. **0.6.0 离线分享码 MVP + 商店多语言**：新增 `core/share-code.ts`（`collectShareItems` 跳过 ignored/内网/凭据、去跟踪参数、按 urlKey 合并；`encodeShareCode` 输出 `BZ1-z<base64url>` deflate-raw；`decodeShareCode` 校验并丢弃非 http 地址）+ `share-code.test.ts`；导入导出页「离线分享码」区（生成/复制/解析预览/只导入没有的/确认导入走恢复点 + import op + tag op + audit）；i18n 新增 14 条四语；`docs/store/` listing/partner-center-copy/privacy-policy.md/html 补英/西/日版本，版本同步 0.6.0。Firefox 按用户要求暂停。
9. **0.5.2 Bug 修复批次**：P0 书签状态筛选稳定码、GuidePage/预设/时间线/报告 i18n、ignored 重复书签与安全清理、扫描忽略/取消忽略 op+audit；P1 选择态清空、后台扫描结果全局回写、时间线本地化、AI 密钥切换清空；P2 导入撤销删新建目录、标签 customTags 撤销、规则 NL 保存/sanitize、恢复点按 id 校准保留 dateAdded；低风险：跳转链重入/竞态、AI 内网 URL 硬过滤、分类总数 30；另修复记录中的 Onboarding aria、同步首次开启 seed、AI 标签预览 op、重复清理最长标题