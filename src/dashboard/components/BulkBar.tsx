import { useEffect, useRef, type ReactNode } from 'react';
import { t, tn } from '../../core/i18n';

export interface BulkAction {
  id?: string;
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  danger?: boolean;
  ok?: boolean;
  disabled?: boolean;
}

export function BulkBar({
  count,
  actions,
  onClear,
  extra,
  inline,
}: {
  count: number;
  actions: BulkAction[];
  onClear: () => void;
  extra?: ReactNode;
  inline?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = count > 0;

  useEffect(() => {
    const root = document.documentElement;
    if (!visible || inline || !ref.current) {
      root.style.removeProperty('--bulkbar-h');
      return;
    }
    const el = ref.current;
    const update = () => {
      root.style.setProperty('--bulkbar-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro) ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
      root.style.removeProperty('--bulkbar-h');
    };
  }, [visible, actions.length, inline]);

  if (!visible) return null;
  return (
    <div
      ref={ref}
      className={`card card-sub ${inline ? 'bulk-bar-inline' : 'bulk-bar'}`}
      role="region"
      aria-label={t('批量操作')}
    >
      <div className="card-body flex flex-wrap items-center gap-2 !py-3">
        <span className="shrink-0 text-sm font-medium">{tn(count, '已选 {v0} 条')}</span>
        {extra}
        {actions.map((a, i) => (
          <button
            key={a.id ?? `${a.label}-${i}`}
            type="button"
            className={`btn btn-sm ${a.danger ? 'btn-danger' : ''} ${a.ok ? 'btn-ok' : ''}`}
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
