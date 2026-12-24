import { Check } from 'lucide-react';
import { t } from '../../core/i18n';
import { visibleEditedChanges, type EditedChanges } from '../../core/edited';

/** 用户手动改过的标题/网址单独用圆角框显示，只展示当前仍为修改后值的字段。 */
export function BookmarkEditedBox({
  changes,
  title,
  url,
  tags,
  note,
  alias,
}: {
  changes?: EditedChanges;
  title: string;
  url: string;
  tags?: string[];
  note?: string;
  alias?: string;
}) {
  const visible = visibleEditedChanges(changes, { title, url, tags, note, alias });
  if (!visible) return null;
  return (
    <div className="edited-box" role="note">
      <span className="edited-box-head">
        <Check size={12} aria-hidden />
        {t('已编辑')}
      </span>
      {visible.title && (
        <span className="edited-box-item" title={visible.title.after}>
          {t('标题')}：{visible.title.after || t('（空）')}
        </span>
      )}
      {visible.url && (
        <span className="edited-box-item" title={visible.url.after}>
          {t('网址')}：{visible.url.after}
        </span>
      )}
      {visible.tags && (
        <span className="edited-box-item" title={visible.tags.after}>
          {t('标签')}：{visible.tags.after || t('（空）')}
        </span>
      )}
      {visible.note && (
        <span className="edited-box-item" title={visible.note.after}>
          {t('备注')}：{visible.note.after || t('（空）')}
        </span>
      )}
      {visible.alias && (
        <span className="edited-box-item" title={visible.alias.after}>
          {t('别名')}：{visible.alias.after || t('（空）')}
        </span>
      )}
    </div>
  );
}
