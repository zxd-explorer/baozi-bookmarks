import { addSnapshot, snapshotFromIndex } from '../../core/snapshots';
import { useAppStore } from '../store/app';

export async function snapshotBeforeChange(summary = '操作前自动备份'): Promise<void> {
  const { index, meta, tree, snapshots, ops, setSnapshots } = useAppStore.getState();
  if (index.bookmarks.length === 0) return;
  const recent = ops.filter((o) => !o.undone).slice(0, 10).map((o) => o.summary);
  const changes = [summary, ...recent];
  const snap = snapshotFromIndex(index, meta, tree, summary, changes);
  await setSnapshots(addSnapshot(snapshots, snap));
}


/** 手动创建恢复点（恢复与撤销 / 导入导出页共用）。 */
export async function takeSnapshotNow(summary = '手动创建'): Promise<boolean> {
  const { index, meta, tree, snapshots, ops, setSnapshots } = useAppStore.getState();
  if (index.bookmarks.length === 0) return false;
  const recent = ops.filter((o) => !o.undone).slice(0, 10).map((o) => o.summary);
  const snap = snapshotFromIndex(index, meta, tree, summary, [summary, ...recent]);
  await setSnapshots(addSnapshot(snapshots, snap));
  return true;
}
