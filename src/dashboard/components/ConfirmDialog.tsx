import { useUiStore } from '../store/ui';
import { Dialog } from './Dialog';

export function ConfirmDialog() {
  const confirm = useUiStore((s) => s.confirm);
  const close = useUiStore((s) => s.closeConfirm);
  return (
    <Dialog open={confirm !== null} onClose={close} label="确认操作">
      {confirm && (
        <div className="p-6">
          <h2 className="text-base font-bold">请确认</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--text-2)]">{confirm.text}</p>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className="btn" onClick={close}>
              取消
            </button>
            <button
              type="button"
              className={confirm.danger ? 'btn btn-danger-solid' : 'btn btn-primary'}
              onClick={() => {
                confirm.onOk();
                close();
              }}
            >
              确定
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
