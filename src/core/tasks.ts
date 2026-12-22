import type { BookmarkIndex, MetaMap } from './types';
import { findEmptyFolders, findSingleBookmarkFolders } from './folder';
import { countDuplicateExtras } from './dedupe';
import { planFlatten } from './flatten';
import { isUnclassified } from './tree';
import { t } from './i18n';
import { barTopLevelCount, BAR_LIMIT } from './pollute';

export interface TaskCounts {
  unscanned: number;
  broken: number;
  redirected: number;
  needsReview: number;
  duplicates: number;
  emptyFolders: number;
  singleFolders: number;
  deepBookmarks: number;
  unclassified: number;
}

export function computeTaskCounts(index: BookmarkIndex, meta: MetaMap): TaskCounts {
  let unscanned = 0;
  let broken = 0;
  let redirected = 0;
  let needsReview = 0;
  let unclassified = 0;
  for (const b of index.bookmarks) {
    const entry = meta[b.urlKey];
    if (entry?.ignored) continue;
    const st = entry?.check?.status;
    if (!st && b.urlKey) unscanned++;
    else if (st === 'dead') broken++;
    else if (st === 'redirected') redirected++;
    else if (st === 'needs-review') needsReview++;
    if (isUnclassified(b, meta)) unclassified++;
  }
  return {
    unscanned,
    broken,
    redirected,
    needsReview,
    duplicates: countDuplicateExtras(index, meta),
    emptyFolders: findEmptyFolders(index).length,
    singleFolders: findSingleBookmarkFolders(index).length,
    deepBookmarks: planFlatten(index).length,
    unclassified,
  };
}

export interface CleanupStep {
  id: 'scan' | 'duplicates' | 'folders' | 'bar' | 'deep' | 'tags';
  title: string;
  reason: string;
  count: number;
  done: boolean;
  route: 'scan' | 'duplicates' | 'folders' | 'tags';
  canRunInline: boolean;
}

/** 总览整理向导的 6 步：按固定顺序返回，0 条即已完成。 */
export function buildCleanupSteps(index: BookmarkIndex, meta: MetaMap): CleanupStep[] {
  const c = computeTaskCounts(index, meta);
  const bar = barTopLevelCount(index);
  const barPending = bar > BAR_LIMIT ? bar : 0;
  const folderPending = c.emptyFolders + c.singleFolders;
  const doneReason = t('已处理完，暂无需要处理的项目');
  const raw: Omit<CleanupStep, 'done'>[] = [
    {
      id: 'scan',
      title: t('扫描链接'),
      reason:
        c.unscanned > 0
          ? t('还有 {v0} 条书签没检查过；不扫一遍就不知道哪些打不开', { v0: c.unscanned })
          : doneReason,
      count: c.unscanned,
      route: 'scan',
      canRunInline: false,
    },
    {
      id: 'duplicates',
      title: t('清理重复'),
      reason:
        c.duplicates > 0
          ? t('有 {v0} 条重复书签；不清理会让同一个网址越存越多，搜索也更容易重复', { v0: c.duplicates })
          : doneReason,
      count: c.duplicates,
      route: 'duplicates',
      canRunInline: true,
    },
    {
      id: 'folders',
      title: t('清空/单条文件夹'),
      reason:
        folderPending > 0
          ? t('有 {v0} 个空文件夹或单条书签文件夹；不合并会让目录越来越乱', { v0: folderPending })
          : doneReason,
      count: folderPending,
      route: 'folders',
      canRunInline: true,
    },
    {
      id: 'bar',
      title: t('顶层收起'),
      reason:
        barPending > 0
          ? t('顶层有 {v0} 条；不收起来会越来越难找，按分类收起更好找', { v0: barPending })
          : doneReason,
      count: barPending,
      route: 'folders',
      canRunInline: true,
    },
    {
      id: 'deep',
      title: t('深层扁平'),
      reason:
        c.deepBookmarks > 0
          ? t('有 {v0} 条书签藏在多层文件夹里；不整理会越藏越深、找不到', { v0: c.deepBookmarks })
          : doneReason,
      count: c.deepBookmarks,
      route: 'folders',
      canRunInline: false,
    },
    {
      id: 'tags',
      title: t('打标签'),
      reason:
        c.unclassified > 0
          ? t('有 {v0} 条书签未归类；不打标签或归类以后很难找', { v0: c.unclassified })
          : doneReason,
      count: c.unclassified,
      route: 'tags',
      canRunInline: false,
    },
  ];
  return raw.map((s) => ({ ...s, done: s.count === 0 }));
}
