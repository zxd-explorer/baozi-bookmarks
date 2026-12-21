import { t } from '../../core/i18n';
import { addSnapshot, snapshotFromIndex } from '../../core/snapshots';
import { useAppStore } from '../store/app';

export async function snapshotBeforeChange(summary = t('操作前自动备份')): Promise<void> {
  const { index, meta, tree, snapshots, ops, setSnapshots } = useAppStore.getState();
  if (index.bookmarks.length === 0) return;
  const recent = ops.filter((o) => !o.undone).slice(0, 10).map((o) => o.summary);
  const changes = [summary, ...recent];
  const snap = snapshotFromIndex(index, meta, tree, summary, changes);
  await setSnapshots(addSnapshot(snapshots, snap));
}
