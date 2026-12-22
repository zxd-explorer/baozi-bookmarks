import { useEffect, useState } from 'react';
import { t } from '../../core/i18n';
import { useUiStore } from '../store/ui';
import { Dialog } from './Dialog';

export function ConfirmDialog() {
  const confirm = useUiStore((s) => s.confirm);
  const close = useUiStore((s) => s.closeConfirm);
  const [selectValue, setSelectValue] = useState('');

  useEffect(() => {
    setSelectValue(confirm?.select?.value ?? '');
  }, [confirm]);

  return (
    <Dialog open={confirm !== null} onClose={close} label={t('确认操作')}>
      {confirm && (
        <div className="p-6">
          <h2 className="text-base font-bold">{t('请确认')}</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--text-2)]">{confirm.text}</p>
          {confirm.bullets && confirm.bullets.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-xs leading-5 text-[var(--text-2)]">
              {confirm.bullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          )}
          {confirm.select && (
            <label className="mt-3 block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">{confirm.select.label}</span>
              <select
                className="input text-sm"
                value={selectValue}
                onChange={(e) => {
                  setSelectValue(e.target.value);
                  confirm.select?.onChange(e.target.value);
                }}
              >
                {confirm.select.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {confirm.sample && confirm.sample.length > 0 && (
            <div className="panel mt-3 max-h-28 overflow-auto p-2 text-xs">
              {confirm.sample.slice(0, 3).map((s, i) => (
                <div key={i} className="truncate py-0.5 font-mono text-[var(--text-2)]" title={s}>
                  {s}
                </div>
              ))}
            </div>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className="btn" onClick={close}>
              {t('取消')}</button>
            <button
              type="button"
              className={confirm.danger ? 'btn btn-danger-solid' : 'btn btn-primary'}
              onClick={() => {
                confirm.onOk();
                close();
              }}
            >
              {t('确定')}</button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
