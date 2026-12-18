# 功能契约：洞察（分布 / 时间线 / 习惯 / 沉睡 / 报告）

## 分布
- 维度：域名（`hostOf`）、目录（`folderPath` 第一段）、标签（每个标签各计一次，无标签归「无标签」）。
- 取前 20；视图：条形（比例条）/ 书架（块）。

## 收藏时间线
- 按 `dateAdded` 的年月分组，最新在前；无日期归「未知时间」。
- 每组最多展示 20 条，显示余数。

## 习惯统计
- 需 optional `history` 权限，按需申请；`chrome.history.getVisits` 逐 URL 读取，映射回 bookmarkId。
- 指标：每月新增、Top 10 域名、收而不读（访问 0 次）、读过的比例。

## 沉睡书签
- 从没打开过：访问次数 0。
- 一年没访问：最后访问时间早于 365 天前（`DORMANT_DAYS`）。
- 可批量删除（记录 op，可撤销）。

## 整理度趋势 / 报告
- 趋势：`addTrendPoint` 每天一条，最多 90 条，存 `baozi.trend`。
- 报告：`buildMarkdownReport` 生成 Markdown（统计 + 重复分组），导入导出页下载。

## 测试
- `src/core/features.test.ts`（timeline / habits / trend / report / dormant）
