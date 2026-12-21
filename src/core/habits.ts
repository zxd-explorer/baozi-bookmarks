import { t } from './i18n';
import type { BookmarkIndex } from './types';
import { hostOf } from './url';

export interface Habits {
  byMonth: { month: string; count: number }[];
  topDomains: { domain: string; count: number }[];
  neverVisited: number;
  readRatio: number;
}

export function computeHabits(index: BookmarkIndex, visitsByBookmarkId: Record<string, number>): Habits {
  const months = new Map<string, number>();
  const domains = new Map<string, number>();
  let visited = 0;
  for (const b of index.bookmarks) {
    const d = b.dateAdded ? new Date(b.dateAdded) : null;
    const month = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : t('未知');
    months.set(month, (months.get(month) ?? 0) + 1);
    const host = hostOf(b.url) || t('其他');
    domains.set(host, (domains.get(host) ?? 0) + 1);
    if ((visitsByBookmarkId[b.id] ?? 0) > 0) visited++;
  }
  const total = index.bookmarks.length;
  return {
    byMonth: [...months.entries()].map(([month, count]) => ({ month, count })).sort((a, b) => a.month.localeCompare(b.month)),
    topDomains: [...domains.entries()]
      .map(([domain, count]) => ({ domain, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    neverVisited: total - visited,
    readRatio: total === 0 ? 0 : Math.round((visited / total) * 100),
  };
}
