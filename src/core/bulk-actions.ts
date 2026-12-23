export type BulkGroup = 'dead' | 'redirected' | 'needs-review';
export type BulkActionId = 'edit' | 'search' | 'ok' | 'update' | 'recheck' | 'ignore' | 'delete';

/** 扫描分组选中后统一提供的操作（各分组/站点一致）；没有选中返回空。 */
export function bulkActionsFor(_group: BulkGroup, count: number): BulkActionId[] {
  if (count <= 0) return [];
  return ['edit', 'search', 'ok', 'update', 'recheck', 'ignore', 'delete'];
}
