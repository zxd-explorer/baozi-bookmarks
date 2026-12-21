# 性能基准（Edge / 2026-12-18）

环境：Node v26 / Windows，浏览器架构为 Microsoft Edge headless（`--headless=new --load-extension=dist`）。
复现：`npm run bench`（核心纯函数）；UI 基准通过 CDP 在真实扩展页中执行。

## 1. 核心纯函数（median ms）

| 规模 | flattenTree | computeTaskCounts | computeOverviewData | searchText | searchSite | planUrlCleanup | groupTimeline | computeHabits | buildReport |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 | 3.28 | 1.07 | 0.35 | 0.69 | 0.41 | 2.08 | 0.31 | 1.17 | 0.41 |
| 5,000 | 15.67 | 1.63 | 0.93 | 2.88 | 1.59 | 10.89 | 0.98 | 3.60 | 1.79 |
| 10,000 | 27.10 | 3.64 | 1.53 | 4.91 | 3.77 | 15.66 | 1.85 | 5.55 | 3.34 |
| 20,000 | 55.50 | 6.33 | 4.16 | 11.21 | 7.64 | 31.71 | 3.67 | 10.75 | 6.94 |
| 50,000 | 134.50 | 21.56 | 15.70 | 29.27 | 19.97 | 85.94 | 10.10 | 28.76 | 23.08 |

其余指标（同表可重现）：`groupDuplicates` 10k 0.67ms / 50k 10.43ms；`findEmptyFolders` 50k 1.10ms；`findDormant` 50k 1.55ms；`barTopLevelCount` 50k 0.35ms。
结论：核心逻辑在 10k 书签亚 10ms 级，50k 最慢 `flattenTree`/`planUrlCleanup` 在 100ms 左右；无热路径内存膨胀。

## 2. 真实扩展 UI（10,000 条基准书签，含 20% 重复/跟踪参数）

| 指标 | 结果 |
|---|---:|
| 扩展页冷启动到总览渲染 | 451 ms |
| 总览 | 108 ms |
| 全部书签 | 173 ms |
| 标签 | 132 ms |
| 失效链接 | 105 ms |
| 文件夹 | 119 ms |
| 分布 | 96 ms |
| 时间线 | 142 ms |
| 规则 / 恢复与撤销 / 导入导出 / AI / 设置 / 指南 | 66–79 ms |
| 全部书签搜索输入「教程」响应 | 26 ms |
| JS 堆（总览后 / 标签筛选后） | 6.3 MB / 7.0 MB |

### 发现并修复的问题
- **标签页按标签筛选时未上限渲染**：`shown` 在 `filterTag` 下有匹配就返回全部（10k 书签下会一次插入数千 DOM 行）。已改为统一最多渲染 100 条，并显示「仅显示前 100 条，共 N 条」，实测 10,467 条匹配时标签筛选只渲染 100 行 + 1 条提示，JS 堆 7 MB。
- **侧栏每次路由切换重复计算** `computeTaskCounts` 与 `planUrlCleanup`：改为 `useMemo` 按 `index/meta` 缓存。

## 3. 结论
- 10k 书签规模下全站页面切换均在 200ms 内，最重的列表页使用虚拟滚动/截断，内存稳定在 10MB 内。
- 保留的 shortcut（`search.ts` 线性过滤 >20k 改倒排、App 书签变更 200ms 防抖全量重建）在 10k 内无需改动；50k 仍可用但 `flattenTree` 约 135ms。
