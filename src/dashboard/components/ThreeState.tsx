import { t } from '../../core/i18n';
import type { ReactNode } from 'react';
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';

export function ThreeState({
  loading,
  empty,
  error,
  onRetry,
  emptyText = t('这里还没有内容'),
  emptyAction,
  children,
}: {
  loading: boolean;
  empty: boolean;
  error: string | null;
  onRetry?: () => void;
  emptyText?: string;
  emptyAction?: ReactNode;
  children: ReactNode;
}) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-16 text-[var(--text-3)]">
        <Loader2 size={22} className="animate-spin" aria-hidden />
        <span className="text-sm" role="status">{t('正在读取书签…')}</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-16 text-[var(--accent-ink)]">
        <AlertCircle size={22} aria-hidden />
        <span className="max-w-full break-words text-center text-sm" role="alert">{error}</span>
        {onRetry && (
          <button type="button" className="btn mt-1" onClick={onRetry}>
            {t('重试')}</button>
        )}
      </div>
    );
  }
  if (empty) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center text-[var(--text-3)]">
        <Inbox size={22} aria-hidden />
        <span className="max-w-full break-words text-sm">{emptyText}</span>
        {emptyAction}
      </div>
    );
  }
  return <>{children}</>;
}
