import { Info } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';

export function AiNotice() {
  const settings = useAppStore((s) => s.settings);
  const setRoute = useUiStore((s) => s.setRoute);
  const ready = Boolean(settings.ai.baseUrl && settings.ai.apiKey && settings.ai.model);
  if (ready) return null;
  return (
    <div className="notice">
      <span className="flex items-center gap-2">
        <Info size={15} strokeWidth={1.75} aria-hidden />
        未配置 AI 助手；本地整理不受影响（AI 功能需另行开通）
      </span>
      <button type="button" className="btn btn-sm" onClick={() => setRoute('ai')}>
        去配置 →
      </button>
    </div>
  );
}
