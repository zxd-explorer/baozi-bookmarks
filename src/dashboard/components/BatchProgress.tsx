import { t } from '../../core/i18n';
import { ProgressBar } from './Progress';

export function BatchProgress({
  done,
  total,
  label,
  onCancel,
}: {
  done: number;
  total: number;
  label: string;
  onCancel?: () => void;
}) {
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="card card-sub" role="status" aria-live="polite">
      <div className="card-body flex flex-wrap items-center gap-3 !py-3">
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-[var(--text-3)]">
            <span className="truncate">{label}</span>
            <span className="shrink-0 tabular-nums">
              {t('{v0} / {v1}', { v0: done, v1: total })} · {percent}%
            </span>
          </div>
          <ProgressBar percent={percent} />
        </div>
        {onCancel && (
          <button type="button" className="btn btn-sm shrink-0" onClick={onCancel}>
            {t('取消')}
          </button>
        )}
      </div>
    </div>
  );
}
