import { t } from './i18n';
import type { BookmarkIndex, MetaMap } from './types';
import { computeTaskCounts } from './tasks';
import { barTopLevelCount, BAR_LIMIT } from './pollute';

export type NextStepFocus =
  | { kind: 'scan-group'; group: 'dead' | 'redirected' | 'needs-review' }
  | { kind: 'folder'; id: string };

export interface NextStep {
  id: 'scan' | 'broken' | 'redirected' | 'duplicates' | 'folders' | 'bar' | 'deep' | 'unclassified' | 'needs-review';
  count: number;
  label: string;
  reason: string;
  route: 'scan' | 'duplicates' | 'folders' | 'tags';
  focus?: NextStepFocus;
  action: 'scan' | 'archive-bar' | 'navigate';
}

/** 按固定优先级挑出「最该做的一件事」；全部为 0 返回 null。 */
export function pickNextStep(index: BookmarkIndex, meta: MetaMap): NextStep | null {
  const c = computeTaskCounts(index, meta);
  if (c.unscanned > 0) {
    return {
      id: 'scan',
      count: c.unscanned,
      label: t('扫描链接'),
      reason: t('还有 {v0} 条书签没检查过；不扫一遍就不知道哪些打不开', { v0: c.unscanned }),
      route: 'scan',
      action: 'scan',
    };
  }
  if (c.broken > 0) {
    return {
      id: 'broken',
      count: c.broken,
      label: t('打不开的书签'),
      reason: t('这 {v0} 条链接打不开；不处理会一直占着位置，删掉或改地址后更好找', { v0: c.broken }),
      route: 'scan',
      focus: { kind: 'scan-group', group: 'dead' },
      action: 'navigate',
    };
  }
  if (c.redirected > 0) {
    return {
      id: 'redirected',
      count: c.redirected,
      label: t('网址已搬家'),
      reason: t('这 {v0} 条网址换了新地址；不更新点开时还会跳到旧地址', { v0: c.redirected }),
      route: 'scan',
      focus: { kind: 'scan-group', group: 'redirected' },
      action: 'navigate',
    };
  }
  if (c.duplicates > 0) {
    return {
      id: 'duplicates',
      count: c.duplicates,
      label: t('重复书签'),
      reason: t('有 {v0} 条重复书签；不清理会让同一个网址越存越多，搜索也更容易重复', { v0: c.duplicates }),
      route: 'duplicates',
      action: 'navigate',
    };
  }
  if (c.emptyFolders > 0 || c.singleFolders > 0) {
    const count = c.emptyFolders + c.singleFolders;
    return {
      id: 'folders',
      count,
      label: t('文件夹'),
      reason: t('空文件夹或单条文件夹有 {v0} 个；不合并会让目录越来越乱', { v0: count }),
      route: 'folders',
      action: 'navigate',
    };
  }
  const bar = barTopLevelCount(index);
  if (bar > BAR_LIMIT) {
    return {
      id: 'bar',
      count: bar,
      label: t('书签栏顶层太多'),
      reason: t('顶层有 {v0} 条；不收起来会越来越难找，按分类收起更好找', { v0: bar }),
      route: 'folders',
      // '__bar__' 是 Folders 页「批量收起」区域的焦点标记
      focus: { kind: 'folder', id: '__bar__' },
      action: 'archive-bar',
    };
  }
  if (c.deepBookmarks > 0) {
    return {
      id: 'deep',
      count: c.deepBookmarks,
      label: t('层级太深的书签'),
      reason: t('有 {v0} 条书签藏在多层文件夹里；不整理会越藏越深、找不到', { v0: c.deepBookmarks }),
      route: 'folders',
      action: 'navigate',
    };
  }
  if (c.unclassified > 0) {
    return {
      id: 'unclassified',
      count: c.unclassified,
      label: t('未归类'),
      reason: t('还有 {v0} 条书签没进子文件夹也没标签；不打标签或归类以后很难找', { v0: c.unclassified }),
      route: 'tags',
      action: 'navigate',
    };
  }
  if (c.needsReview > 0) {
    return {
      id: 'needs-review',
      count: c.needsReview,
      label: t('待确认'),
      reason: t('有 {v0} 条链接需要你确认是否可用；不确认会一直挂在待确认里', { v0: c.needsReview }),
      route: 'scan',
      focus: { kind: 'scan-group', group: 'needs-review' },
      action: 'navigate',
    };
  }
  return null;
}
