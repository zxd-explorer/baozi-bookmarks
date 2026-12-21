import { useUiStore } from '../store/ui';
import { t } from '../../core/i18n';

export function Toasts() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-5 left-1/2 z-50 flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((toast) => (
        <div key={toast.id} className="card card-sub flex max-w-full items-center gap-3 px-4 py-2 text-sm shadow-lg">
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
      ))}
    </div>
  );
}
