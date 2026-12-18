# Bug 报告：包子书签整理

- 日期：2026-12-18
- 提交：`3121af8 chore: ignore dist-firefox build output`
- 基线命令：
  - `npx tsc --noEmit`：通过（退出码 0）
  - `npm test`：通过（6 个测试文件，65 个测试全部通过）
  - `npm run build`：通过（`dist/dashboard.html`、`background.js`、`assets/dashboard-*.js` 等正常产出，dashboard gzip 79.18 kB）

## 问题列表（按严重度排序）

### P0（数据丢失 / 崩溃）

1. **智能整理在「全部书签」范围下删除全库无关空文件夹，且不记入操作记录**
   - 位置：`src/dashboard/pages/OrganizePage.tsx:155-160`
   - 现象：`scopeId === 'all'` 时 `scopeFolder` 为 `null`，`findEmptyFolders(after)` 返回全库所有空文件夹（包括用户原有的、与本次整理无关的空文件夹），随后被全部删除；只写 audit，不写 op，撤销记录里不存在。
   - 根因：过滤条件 `(!scopeFolder || f.path.startsWith(...))` 在 scope 为 all 时恒为 true，没有限定「本次移动后新变空的文件夹」。
   - 建议：执行前记录受影响的源文件夹 id 集合，只删除「本次移动造成变空」且位于 scope 内的文件夹；每个删除写 op + audit。

2. **批量删除嵌套空文件夹时抛错中断，漏记 op/audit，撤销无法恢复嵌套目录**
   - 位置：`src/dashboard/pages/Folders.tsx:39-62`、`src/core/folder.ts:32-35`
   - 现象：`findEmptyFolders` 会把「父空文件夹 + 子空文件夹」都列出（递归空也算空）。全选/多选后按顺序 `removeFolderTree`：先删父目录会连带删掉子目录，随后删子目录抛 `NotFoundError`，IIFE 中断，op/audit 未写入、UI 不刷新；即使只删父目录，撤销时用旧 `parentId` 重建子目录也会失败（父目录重建后 id 已变）。
   - 根因：未去重「已被祖先覆盖的文件夹」，删除循环无 catch，且 delete 撤销只按旧父 id 逐条重建。
   - 建议：删除前过滤掉祖先也选中的节点（只删最上层）；循环逐项捕获/记录失败；嵌套空文件夹撤销改按父子顺序记录或明确只删叶子。

3. **新手引导/首次加载前写设置会用默认值覆盖已存设置（含 AI 配置）**
   - 位置：`src/dashboard/components/Onboarding.tsx:21-32`、`src/dashboard/store/app.ts:86-135`、`src/dashboard/App.tsx:107-109`
   - 现象：store 初始 `settings` 为 `DEFAULT_SETTINGS`（`onboarded: false`），`Onboarding` 在 `load()` 完成前就打开；用户此时点「跳过/开始整理」会调用 `setSettings({ ...DEFAULT_SETTINGS, ui: { onboarded: true } })`，把已保存的接口地址、API Key、主题、扫描设置等覆盖成默认值并写回 `baozi.settings`。即使不点击，每次启动也会先闪一下引导/空态。
   - 根因：引导渲染和设置写入没有等 `loaded`（或 `loading` 结束）；`setSettings` 也没有基于最新 store 合并。
   - 建议：`Onboarding` 仅在 `loaded === true` 后渲染/允许操作；`setSettings` 在未加载完成前拒绝写入或基于 `get().settings` 合并。同时把初始 `loading` 设为 true，避免首屏闪现空状态。

### P1（错误行为）

4. **扫描暂停/刷新后已扫描结果丢失，hydrate 把 results 清空且从未写入 meta**
   - 位置：`src/dashboard/store/scan.ts:67-86,97-106`、`src/dashboard/pages/ScanPage.tsx:67-78`
   - 现象：`persistPending` 只存 `{pending, done, total}`，不存已完成结果；`hydrate()` 恢复为 paused 时把 `results` 设为 `{}`。暂停期间已完成的结果从未写入 meta（只在 `status === 'done'` 时 `applyResults`），刷新/重开页面后续扫完成后旧结果永久丢失，进度 `done` 也与实际写入数量不符。
   - 根因：断点数据结构缺少结果缓存（设计/契约要求 scanState 含结果缓存），且 pause 不落盘结果、done 前不应用部分结果。
   - 建议：把 `results` 一并持久化并在 hydrate 恢复，或暂停时先 `applyResults` 写入 meta 并保存待扫项；恢复后合并结果再清除 scanState。

5. **编辑书签同时修改 URL 时，标签被写到旧 urlKey（新 URL 无标签，旧 URL 残留）**
   - 位置：`src/dashboard/pages/BookmarksPage.tsx:161-177`
   - 现象：保存时标签始终写入 `b.urlKey`（编辑前 URL 的 key）。改动 URL 后，新 URL 的 `urlKey` 没有任何标签，旧 URL 的 meta 仍保留新标签；后续按标签筛选/总览未归类判断都错。
   - 根因：未根据 `editing.url` 计算新 `urlKey` 再写入 meta。
   - 建议：URL 变化时用 `urlKey(editing.url)` 写标签；如要保留旧 tags/check/note，应明确迁移或删除旧 key（按 ADR 可不自动迁移，但本次编辑的标签必须落到新 key）。

6. **规则的目标文件夹语义不一致：生成规则存完整路径，执行规则按单层名称创建，产生错误目录**
   - 位置：`src/dashboard/pages/BookmarksPage.tsx:199-205,276-290`、`src/dashboard/pages/RulesPage.tsx:171-173`
   - 现象：批量「生成规则」把 `targets[0].folderPath`（如 `书签栏/开发/前端`）写入 `rule.action.folder`；`applyRules` 调 `findOrCreateFolder(rootId, rule.action.folder)` 直接在书签栏下创建名字字面量为「书签栏/开发/前端」的文件夹。单条移动保存规则用 `target.title`（如 `前端`），执行时也只会在书签栏顶层找/建同名文件夹，丢失嵌套位置。
   - 根因：规则 folder 字段没有统一约定（名称 vs 路径），执行端也未按路径逐级解析。
   - 建议：统一规则 action.folder 为完整路径（或根级名称），执行时按 `/` 分段 `findOrCreateFolder`；生成规则与单条移动保存规则用同一规范。

7. **智能整理重复执行会不断创建同名重复目录树**
   - 位置：`src/dashboard/pages/OrganizePage.tsx:123-143`
   - 现象：`findOrCreateFolder(barId, 'AI 整理')` 复用根目录，但 `ensurePath` 对每个路径段直接 `createFolder(parent, part)`，只查本轮内存缓存 `folderIdByPath`，不查已有子文件夹。第二次整理同一批分类时会在「AI 整理」下再建一套同名 `开发/前端` 等目录。
   - 根因：路径创建未复用已有文件夹。
   - 建议：每段改用 `findOrCreateFolder(parent, part)`（或先查 `chrome.bookmarks.getChildren(parent)` 同名文件夹）。

8. **命令面板「记录今天整理度」算出的分数缺少失效/重复/空文件夹扣分**
   - 位置：`src/dashboard/components/CommandPalette.tsx:63-64`、`src/dashboard/pages/Overview.tsx:29-32`
   - 现象：命令面板调用 `deriveOverview(st.index, st.meta)` 不传 `{broken, dup, emptyFolders}`，公式里这三项按 0 计；Overview 页面传了真实值。同一天两种入口记录到 `baozi.trend` 的分数不同，趋势图数据错误。
   - 根因：`deriveOverview` 的 optional extra 被当成必填口径使用，命令面板漏传。
   - 建议：抽一个统一计算函数（含 broken/dup/empty）供 Overview、CommandPalette（以及报告）复用。

9. **被忽略（ignored）的书签在各页计数口径不一致**
   - 位置：`src/dashboard/pages/Overview.tsx:28-36`、`src/core/tasks.ts:25-33`、`src/core/tree.ts:50-56`、`src/dashboard/pages/Transfer.tsx:121`、`src/core/changes.ts:80-96`
   - 现象：`computeTaskCounts` 和 ScanPage `byStatus` 跳过 `ignored` 书签；但 Overview 的 broken/redirected/needsReview/unclassified（经 `computeStats`）以及 Transfer 差异、Markdown 报告仍计入 ignored。结果：Overview 显示失效 5、侧栏/扫描页显示 4；被忽略的根级书签仍算未归类并扣整理度。
   - 根因：只有 `computeTaskCounts` 检查 `entry?.ignored`，其余统计函数未统一处理。
   - 建议：统计函数统一接收/检查 ignored 口径（或在 `isUnclassified`/Overview 计算处过滤），保证 Overview、Sidebar、Scan、Transfer、Report 使用同一计数规则。

10. **权限申请在 await 权限检查之后调用，丢失用户手势；一句话整理完全未申请 host 权限**
    - 位置：`src/dashboard/pages/TagsPage.tsx:79-89`、`src/dashboard/pages/OrganizePage.tsx:48`、`src/dashboard/pages/Timeline.tsx:40-42`、`src/dashboard/pages/AiPage.tsx:23-28`、`src/dashboard/pages/RulesPage.tsx:186-194`
    - 现象：`chrome.permissions.request` 必须在用户手势调用栈中触发。上述入口先 `await hasHostPermission()/hasHistoryPermission()`（异步 chrome API），再调用 `request...`，真实 Chrome 下会因非用户手势被拒绝（`This function must be called during a user gesture`），首次 AI/历史功能无法授权。RulesPage 的 `previewNl` 更是直接 `callChat` 未申请 `<all_urls>`，只拿到通用网络错误。
    - 根因：权限检查与申请串在 async 链里，且各页面重复实现且不一致。
    - 建议：在点击事件处理器中直接调用 `requestHostPermission()/requestHistoryPermission()`（已授权时 request 会直接返回 true），失败再提示；RulesPage NL 复用统一 `ensureAiReady` 逻辑。

11. **文件夹合并/拍平删除目录不记操作记录，拍平后撤销移动回已删除目录失败且 op 仍标 undone**
    - 位置：`src/dashboard/pages/Folders.tsx:96-117,156-180`、`src/dashboard/lib/ops.ts:105-115`
    - 现象：`mergeGroup` 直接用 `moveBookmark` 循环移动书签/子目录并删除源目录，只推 audit，完全不写 op（只能靠 snapshot 恢复）。`applyFlatten` 推了 move/tag op，但随后删除被清空的源目录不写 delete op；撤销 flatten 的 move 时 `undoRecord` 尝试移回 `before.parentId`（已被删），异常被 catch 吞掉，`app.undo` 仍把该 op 标记 `undone`，书签实际留在顶层，用户误以为撤销成功。`mergeSingle` 同样存在「先撤销目录重建（新 id）→ 再撤销 move 仍指向旧 folderId」的失败。
    - 根因：破坏性目录删除未纳入 op；undo 对 move 失败静默吞错。
    - 建议：合并/拍平/合并单条删除目录都生成 delete op（含空文件夹重建），撤销顺序按「先恢复目录并映回新 id 再移书签」处理；undoRecord 失败时返回失败信息/不要标记 undone。

12. **重复书签保留选择残留旧 id 时会把整组书签全部删除**
    - 位置：`src/dashboard/pages/Duplicates.tsx:39-42`
    - 现象：`keepChoice[key]` 只在用户点单选框时写入且从不清理。若页面保持打开期间该组因书签变化被 reload（旧保留项被删/组重建，同一 urlKey 新组），`keepId` 指向不存在的 id：`keep` 为 undefined，`toDelete` 包含组内所有书签；确认框写「保留 1 条，删除其余 N 条」，实际把整组 N 条全部删除。
    - 根因：没有校验 `keepChoice[key]` 是否仍在当前 group 中，也未在 group 变化时清理。
    - 建议：`const chosen = keepChoice[key]; const keepId = group.some(b => b.id === chosen) ? chosen : defaultKeep(group).id;`，并在 groups 变化时清理失效 key。

### P2（边界 / 体验缺陷）

13. **重复书签默认保留规则忽略已读取的 history 访问次数（与契约不符）**
    - 位置：`src/dashboard/pages/Duplicates.tsx:31-37`
    - 现象：默认 `keepRule = 'earliest'`，即使已读取 visits，默认仍保留最早添加；契约要求有 history 数据时默认保留访问最多。`pickKeep(group, visits)` 只在切到「手动选择」时才会用到，「手动选择」标签也与实际语义不符。
    - 根因：默认模式判断写死 earliest，未根据 visits 是否有数据选择 pickKeep。
    - 建议：有 visits 数据时默认使用 `pickKeep(group, visits)`（例如 keepRule 默认 'visits'），把「手动选择」改成真正的用户单选模式。

14. **HTML「只导入新的」不更新已存在集合且不判文件内重复，预览数量与实际不符；全跳过的目录仍创建空文件夹**
    - 位置：`src/dashboard/pages/Transfer.tsx:61-80`、`src/core/importexport.ts:98-122`
    - 现象：`existingKeys` 只由当前书签构建，`walk` 创建新书签后不 `existingKeys.add(key)`，文件内重复 URL 会全部导入；`previewImport` 也不按文件内去重，`preview.newCount` 把重复项都算新增。另 `walk` 对每个文件夹无条件 `createFolder`，即使其下书签全部因「只导入新的」被跳过，仍会生成空目录树（包括 newCount=0 时确认导入也会建满目录并推一条 import 0 的 op）。
    - 根因：判重集合未随导入更新，且文件夹创建未延迟到确认有内容。
    - 建议：导入前用当前 index + 文件遍历构建唯一 key 集合（或遍历时 add）；仅在子树实际创建了书签时才创建文件夹（或事后清理全空新目录）。

15. **AI 生成标签/改标题在取消后仍会弹出已生成预览**
    - 位置：`src/dashboard/pages/TagsPage.tsx:107-130,171-189`
    - 现象：处理完至少一批后用户点取消，循环顶部 `if (controller.signal.aborted) break;` 跳出，但随后 `rows.length === 0` 判断为 false，仍执行 `setPreview(rows)` / `setRenamePreview(rows)`，把部分结果当成完整预览展示；只有取消发生在请求进行中触发 AbortError 时才提示已取消。
    - 根因：break 后未区分 aborted 状态。
    - 建议：break 后检查 `if (controller.signal.aborted) { pushToast('已取消'); return; }`（两处同理）。

16. **标签改名/合并后当前选中的 filterTag 未更新，筛选结果变空**
    - 位置：`src/dashboard/pages/TagsPage.tsx:243-257,276-292`
    - 现象：正在筛选标签「旧名」时把她改名为「新名」或合并到「新名」，`filterTag` 仍为旧名，下方书签列表为空；merge 同样未更新 `filterTag`（delete 正确处理了）。
    - 根因：renameTag/mergeTags 漏同步 `filterTag`。
    - 建议：改名时 `if (filterTag === oldName) setFilterTag(next)`；合并时 `if (filterTag === from) setFilterTag(to)`。

17. **urlKey 拼接查询参数未编码，产生不同 URL 同 key 的碰撞**
    - 位置：`src/core/url.ts:60-64`
    - 现象：直接用 `${k}=${v}` 拼接排序后的参数，未做 URL 编码。`https://x.com/?a=1%26b=2`（单个参数 a 值 `1&b=2`）与 `https://x.com/?a=1&b=2`（两个参数）都会得到 `x.com?a=1&b=2`：被误判为重复、共享同一 meta（标签/扫描结果互相污染）。含 `=`、`&`、`?` 的参数值都可能碰撞。
    - 根因：序列化 key 未还原转义。
    - 建议：用 `params.map(([k,v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')`（或直接比较 `URLSearchParams` 规范化字符串）。

18. **书签页「清除跳转筛选」按钮只清 store，不清本地筛选状态**
    - 位置：`src/dashboard/pages/BookmarksPage.tsx:42-49,376-379`
    - 现象：从分布页跳转带 `bookmarkFilter` 进入后，搜索框/域名/标签/状态下拉已被初始化为该筛选值；点「清除跳转筛选」只把 store 置 null，`search/domainFilter/tagFilter/statusFilter` 保持原值，列表仍被旧筛选过滤，且本地 state 与 store 不一致。
    - 根因：按钮没有重置四个本地 state。
    - 建议：点击时同时 `setSearch(''); setDomainFilter(''); setTagFilter(''); setStatusFilter('全部');` 再清 store。

19. **书签页单行「移动」面板由全局 moving 状态控制，所有行同时展开**
    - 位置：`src/dashboard/pages/BookmarksPage.tsx:52,594-613`
    - 现象：`moving` 只存 `{to}` 不记录目标书签 id；切到单行移动时列表每一行都渲染同一套移动下拉/按钮（条件 `moving && !editing && selected.size === 0` 对所有行成立）。在 A 行点「移」，B/C 行也出现移动面板，在 B 行点移动会移动 B（且 `moving.to` 是 A 的原父目录），容易误操作。
    - 根因：单行移动状态缺少行 id 归属判断。
    - 建议：状态改为 `{ id: string; to: string } | null`，渲染条件加 `moving.id === b.id`，`doMove` 校验 `moving.id === b.id`。

20. **「其实能用」只改 meta，未写 op 与 audit（契约要求三者都写）**
    - 位置：`src/dashboard/pages/ScanPage.tsx:210-213`
    - 现象：契约 `docs/features/cleanup.md` 写明删除/更新地址/其实能用均写 op + audit；`markUsable` 仅 `updateMetaEntry` 并弹 toast，恢复与撤销页看不到该操作、也无审计记录，且不可撤销。
    - 根因：漏掉 pushOp/pushAudit（或专门 meta op）。
    - 建议：要么按契约记录 op+audit（tag/update meta 类可撤销记录），要么同步修正契约；当前实现与契约不一致。

21. **时间线页 `historyLoaded` 为本地状态，路由切换回来后访问数据仍在 store 但界面显示未加载**
    - 位置：`src/dashboard/pages/Timeline.tsx:31-33,40-58`
    - 现象：读取历史成功后 `visits/lastVisit` 存入 app store、`historyLoaded=true` 存组件本地；切到别的页面再回来，组件重挂载 `historyLoaded=false`，习惯统计显示 `—`，沉睡书签页提示「先点读取访问记录」，需要重新点一次才能显示（尽管 store 里已有数据）。
    - 根因：加载标记放错层级，且 visits 数据未持久化。
    - 建议：把 `historyLoaded`（或是否已加载过 visits）放进 store，或在组件中根据 `Object.keys(visits).length > 0` 判断；visits 如需跨刷新保留可一并持久化。

22. **`mergeSingle` 撤销顺序错误：移动 op 引用的旧 folderId 在目录重建后失效**
    - 位置：`src/dashboard/pages/Folders.tsx:78-89`、`src/dashboard/lib/ops.ts:105-112`
    - 现象：合并单条先推 move op（before.parentId = 旧 folderId），再删目录并推 delete op。撤销时最新在前：先撤销 delete 重建目录得到新 id；再撤销 move 时 `before.parentId` 仍是已删除的旧 folderId，`moveBookmark` 抛错被 catch 吞掉，书签留在上级，两个 op 都被标 undone。
    - 根因：目录删除/重建没有维护旧 id → 新 id 映射；undo move 静默失败。
    - 建议：undo delete 重建文件夹时记录 id 映射并在后续 undo 中替换；或调整该操作为单个事务记录/撤销顺序，失败不要标记 undone。

23. **Dev mock：示例快照 `tree: []` 恢复静默无效果；mock `move` 允许目录移入自身后代形成环；未实现书签变更事件**
    - 位置：`src/dev/mockChrome.ts:223,297-309`
    - 现象（仅 dev，低优先级）：mock 的示例恢复点 `snap-demo-1` 的 `tree` 为空，点恢复不会还原任何书签但界面提示成功；mock `move` 未检查目标是否为自身/后代，拖拽或规则误操作可构造循环树导致递归卡死；mock 未实现 `bookmarks.onCreated/onRemoved/onChanged/onMoved`，开发模式下书签 watcher 完全不会触发（逻辑分支被跳过）。
    - 根因：mock 数据与约束不完整。
    - 建议：示例快照存真实 `clone(root)`；mock `move` 增加祖先/自身检查；如需验证 watcher，可在 mock 的 create/update/remove/move 中触发简化事件。

## 清洁区域说明

- `src/core/` 大部分纯函数逻辑清晰且已有测试覆盖：`dedupe.ts`、`scanner/classify.ts`、`search.ts`、`organize.ts`（解析/计数）、`tree.ts`（除 ignored 口径外）、`snapshots.ts`、`stats.ts`、`timeline.ts`、`habits.ts`、`rules.ts`（匹配逻辑）未发现独立缺陷。
- `src/dashboard/pages/SmartFolders.tsx`、`Distribution.tsx`、`LauncherPage.tsx`、`SettingsPage.tsx`、`AiPage.tsx`（除权限申请时机外）未发现明显逻辑错误。
- `src/dashboard/components/`：`Sidebar` 主体、`Dialog`、`ConfirmDialog`、`Toast`、`ThreeState`、`BarChart`、`Favicon`（除 props 变化未重置 failed 的低级边界）、`Guide` 基本正常。
- `src/dashboard/lib/chrome-bookmarks.ts`、`history.ts`、`download.ts`、`permissions.ts`、`autoSnapshot.ts` 未见阻塞性缺陷；`ops.ts` 的问题主要记在撤销/目录删除相关条目。
