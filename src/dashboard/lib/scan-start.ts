import { t } from '../../core/i18n';
import { useAppStore } from '../store/app';
import { useScanStore } from '../store/scan';
import { useUiStore } from '../store/ui';
import { requestScanPermissions } from './permissions';
import type { CheckStatus } from '../../core/types';

/** 申请权限并开始扫描未扫描（没有则全部）书签；返回是否已开始。 */
export async function startFullScan(): Promise<boolean> {
  const pushToast = useUiStore.getState().pushToast;
  const perm = await requestScanPermissions();
  if (!perm.host) {
    pushToast(t('没有拿到访问网站的权限，扫描没法开始'));
    return false;
  }
  const { index, meta, settings } = useAppStore.getState();
  const eligible = index.bookmarks.filter((b) => b.urlKey && !meta[b.urlKey]?.ignored);
  const pending = eligible.filter((b) => !meta[b.urlKey]?.check || meta[b.urlKey]?.check?.status === 'pending');
  const items = pending.length > 0 ? pending : eligible;
  if (items.length === 0) {
    pushToast(t('没有可以扫描的书签'));
    return false;
  }
  const before: Record<string, CheckStatus | undefined> = {};
  for (const b of items) before[b.id] = meta[b.urlKey]?.check?.status;
  useUiStore.getState().setRoute('scan');
  void useScanStore.getState().start(
    items.map((b) => ({ id: b.id, url: b.url })),
    {
      concurrency: settings.scan.concurrency,
      timeout: settings.scan.timeout,
      checkIntranet: settings.scan.checkIntranet,
      followRedirects: settings.scan.followRedirects,
    },
    before,
  );
  return true;
}
