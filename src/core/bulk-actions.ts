export type BulkGroup = 'dead' | 'redirected' | 'needs-review';
export type BulkActionId = 'edit' | 'search' | 'ok' | 'update' | 'recheck' | 'ignore' | 'delete';

/** 扫描分组选中后统一提供的操作；单条提供完整动作，多条只留批量动作（编辑/搜索仅单条可用）。 */
export function bulkActionsFor(_group: BulkGroup, count: number): BulkActionId[] {
  if (count <= 0) return [];
  if (count === 1) return ['ok', 'update', 'search', 'edit', 'recheck', 'ignore', 'delete'];
  return ['ok', 'update', 'recheck', 'ignore', 'delete'];
}
