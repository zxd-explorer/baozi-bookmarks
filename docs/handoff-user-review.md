# Handoff：用户视角审查问题清单（新 session 处理）

日期：2026-12-18
基线提交：`31a3a89`（工作区干净）
基线验证：`npx tsc --noEmit` 通过 / `npm test` 76 项通过 / `npm run build` 通过（约 83KB gzip）

---

## 0. 项目速览

- 项目：包子书签整理（MV3 扩展，Edge/Chrome；`npm run build:firefox` 出 Firefox 版）
- 技术栈：Vite 8 + Preact（alias react→preact/compat）+ TS strict + Tailwind v4 + zustand + @tanstack/react-virtual + lucide-react + vitest
- 命令：
  - `npm test` / `npm run typecheck` / `npm run build`
  - `npm run dev` → `http://localhost:5173/`（`src/dev/mockChrome.ts` 提供 59 条模拟数据，仅 DEV 生效，不进构建）
  - `npm run build:firefox` → `dist-firefox/`
- 结构：`src/core/*` 纯函数（有测试）；`src/dashboard/store/{app,ui,scan}.ts`；`src/dashboard/lib/*` chrome 副作用；`src/dashboard/pages/*` 17 个页面；`src/dashboard/components/*`；`src/index.css` 设计令牌
- 路由：`#/<route>`；侧栏分组：总览置顶 / 书签 / 整理 / 分析 / 工具 / 底部（AI 助手、设置、使用指南、版本、反馈）
- 规则：见根目录 `AGENTS.md`；UI 规范见 `docs/handoff.md` 末尾「上下文快照」
- 反馈邮箱：`src/config.ts` → `FEEDBACK_EMAIL = '785454339@qq.com'`

---

## 1. 背景：用户视角审查结论

一个「最基础电脑用户」subagent 只看界面不读代码，打分 **5/10**，结论：

> 看得出这是整理书签、不上传的本地工具，但数字对不上、专业词太多，好几处大红按钮不敢点。

目标：把体验分拉到 7+，**不要新增功能**，只改文案、数字口径、确认框、导航、空状态、新手引导。

---

## 2. 截图里的明确问题（先修）

用户截图：侧栏「工具」组下，`恢复与撤销` 之后出现 `GitHub 收藏 4` 和 `失效链接 11`（固定的智能文件夹），与上方「失效链接 10」重名且数字不一致。

### P0-1 侧栏固定智能文件夹与导航重名、无分组
- 位置：`src/dashboard/components/Sidebar.tsx`（`pinned` 渲染块）
- 现象：直接列出「失效链接 11」，看起来像第二个导航入口；与上方「失效链接 10」冲突
- 修法：在固定项前加分组小标题（如「固定集合」）或加 pin 图标 + 缩进；名称改为带「集合」后缀或括号（如「失效链接（集合）」）；数量用中性样式，不要与导航徽标混淆

### P0-2 「失效链接」数字 10 vs 11 不一致
- 原因：`src/core/search.ts` 的 `matchBookmark` 对 `is:dead` 没有排除 `ignored`；而 `computeTaskCounts` / `computeOverviewData` 排除了 `ignored`。mock 中 `https://example.com/ignored-dead` 是 ignored 的 dead，所以智能文件夹 `is:dead` 得 11，导航徽标得 10
- 修法：`matchBookmark` 对 `is:dead`、`is:untagged` 等状态过滤统一跳过 `meta[urlKey]?.ignored`；补一条单测
- 涉及：`src/core/search.ts`、`src/core/core.test.ts`（或 `parity.test.ts`）

---

## 3. 待修清单（按优先级，均只改 UI/文案/口径）

### P0（必做）

- [ ] **1. 全站去术语**
  - 扫描页：`HTTP 404/410/200` 降为次要小字；主文案用「页面不存在 / 已删除 / 超时 / 需要登录…」（`reasonLabel` + `reasonHint` 在 `src/core/scanner/classify.ts`）
  - 网址优化页：把「跟踪参数 / 锚点 / utm_source」改成人话：「这个网址后面带广告尾巴，去掉后还是同一个网页」；参数名放 chips
  - 导入导出：`HTML` → 「书签备份文件（.html）」；`JSON` → 「带标签的备份（.json）」；「回写到浏览器」保留但加一句白话
  - AI 页：`接口地址 / 密钥 / 模型` 加一句「向 AI 服务商购买/申请」的说明，高级项收进 `<details>`
  - 其他：`快照` → 「网页存档」或「查看存档」；`判重原因` 改「为什么说它重复」；`书签树`/`拍平` 已改过，检查残留
  - 搜索关键词：`grep -rn "HTTP \|utm\|JSON\|HTML\|快照\|锚点\|判重\|密钥\|模型\|接口地址" src/dashboard/pages src/dashboard/components`

- [ ] **2. 数字口径统一 + 说明含义**
  - 侧栏徽标：`Sidebar.tsx` 的 badges 需带 title/aria-label 说明是「待处理」还是「总数」；`全部书签` 徽标 = 总数；`标签` 徽标 = 未归类条数（与标签页「全部标签 6 个」不同概念，建议侧栏改为只显示「未归类」相关提示或去掉，避免误读）
  - 失效页：顶部卡片（打不开 10 / 已搬家 2 / 待确认 6 / 正常 / 已跳过）与「体检概览」的「失效链接 28」语义不同——把体检概览里的「失效链接」改名为「未扫描」或明确写「未扫描 28 条」
  - 总览：副标题「还有 N 项待处理」与未扫描进度条「还有 28 条没扫描」分开表述，避免两个 28 混淆
  - 总览：整理度 55 分 vs 趋势图最新 86 分——趋势是历史记录，卡片下方加一句「趋势里是过去几天的记录」或在趋势图标题旁注明
  - 「记录今天」→「记录今天的整理度」

- [ ] **3. 删除/优化确认框写明具体对象**
  - 重复书签 `Duplicates.tsx`：确认文案列出将删除的书签标题（最多 3 条 + 其余 N 条），并写明「删错了可到左侧『恢复与撤销』点撤销」
  - 失效链接 `ScanPage.tsx` 批量删除、文件夹 `Folders.tsx` 删除空文件夹、网址优化 `UrlCleanPage.tsx` 批量优化：同样列出前几条标题
  - 「安全清理」`Overview.tsx`：按钮改「安全清理（删 N 条重复、M 个空文件夹、更新 K 条网址）」，或点击后先弹出清单再确认（现在确认框已有数字，可保留但按钮本身要写明）

- [ ] **4. 使用指南指错路**（`src/dashboard/pages/GuidePage.tsx`）
  - 第 4 步「到『设置』填好 AI 助手」→ 实际在侧栏「AI 助手」页
  - 第 5 步「『导入导出 → 可撤销操作记录』」→ 实际在「恢复与撤销」页
  - 第 1 步「绿色健康横幅」措辞改「绿色提示条」
  - 检查指南里所有菜单名与侧栏一字不差

- [ ] **5. 空状态重做**（`Overview.tsx`）
  - 0 书签时副标题「待导入书签。」→ 「还没有读取到书签。先导入，或点下面『加载示例数据』试试。」
  - 「加载示例数据」目前会往真实书签栏建「包子示例」文件夹——改为只在 dev mock 下可用，真实扩展隐藏或改成只提示「去导入导出页导入书签备份」
  - 空状态给两个按钮：「导入书签备份」（跳 `#/transfer`）+「先看看使用指南」（跳 `#/guide`）

- [ ] **6. AI 未配置时引导更清楚**
  - `TagsPage.tsx`：灰按钮旁加 tooltip/提示「需要先在『AI 助手』页配置」；加一句「新手可跳过，直接看下面标签」
  - `AiNotice.tsx`：按钮「去配置 →」已跳 `#/ai`（已修）
  - `AiPage.tsx`：顶部加一句「这个功能要另外购买 AI 服务；不配也能用其他所有功能」；密钥项加「在服务商官网注册后申请」；样例不要用带 `token=abc` 的网址，换成普通网址

- [ ] **7. 恢复与撤销页解释清楚**（`SafetyPage.tsx`）
  - 顶部加一句：「下面只是过去的操作记录，不代表你的书签现在有问题」
  - 说明「撤销 = 撤回某一次操作」「恢复点 = 整个书签备份，可以回到那一刻」
  - 「系统日志（高级）」→「调试日志（不用管）」

- [ ] **8. 书签导航页坏链接提醒**（`LauncherPage.tsx`）
  - 失效链接（`meta[urlKey].check.status === 'dead'`）在卡片上加灰色小标签「已失效」并排在分组末尾
  - 说明文案从「按目录浏览，点击直接打开」改成「按目录浏览，点击在新标签页打开」

- [ ] **9. 红色按钮收敛**
  - 智能文件夹页「删除」（删集合）与「删除全部」（删书签）文案区分：「删除这个集合」/「删除这些书签」
  - 删除类按钮统一红描边即可，避免整页多个实心红

- [ ] **10. 视觉小毛病**
  - 失效页「按原因筛选」的「全部」被挤成两行（`tab-strip` 加 `white-space: nowrap` 或 `shrink-0`）
  - 分布页「HTTPs 占比」→「HTTPS 占比」（检查大小写）
  - 「条形 / 书架」→「列表 / 方块」
  - 全部书签页：三个筛选框 placeholder 都是「全部」→「全部域名 / 全部标签 / 全部状态」；操作列四个图标加 `title`（已有 aria-label，补 `title` 悬停提示）；状态列「未扫描」加提示文案「未扫描（还没检查过）」
  - 重复书签：保留规则三个 tab 选中态不够明显（加深选中底色/字重）

### P1（顺手做）

- [ ] **11. 重复书签解释更人话**（`Duplicates.tsx`）
  - 顶部说明改为：「这几条其实是同一个网页，推荐留下带『推荐保留』的那条」
  - 判重原因保留为小字 chips；保留规则 tab 加「当前选中」视觉

- [ ] **12. 导入导出页文案重写**（`Transfer.tsx`）
  - 「导入书签」→「从备份文件导入书签」；「导出整理后 HTML」→「导出书签备份（可导入浏览器）」；「仅导出变更清单」→「导出整理记录」；「合并 JSON 标签」→「合并另一份带标签的备份」
  - 差异预览九宫格上方加一句「下面是你整理前后的变化统计」
  - 顶部推荐流程保留

- [ ] **13. 时间线术语**（`Timeline.tsx`）
  - 「沉睡书签」→「很久没打开的书签」；「习惯统计」→「我的收藏习惯」
  - 分布页「条形/书架」切换重命名见上

- [ ] **14. 设置页**
  - 「多设备同步」说明里「API 密钥」→「AI 密钥」
  - 「清除操作记录」按钮旁加一句「只清记录，不会删书签」
  - 「扫描方式」高级设置默认折叠已做

- [ ] **15. 环境问题：`NODE_ENV=production` 时 `npm run dev` 白屏**
  - 现象：本机环境变量若为 `NODE_ENV=production`，`npm run dev` 报 `$RefreshReg$ is not defined`
  - 修法：`package.json` 的 dev 脚本固定 `NODE_ENV=development`（Windows 用 `set NODE_ENV=development&& vite`，或加 `cross-env`，或 vite.config 中 `command === 'serve'` 时强制）

---

## 4. 验收标准

- 每条改动后：`npx tsc --noEmit`、`npm test`、`npm run build` 全通过
- 文案/口径改动需补/改对应单测（尤其 `search.ts` 的 ignored 口径、`reasonLabel/reasonHint`）
- 用 `npm run dev` + Edge headless 截图核对关键页（overview / scan / duplicates / tags / url-clean / guide / safety / launcher），确认：
  - 侧栏不再出现两个「失效链接」且数字一致
  - 术语替换后普通用户能看懂
  - 空状态、AI 未配置、确认框文案符合上文
- 不改功能行为、不引新依赖（除修 dev 脚本可能需要 cross-env）

## 5. 已知风险/注意

- `src/dev/mockChrome.ts` 里 ops 的 bookmarkId 与实际节点部分不对应，dev 预览撤销历史操作可能只影响部分条目（不影响扩展）
- 修改 `src/core/search.ts` 的 ignored 逻辑后，检查 `SmartFolders` 页与 `is:untagged` 的结果是否与总览/侧栏一致
- 改文案时同步检查 `docs/features/*.md` 与 `docs/handoff.md` 是否需要更新
- 完成后再追加一条提交（本地 git，`user.name=baozi`、`user.email=baozi@local`，已配置仓库级）
