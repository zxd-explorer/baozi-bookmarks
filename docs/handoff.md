# Handoff

> 唯一 handoff：当前状态、未完成、发布清单、坑、最近 10 条记录。已完成版本变更归档在 `../CHANGELOG.md`；功能契约见 `contracts.md`；模块与决策见 `architecture.md`。

## 当前状态（2026-12-21）
- 版本 `0.4.0`；`dist/` 可加载到 Edge 开发者模式测试。
- 版本号规则（`AGENTS.md`）：`0.0.0`，加功能第二个数字 +1，修 bug 第三个数字 +1。
- 界面多语言：中文 / 英文 / 西班牙语 / 日语，默认跟随浏览器语言，设置页「界面语言」可切换；`src/core/i18n.ts` + `i18n.{en,es,ja}.ts`（1090 条词典）。
- `npm test` 8 文件 / 103 项通过，`npm run typecheck`、`npm run build` 通过；构建产物 JS 约 169.79KB gzip + CSS 约 10.08KB gzip（预算 < 300KB）。
- 核心基准 10k：`flattenTree` ~105ms、`computeTaskCounts` ~9ms、`computeOverviewData` ~3.4ms、`searchText` ~10.9ms、`planUrlCleanup` ~52.9ms、`groupTimeline` ~5.1ms、`computeHabits` ~16.2ms、`buildReport` ~7.3ms；UI 10k 历史基准切页 66–173ms、堆 6–7MB（最近未重跑）。
- 文档收敛为 `handoff.md`（本文件）、`architecture.md`、`contracts.md` + `store/` 上架素材；不再保留 specs/plans/ADR/features 零散文档。
- 真实扩展无头冒烟已通过；商店素材已按最终 UI 重拍：6 张 1280×800 截图 + 440×280 / 1400×560 宣传图。
- 上架素材统一在 `docs/store/`（`listing.md`、`partner-center-copy.md`、`privacy-policy.html`、`logo-300.png`、宣传图与 6 张截图）；`release/` 只放临时打包与隐私站嵌套仓库（已 gitignore），不再重复存放素材。

## 后续构想（仅记录，未开工）

> 用户 2026-12 提出的想法、可行性判断与成本估算。当前只记录不实现；后续若开工，按下方版本号规则推进。

### 1. 多语言（已落地）

- 支持：中文、英文、西班牙语、日语；默认跟随浏览器语言，设置页「界面语言」可覆盖。
- 实现：`src/core/i18n.ts` + `i18n.{en,es,ja}.ts` 词典（1090 条），无第三方 i18n 库；单测守护词典覆盖与占位符。
- 后续：新增文案时补三语词条；商店文案（`docs/store/listing.md`）与隐私政策后续可出多语言版本。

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
- 待查项：`<640px` 下虚拟列表、双栏等高布局、表格横向滚动、拖拽（触摸事件替代 HTML5 DnD）、弹窗宽度与按钮换行。
- 建议：先做 A 的逐页走查（0.x），分享码落地后自然带出 B。

### 4. 书签分享（独有码）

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
- 下一步优先：5.1 本地导出 AI 上下文包（低成本、切中趋势）→ 分享码（方案 A）→ Firefox 构建与上架 → 手机端走查。

### 6. 建议排期（版本号规则下）

- `0.4.0`：分享码（离线压缩，MVP）+ 设置/文档同步。
- `0.4.x`：移动端逐页走查修复、无障碍与触屏拖拽替代。
- `0.5.0`：Firefox 构建与真机验证、AI 上下文包导出。
- `0.5.x`：云端短码（可选）、商店多语言素材。

## 未完成（集中）
- **真机手工验收**（用户进行）：扫描权限弹窗与结果、AI 测试连接（可选 Key）、导入 HTML、拖拽移动、撤销/恢复。
- **正式发版**：验收后打 `v0.4.0` tag 并提交商店审核；隐私政策已托管 GitHub Pages（https://zxd-explorer.github.io/baozi-privacy/），需把该 URL 填进 `docs/store/partner-center-copy.md` 的 `<PRIVACY_POLICY_URL>` 与商店后台。
- **低优先级 backlog**：
  - 侧栏徽标加 `title` / `aria-label` 说明
  - >20k 书签增量索引、拼音首字母匹配（代码中已有 shortcut 标注）
  - Firefox 构建（先不做，只专注 Edge）
  - optional `webRequest` 捕获真实重定向链

## 发布清单（Edge / Chrome）
### 技术与验证
- [x] `npm test`、`npm run typecheck`、`npm run build` 通过
- [x] 真实扩展无头冒烟：`msedge --headless=new --load-extension=dist`，18 个页面加载正常、无控制台报错
- [x] 真实扩展基础功能：读到真实 `chrome.bookmarks`、重复检测、URL 优化列表、创建恢复点写入 `chrome.storage`
- [ ] 真实扩展手工验收（扫描权限与结果、AI 测试连接、导入 HTML、拖拽、撤销/恢复）
- [x] `src/dev/mockChrome.ts` 不进入生产构建；`manifest.json` 无 `key`/`update_url`，`history`/`<all_urls>` 为 optional
- [x] 提交改动并打 `v0.3.0-rc1` tag
- [ ] 0.4.0 改动已提交并推送（`b95e114`）；待验收后打 `v0.4.0` tag

### 视觉与资产
- [x] 左上角为带边框的「包子」文字框（`BaoziLogo.tsx`）；扩展图标为橙底圆角框 +「包子」PNG（`npm run icons`）
- [x] 检查 `public/icons/` 生成并进入 `dist/icons/`
- [x] 商店截图（1280×800，6 张）：`docs/store/screenshots/01-overview.png` ～ `06-guide.png` 已按最终 UI 重拍
- [x] 宣传图：`docs/store/promo-small-440x280.png`（440×280）、`docs/store/promo-marquee-1400x560.png`（1400×560）已重拍

### 商店文案与合规
- [x] 商店文案：`docs/store/listing.md`
- [x] 隐私政策：`docs/store/privacy-policy.md` + 自包含单文件 `docs/store/privacy-policy.html`（图标已内联，可直接上传托管）
- [x] 隐私政策托管为公开可访问 URL：https://zxd-explorer.github.io/baozi-privacy/（已可访问 200）
- [ ] 把隐私政策 URL 填进 `docs/store/partner-center-copy.md` 与商店后台
- [x] 权限说明与隐私披露见 `docs/store/listing.md`

## 已知坑 / 约束
- 根节点 id 不硬编码；meta 按 `urlKey` 存，不按 bookmarkId。
- 破坏性操作：确认框 + 自动恢复点 + `ops`（可撤销）+ `audit`（内部记录，不在 UI 展示）。
- `src/dev/mockChrome.ts` 仅 DEV 生效；生产空状态不出现「加载示例数据」。
- 禁用旧版文案「体检 / 健康度 / 一键更新」；文案避免「不上送 / 完全离线」这类拗口说法。
- Edge headless 测试先 `Page.bringToFront` + `Emulation.setFocusEmulationEnabled`；不要点文件选择框；确认框拦截取消。
- 页面统一 `max-width: 1120px` 居中 + `main { scrollbar-gutter: stable }`；标签页结果最多渲染 100 条；toast 最多 5 条并去重。
- `npm run bench` 跑核心性能基准；`npm run icons` 重新生成图标。
- 文档只维护 3 个文件 + `docs/store/`；改行为同步 `docs/contracts.md`，改状态/坑/待办同步本文件，不新增零散 md。

## 最近 10 条记录
0. **界面多语言**：新增 `core/i18n.ts` 四语（中/英/西/日）方案，默认跟随浏览器语言，设置页可切换；全站 40+ 文件文案改为 `t()`/`tn()`；日期与数字改用 `localeTag()`；新增 1090 条三语词典（含模板化拼接补全）与 i18n 单测；`AGENTS.md` 增加版本号规则
1. **商店素材重拍**：按最终 UI 重新生成 6 张 1280×800 截图（总览/链接检查/全部书签/标签/文件夹/使用指南）与 440×280、1400×560 宣传图；同步 handoff 清单
2. **文档收敛**：`docs/features/*` 合并为 `docs/contracts.md`，两份 ADR 并入 `docs/architecture.md`，`release-checklist`/`perf-baseline` 有效内容并入本文件；删除 `docs/README.md`、`specs/`、`superpowers/`、`features/`、`decisions/`；修正导航 18 项、规则 `urlContains`、标签缩放 1.02、标签改名站内弹窗、包体与测试数等冲突；同步 `AGENTS.md`/`README.md`/`listing.md`
3. **代码优化（不依赖 git 历史）**：核心 `url/url-clean/flatten/dedupe/bookmarks-view/changes/search/organize/providers` 去重复解析与循环内查找、流式回退 JSON/尾行修复、`estimateTokens` 改 code point 判断、`mergeTags` 抽取；扫描结果按 50ms 批量写入并缓存 id→key、`cancel` 可等待；标签批量写入不再逐条复制 meta，标签改名改用站内弹窗并抽出重复改写逻辑；智能整理范围计数/行统计/目标查找优化；规则命中数预计算；历史读取并发 6 + 节流进度；导入进度节流并 memo 重计算；侧栏最早书签按需计算；恢复出厂去掉 setTimeout 补丁；抽共享主题常量；删除未使用导出/样式，合并触屏媒体查询
4. **AI 入口修复**：OpenCode Go 请求带 `x-opencode-session`；`callChat` 120s 超时与中文 HTTP 错误映射；AI 配置判空统一 `isAiConfigured`；智能整理接入 `ensureAiReady` 并遵守 `ai.privacy`；预设默认模型更新；智能整理支持 1/2/3 级分类、>3 万 token 两阶段、未归类兜底、覆盖率、预览双栏与本地编辑、目录策略、空目录延迟清理、对话过程流式展示与复制导出
5. **顶部栏与全局交互**：顶栏整理度 + 开始/暂停/继续扫描；toast 最多 5 条去重；AI 预设加 OpenCode Go；handoff 收敛为唯一文件；新手引导宽弹窗双栏；标签互拖/书签互拖/标签吸顶；全部书签新建书签可撤销；规则拖动排序；100 分「完美出笼」徽章；版本号连点 3 次考古卡片
6. **真机反馈第二/三/四批**：链接检查左侧跳转导航、按网站折叠+全选、每条显示网址、已标记能用可取消；时间线多阈值与单条删除；重复书签优化建议胶囊；全部书签双框等高；全站名称+网址；去掉页面多余说明
7. **真机反馈第一批**：扫描中实时统计；删「只看原因」下拉；待确认标题直接打开；重复书签一键清理；弹窗文字不可选；一句话整理与设置页留白；主题切换渐变；AI 文案清理
8. **性能基准与优化**：新增 `npm run bench`；10k 真实扩展 UI 基准；标签筛选最多 100 条；侧栏统计 useMemo
9. **代码审查修复**：标签删除/改名/合并可撤销；恢复点 id 防冲突；未扫描计数一致；安全清理跳过 ignored；undo 写同步
10. **禁止复制与纯文字 logo**：全局文字不可选/复制（输入框除外，含弹窗）；左上角改为带边框的「包子」文字框
