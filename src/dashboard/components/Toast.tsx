import { useUiStore } from '../store/ui';

export function Toasts() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="card card-sub flex items-center gap-3 px-4 py-2 text-sm shadow-lg">
          <span>{t.text}</span>
          {t.action && (
            <button
              type="button"
              className="font-semibold underline underline-offset-2"
              style={{ color: 'var(--accent-ink)' }}
              onClick={() => {
                t.action?.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          <button type="button" className="icon-btn !h-5 !w-5" aria-label="关闭提示" onClick={() => dismiss(t.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
