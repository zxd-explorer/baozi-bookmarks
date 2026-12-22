export type BulkGroup = 'dead' | 'redirected' | 'needs-review';
export type BulkActionId = 'delete' | 'recheck' | 'ignore' | 'edit' | 'update';

/** 扫描分组选中后应提供的批量动作；没有选中返回空。 */
export function bulkActionsFor(group: BulkGroup, count: number): BulkActionId[] {
  if (count <= 0) return [];
  switch (group) {
    case 'dead':
      return ['delete', 'recheck', 'ignore', 'edit'];
    case 'redirected':
      return ['update', 'ignore', 'edit'];
    case 'needs-review':
      return ['recheck', 'ignore', 'edit'];
  }
}
