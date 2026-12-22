import type { CSSProperties, ReactNode } from 'react';

export interface Step {
  title: string;
  body: string;
}

export function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => (
        <li key={s.title} className="step">
          <span className="step-num" aria-hidden>
            {i + 1}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold">{s.title}</div>
            <p className="text-sm text-[var(--text-2)]">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Section({
  id,
  title,
  action,
  className,
  style,
  children,
}: {
  id?: string;
  title: string;
  action?: ReactNode;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <section id={id} className={`card ${className ?? ''}`} style={style}>
      <div className="card-head flex-wrap">
        <h2 className="min-w-0 text-[15px] font-semibold">{title}</h2>
        {action && <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:shrink-0">{action}</div>}
      </div>
      <div className="card-body">{children}</div>
    </section>
  );
}
