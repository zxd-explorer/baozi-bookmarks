import { Check, Search } from 'lucide-react';
import { t } from '../../core/i18n';
import { bookmarkSearchUrl, type SearchEngine } from '../../core/search-engine';
import { useAppStore } from '../store/app';

/** 用配置的搜索引擎在新标签页搜索书签名称（空则回退网址）；普通页面回退 window.open。 */
export function openBookmarkSearch(
  engine: SearchEngine | undefined,
  customUrl: string | undefined,
  title: string,
  url: string,
): void {
  const target = bookmarkSearchUrl(engine, title, url, customUrl);
  if (!target) return;
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
    void chrome.tabs.create({ url: target });
  } else {
    window.open(target, '_blank', 'noopener,noreferrer');
  }
}

/** 问题书签旁的搜索按钮：用书签名称在配置的搜索引擎新标签页搜索；编辑后显示「已编辑」。 */
export function BookmarkSearchButton({
  title,
  url,
  edited,
  className,
  onOpen,
  disabled,
}: {
  title: string;
  url: string;
  edited?: boolean;
  className?: string;
  onOpen?: () => void;
  disabled?: boolean;
}) {
  const engine = useAppStore((s) => s.settings.ui.searchEngine);
  const customUrl = useAppStore((s) => s.settings.ui.customSearchUrl);
  const target = bookmarkSearchUrl(engine, title, url, customUrl);
  const label = edited ? t('已编辑') : t('搜索');
  const hint = edited ? t('已编辑过，点击仍可再次搜索') : t('用搜索引擎搜索书签名称，找找新网址');
  return (
    <button
      type="button"
      className={`btn btn-sm !min-h-0 !py-0 ${edited ? 'btn-ok' : ''} ${className ?? '!h-7'}`}
      title={hint}
      aria-label={label}
      disabled={!target || disabled}
      onClick={() => {
        openBookmarkSearch(engine, customUrl, title, url);
        onOpen?.();
      }}
    >
      {edited ? <Check size={13} aria-hidden /> : <Search size={13} aria-hidden />}
      {label}
    </button>
  );
}
