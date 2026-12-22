import type { ReactNode } from 'react';
import { t } from '../../core/i18n';

export interface BulkAction {
  id?: string;
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export function BulkBar({
  count,
  actions,
  onClear,
  extra,
}: {
  count: number;
  actions: BulkAction[];
  onClear: () => void;
  extra?: ReactNode;
}) {
  if (count <= 0) return null;
  return (
    <div className="card card-sub sticky bottom-0 z-20" role="region" aria-label={t('批量操作')}>
      <div className="card-body flex flex-wrap items-center gap-2 !py-3">
        <span className="shrink-0 text-sm font-medium">{t('已选 {v0} 条', { v0: count })}</span>
        {extra}
        {actions.map((a, i) => (
          <button
            key={a.id ?? `${a.label}-${i}`}
            type="button"
            className={`btn btn-sm ${a.danger ? 'btn-danger' : ''}`}
            disabled={a.disabled}
            onClick={a.onClick}
          >
            {a.icon}
            {a.label}
          </button>
        ))}
        <button type="button" className="btn btn-sm btn-ghost ml-auto" onClick={onClear}>
          {t('取消选择')}
        </button>
      </div>
    </div>
  );
}
