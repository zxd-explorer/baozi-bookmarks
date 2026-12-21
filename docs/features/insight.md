# 功能契约：洞察（分布 / 时间线 / 习惯 / 沉睡 / 报告）

## 分布
- 维度：域名（`hostOf`）、目录（`folderPath` 第一段）、标签（每个标签各计一次，无标签归「无标签」）。
- 取前 20；视图：列表（比例条）/ 方块。

## 收藏时间线
- 按 `dateAdded` 的年月分组，最新在前；无日期归「未知时间」。
- 每组最多展示 20 条，显示余数。

## 习惯统计
- 需 optional `history` 权限，按需申请；`chrome.history.getVisits` 逐 URL 读取，映射回 bookmarkId。
- 指标：每月新增、Top 10 域名、收而不读（访问 0 次）、读过的比例。

## 很久没打开的书签
- 从没打开过：访问次数 0。
- 时间桶按上次打开时间计算：1 个月 / 3 个月 / 半年 / 1 年 / 3 年（`findStaleBookmarks(index,lastVisit,now,days)`），与「从没打开过」一起以 6 个方块展示，点击选中后下方列出并支持批量删除。
- 可批量删除（记录 op，可撤销）。

## 报告
- 报告：`buildMarkdownReport` 生成 Markdown（统计 + 重复分组），导入导出页下载。

## 测试
- `src/core/features.test.ts`（timeline / habits / report / dormant）
