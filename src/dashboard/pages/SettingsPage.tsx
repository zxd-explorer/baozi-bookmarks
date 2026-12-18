import { useEffect, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { AI_PRESETS, callChat } from '../../core/ai/providers';
import { hasHostPermission, requestHostPermission } from '../lib/permissions';
import { ThreeState } from '../components/ThreeState';

export function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.ui.dark);
  }, [settings.ui.dark]);

  const patch = (next: Partial<typeof settings>) => {
    void setSettings({
      ai: { ...settings.ai, ...(next.ai ?? {}) },
      scan: { ...settings.scan, ...(next.scan ?? {}) },
      ui: { ...settings.ui, ...(next.ui ?? {}) },
    });
  };

  const testAi = async () => {
    setTesting(true);
    try {
      const ok = (await hasHostPermission()) || (await requestHostPermission());
      if (!ok) {
        pushToast('需要访问网站的权限才能连 AI 接口');
        return;
      }
      const reply = await callChat(settings.ai, '只回复两个字：正常');
      pushToast(`连接正常：${reply.slice(0, 20)}`);
    } catch (err) {
      pushToast(`连接失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTesting(false);
    }
  };

  const preset = AI_PRESETS.find((p) => p.baseUrl === settings.ai.baseUrl);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-xl font-bold">设置</h1>
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <section className="card mb-4 p-4">
          <h2 className="mb-3 text-sm font-semibold">AI 接口（用于标签、重命名、自然语言指令）</h2>
          <div className="space-y-3 text-sm">
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">服务商预设</span>
              <select
                className="input"
                value={preset?.id ?? 'custom'}
                onChange={(e) => {
                  const p = AI_PRESETS.find((x) => x.id === e.target.value);
                  if (p) patch({ ai: { baseUrl: p.baseUrl, apiKey: settings.ai.apiKey, model: settings.ai.model, privacy: settings.ai.privacy } });
                }}
              >
                {AI_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">Base URL（填到 /v1 这一级）</span>
              <input
                className="input"
                value={settings.ai.baseUrl}
                placeholder="https://api.deepseek.com/v1"
                onChange={(e) => patch({ ai: { baseUrl: e.target.value, apiKey: settings.ai.apiKey, model: settings.ai.model, privacy: settings.ai.privacy } })}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">API Key（只存本机）</span>
              <input
                className="input"
                type="password"
                value={settings.ai.apiKey}
                onChange={(e) => patch({ ai: { baseUrl: settings.ai.baseUrl, apiKey: e.target.value, model: settings.ai.model, privacy: settings.ai.privacy } })}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">模型名</span>
              <input
                className="input"
                value={settings.ai.model}
                placeholder="例如 deepseek-chat"
                onChange={(e) => patch({ ai: { baseUrl: settings.ai.baseUrl, apiKey: settings.ai.apiKey, model: e.target.value, privacy: settings.ai.privacy } })}
              />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={settings.ai.privacy}
                onChange={(e) => patch({ ai: { baseUrl: settings.ai.baseUrl, apiKey: settings.ai.apiKey, model: settings.ai.model, privacy: e.target.checked } })}
              />
              发送前去掉网址里的查询参数与登录信息
            </label>
            <button className="btn" disabled={testing} onClick={() => void testAi()}>
              {testing ? '测试中…' : '测试连接'}
            </button>
          </div>
        </section>

        <section className="card mb-4 p-4">
          <h2 className="mb-3 text-sm font-semibold">扫描</h2>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">并发数（1–16）</span>
              <input
                className="input"
                type="number"
                min={1}
                max={16}
                value={settings.scan.concurrency}
                onChange={(e) => patch({ scan: { concurrency: Math.max(1, Math.min(16, Number(e.target.value) || 4)), timeout: settings.scan.timeout } })}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">超时（毫秒）</span>
              <input
                className="input"
                type="number"
                min={1000}
                step={1000}
                value={settings.scan.timeout}
                onChange={(e) => patch({ scan: { concurrency: settings.scan.concurrency, timeout: Math.max(1000, Number(e.target.value) || 10000) } })}
              />
            </label>
          </div>
        </section>

        <section className="card p-4">
          <h2 className="mb-3 text-sm font-semibold">外观与引导</h2>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={settings.ui.dark} onChange={(e) => patch({ ui: { dark: e.target.checked, onboarded: settings.ui.onboarded, theme: settings.ui.theme } })} />
              暗色模式
            </label>
            <button
              className="btn"
              onClick={() => patch({ ui: { dark: settings.ui.dark, onboarded: false, theme: settings.ui.theme } })}
            >
              重新看一遍引导
            </button>
          </div>
        </section>
      </ThreeState>
    </div>
  );
}
