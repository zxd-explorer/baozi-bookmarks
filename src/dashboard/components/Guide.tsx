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
  title,
  action,
  className,
  style,
  children,
}: {
  title: string;
  action?: ReactNode;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <section className={`card ${className ?? ''}`} style={style}>
      <div className="card-head">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      <div className="card-body">{children}</div>
    </section>
  );
}
