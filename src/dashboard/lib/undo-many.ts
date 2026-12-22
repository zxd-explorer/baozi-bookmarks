import { t } from '../../core/i18n';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';

/** 逆序逐条撤销（多个 op）；失败跳过并在最后汇总提示。 */
export async function undoAll(opIds: string[]): Promise<{ undone: number; failed: number }> {
  let undone = 0;
  let failed = 0;
  for (const id of [...opIds].reverse()) {
    try {
      await useAppStore.getState().undo(id);
      undone++;
    } catch {
      failed++;
    }
  }
  if (failed > 0) useUiStore.getState().pushToast(t('有 {v0} 条撤销失败', { v0: failed }));
  return { undone, failed };
}
