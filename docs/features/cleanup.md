# 功能契约：清理（扫描 / 重复 / 文件夹）

## 链接检查
- 首次扫描申请 optional `<all_urls>`；拒绝则只禁用扫描。
- 扫描在 `src/worker/scan.worker.ts`：并发 1–16（默认 4）、超时（默认 10000ms）、`credentials: 'omit'`、`cache: 'no-store'`。
- 跳过内网地址与含凭据 URL（`core/url.ts` 的 `isIntranet` / `hasCredentials`）。
- 分类：2xx → ok；404/410 → dead；其余状态与 Abort/Timeout → needs-review；网络错误 → dead。
- 302 后 `finalUrl` 与规范化原地址不同 → redirected。
- 进度：running / paused / done；暂停 terminate Worker 并保留未完成项，继续时用剩余项重启；放弃清空。
- 断点：暂停/异常时把 `{ pending, done, total, results }` 存 `baozi.scanState`；下次打开扫描页 `hydrate()` 恢复为 paused 并恢复已完成结果，可继续。
- 结果写 `meta[urlKey].check`（持久），完成后清空 `baozi.scanState`。
- 扫描进行中/暂停时已返回的结果通过 `liveMeta` 实时叠加，上方统计卡与下方分组实时变化。
- 页面按结果分组（打不开/网址已搬家/待确认/其他结果），左侧竖向黏性跳转导航可在各组间定位；每组内按网站域名分组默认折叠，显示条数与「全选该网站」；展开后的每条显示标题与完整网址，操作按钮紧跟标题。
- 页内可「删除」「更新地址」（先确认）「其实能用」（标 ok 后可撤销；按钮变绿色「已标记能用（取消）」，再点恢复为「其实能用」并回到原位）；均写 op + audit。
- 死链聚合显示数量。

## 重复书签
- 分组：`urlKey` 相同且非空（`core/dedupe.ts`）。
- 默认保留：访问次数最多（有 history 数据时），否则最早创建；可单选改。
- 删除其余：记录 op（可撤销）+ audit。
- 页头「一键清理全部重复」：按当前保留规则每组保留 1 条，删除其余（确认 + 恢复点 + op + audit + toast 撤销）。

## 文件夹
- 空文件夹：子树书签数为 0 且 depth ≥ 1（递归空文件夹算空）；批量删除只删最上层选中节点，delete op 记录完整子树，撤销可还原嵌套目录。
- 单书签文件夹：直属 1 条书签且无子文件夹 → 合并到上级（移动 + 删空文件夹）。
- 书签栏污染：顶层 > 50 提示 + 批量移到「其他书签」。
- 层级太深的书签：depth ≥ 2 的书签移到最外层文件夹（如「书签栏」），并用原文件夹名打标签（`core/flatten.ts`）；合并/整理删除目录均写 delete op。
- 撤销目录删除时记录旧 id → 新 id 映射并回填到待撤销的 move op；撤销失败不标记 undone。

## 测试
- `src/core/core.test.ts`（dedupe / folder / search is:dup）
- `src/core/features.test.ts`（classify / dormant / pollute / flatten）
