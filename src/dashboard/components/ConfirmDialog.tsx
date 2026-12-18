import { useUiStore } from '../store/ui';

export function ConfirmDialog() {
  const confirm = useUiStore((s) => s.confirm);
  const close = useUiStore((s) => s.closeConfirm);
  if (!confirm) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={close}>
      <div className="card w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
        <p className="text-sm leading-6">{confirm.text}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn" onClick={close}>
            取消
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              confirm.onOk();
              close();
            }}
          >
            确定
          </button>
        </div>
      </div>
    </div>
  );
}
