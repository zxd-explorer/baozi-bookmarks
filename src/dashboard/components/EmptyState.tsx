import type { LucideIcon } from 'lucide-react';

export function EmptyState({
  icon: Icon,
  title,
  desc,
  action,
}: {
  icon: LucideIcon;
  title: string;
  desc?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="empty-state">
      <Icon size={22} strokeWidth={1.5} aria-hidden />
      <span className="text-sm text-[var(--text-2)]">{title}</span>
      {desc && <span className="text-xs">{desc}</span>}
      {action && (
        <div className="mt-2">
          <button type="button" className="btn btn-sm" onClick={action.onClick}>
            {action.label}
          </button>
        </div>
      )}
    </div>
  );
}
