import { useUiStore } from '../store/ui';

export function Toasts() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 flex-col gap-2">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className="card px-4 py-2 text-sm shadow-lg"
          style={{ borderColor: 'var(--seal)' }}
        >
          {t.text}
        </button>
      ))}
    </div>
  );
}
