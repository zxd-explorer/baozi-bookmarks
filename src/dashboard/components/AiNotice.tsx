import { t } from '../../core/i18n';
import { Info } from 'lucide-react';
import { isAiConfigured } from '../../core/ai/providers';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';

export function AiNotice() {
  const settings = useAppStore((s) => s.settings);
  const setRoute = useUiStore((s) => s.setRoute);
  const ready = isAiConfigured(settings.ai);
  if (ready) return null;
  return (
    <div className="notice">
      <span className="flex items-center gap-2">
        <Info size={15} strokeWidth={1.75} aria-hidden />
        {t('还没配置 AI 助手，本地整理照常能用')}</span>
      <button type="button" className="btn btn-sm" onClick={() => setRoute('ai')}>
        {t('去配置 →')}</button>
    </div>
  );
}
