import type { ReactNode } from 'react';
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
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <Icon size={22} strokeWidth={1.5} aria-hidden />
      <span className="text-sm text-[var(--text-2)]">{title}</span>
      {desc && <span className="text-xs">{desc}</span>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
