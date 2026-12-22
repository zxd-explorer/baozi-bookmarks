import { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useUiStore, toastDuration, type ToastItem } from '../store/ui';
import { t } from '../../core/i18n';

function ToastRow({ toast }: { toast: ToastItem }) {
  const dismiss = useUiStore((s) => s.dismissToast);
  const duration = toast.duration ?? toastDuration(toast.action);
  const [paused, setPaused] = useState(false);
  const remaining = useRef(duration);
  const startedAt = useRef(0);

  useEffect(() => {
    if (paused) return;
    startedAt.current = Date.now();
    const timer = window.setTimeout(() => dismiss(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
    };
  }, [paused, dismiss, toast.id]);

  return (
    <div
      className="card card-sub toast relative flex max-w-full items-center gap-3 overflow-hidden px-4 py-2 text-sm shadow-lg"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <span>{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              className="font-semibold underline underline-offset-2"
              style={{ color: 'var(--accent-ink)' }}
              onClick={() => {
                toast.action?.run();
                dismiss(toast.id);
              }}
            >
              {toast.action.label}
            </button>
          )}
          <button type="button" className="icon-btn !h-5 !w-5" aria-label={t('关闭提示')} onClick={() => dismiss(toast.id)}>
            ×
          </button>
        </div>
        {toast.hint && (
          <div className="mt-0.5 flex items-center gap-1 text-xs" style={{ color: 'var(--ok)' }}>
            <ShieldCheck size={12} strokeWidth={1.75} aria-hidden />
            {toast.hint}
          </div>
        )}
      </div>
      {toast.action && (
        <span
          className="toast-progress"
          style={{ animationDuration: `${duration}ms`, animationPlayState: paused ? 'paused' : 'running' }}
          aria-hidden
        />
      )}
    </div>
  );
}

export function Toasts() {
  const toasts = useUiStore((s) => s.toasts);
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-5 left-1/2 z-50 flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((toast) => (
        <ToastRow key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
