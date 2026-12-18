# ADR-002 数据模型：meta 按 urlKey 存

## 决定
`baozi.meta` 的键是规范化 URL（`urlKey`，见 `core/url.ts`），不是 bookmarkId。

## 理由
书签被删除后重建（撤销、导入、恢复点）会拿到新的 bookmarkId，按 id 存会丢标签、备注、扫描结果。按 urlKey 存可以跨重建保留，也方便恢复点合并（`mergeMetaOnRestore`）。

## 后果
- 同一 URL 的多个书签共享一份元数据（符合去重后的语义）。
- 改 URL（重定向更新）后旧 key 的元数据不会自动迁移，可后续补。
- `urlKey` 为空的非 http 书签不参与标签/扫描。
