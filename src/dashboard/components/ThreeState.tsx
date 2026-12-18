import type { ReactNode } from 'react';
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';

export function ThreeState({
  loading,
  empty,
  error,
  onRetry,
  emptyText = '这里还没有内容',
  children,
}: {
  loading: boolean;
  empty: boolean;
  error: string | null;
  onRetry?: () => void;
  emptyText?: string;
  children: ReactNode;
}) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-16 text-[var(--muted)]">
        <Loader2 size={22} className="animate-spin" />
        <span className="text-sm">正在读取书签…</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-16 text-[var(--seal)]">
        <AlertCircle size={22} />
        <span className="text-sm">{error}</span>
        {onRetry && (
          <button className="btn mt-1" onClick={onRetry}>
            重试
          </button>
        )}
      </div>
    );
  }
  if (empty) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-16 text-[var(--muted)]">
        <Inbox size={22} />
        <span className="text-sm">{emptyText}</span>
      </div>
    );
  }
  return <>{children}</>;
}
