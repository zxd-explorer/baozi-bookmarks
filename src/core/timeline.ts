import { localeTag, t } from './i18n';
import type { BookmarkIndex, FlatBookmark } from './types';

export interface TimelineGroup {
  key: string;
  label: string;
  bookmarks: FlatBookmark[];
}

export function groupTimeline(index: BookmarkIndex): TimelineGroup[] {
  const monthFormat = new Intl.DateTimeFormat(localeTag(), { year: 'numeric', month: 'long' });
  const map = new Map<string, FlatBookmark[]>();
  for (const b of index.bookmarks) {
    const d = b.dateAdded ? new Date(b.dateAdded) : null;
    const key = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : 'unknown';
    const list = map.get(key) ?? [];
    list.push(b);
    map.set(key, list);
  }
  return [...map.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, bookmarks]) => {
      let label = t('未知时间');
      if (key !== 'unknown') {
        const [year, month] = key.split('-').map(Number);
        label = monthFormat.format(new Date(year, month - 1, 1));
      }
      return {
        key,
        label,
        bookmarks: bookmarks.sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0)),
      };
    });
}
