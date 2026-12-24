import { tn } from '../../core/i18n';
import { visibleEditedChanges } from '../../core/edited';
import { useAppStore } from '../store/app';
import { BookmarkEditedBox } from './BookmarkEditedBox';
import { Section } from './Guide';
import type { FlatBookmark } from '../../core/types';

/** 已编辑但已不满足当前页面问题条件（从列表消失）的书签，单独集中展示，避免用户找不到。 */
export function EditedBookmarksSection({ bookmarks }: { bookmarks: FlatBookmark[] }) {
  const meta = useAppStore((s) => s.meta);
  const visible = bookmarks.filter((b) => {
    const entry = meta[b.urlKey];
    return !!visibleEditedChanges(entry?.editedChanges, {
      title: b.title,
      url: b.url,
      tags: entry?.tags ?? [],
      note: entry?.note ?? '',
      alias: entry?.alias ?? '',
    });
  });
  if (visible.length === 0) return null;
  return (
    <Section title={tn(visible.length, '已编辑的书签 {v0} 条')}>
      <div className="panel max-h-72 overflow-y-auto">
        {visible.map((b) => (
          <div key={b.id} className="row !items-start">
            <span className="min-w-0 flex-1 text-xs">
              <a
                href={b.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block truncate text-sm font-medium hover:text-[var(--accent-ink)] hover:underline"
              >
                {b.title || b.url}
              </a>
              <span className="block truncate text-xs text-[var(--text-3)]" title={b.url}>
                {b.url}
              </span>
              <div>
                <BookmarkEditedBox
                  changes={meta[b.urlKey]?.editedChanges}
                  title={b.title}
                  url={b.url}
                  tags={meta[b.urlKey]?.tags}
                  note={meta[b.urlKey]?.note}
                  alias={meta[b.urlKey]?.alias}
                />
              </div>
            </span>
          </div>
        ))}
      </div>
    </Section>
  );
}
