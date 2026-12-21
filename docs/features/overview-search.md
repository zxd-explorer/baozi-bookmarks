# 功能契约：总览 / 搜索

## 总览
- 数据：`deriveOverview(index, meta, { broken, dup, emptyFolders })`。
- 整理度 = `100 - 3*broken - 2*dup - 1*emptyFolders - 1*unclassified`，下限 0（`core/stats.ts`）。
- 未归类 = 无标签且位于根级目录（depth 0）直属的书签（`core/tree.ts` `isUnclassified`）；标记 `ignored` 的书签不计入失效/待确认/未归类等统计。
- 统一统计口径由 `computeOverviewData` 提供，总览、命令面板与报告共用。
- 书签栏顶层计数 = 书签栏直属书签 + 直属子文件夹；> 50 标红提示（`core/pollute.ts`）。
- 整理度 100 分成就：首次达到 100 分时写入 `settings.ui.perfect100=true` 并弹一次性 toasted 提示，整理度卡持续显示「完美出笼」徽章。
- 空索引：显示 0 / 100，不出现 NaN。

## 搜索
- 语法：`site:` `folder:` `tag:` `is:dead|dup|untagged`，其余为文本。
- 文本匹配标题/URL/目录路径（包含）或标题子序列模糊（`fuzzyMatch`）。
- `is:untagged` 与总览定义一致（都用 `FlatBookmark.folderDepth <= 0` 且无标签）；`is:dup` 按 urlKey 分组计数 > 1。
- `is:*` 过滤跳过 `meta[urlKey].ignored` 的书签（与 `computeTaskCounts` / `isUnclassified` 口径一致）；普通文本/站点搜索不过滤。
- 线性过滤（shortcut：>20k 改倒排索引）。

## 测试
- `src/core/core.test.ts`（tree / stats / overview / search / dedupe）

## 总览页细节
- 顶部步骤条只显示未完成的待办（扫描失效链接 / 清理重复与空文件夹 / 给书签打标签），已完成的不再出现，全部完成时整条隐藏；每步带对应待办数，点击跳转。
- 整理度卡片只展示分数、进度与四项计数；「扣分明细」独立为卡片（折叠，标题行显示共扣多少分，展开后按 4 列/2 列/1 列网格显示每项 `数量 × 权重 = 扣分`）。
