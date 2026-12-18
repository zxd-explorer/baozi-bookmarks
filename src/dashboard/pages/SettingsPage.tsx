import { useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { STORAGE_KEYS, setStored } from '../../core/storage';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import type { MetaMap } from '../../core/types';

const THEMES = [
  { id: 'system' as const, label: '跟随系统', icon: Monitor },
  { id: 'light' as const, label: '浅色', icon: Sun },
  { id: 'dark' as const, label: '深色', icon: Moon },
];

export function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const meta = useAppStore((s) => s.meta);
  const setMeta = useAppStore((s) => s.setMeta);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const patch = (next: Partial<typeof settings>) => {
    void setSettings({
      ai: { ...settings.ai, ...(next.ai ?? {}) },
      scan: { ...settings.scan, ...(next.scan ?? {}) },
      ui: { ...settings.ui, ...(next.ui ?? {}) },
      sync: next.sync ?? settings.sync,
    }).then(() => setSavedAt(Date.now()));
  };

  return (
    <div className="page">
      <PageHeader title="设置" subtitle="显示、扫描与帮助">
        {savedAt && <span className="text-xs text-[var(--text-3)]">已自动保存</span>}
      </PageHeader>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,640px)_1fr]">
        <div className="flex flex-col gap-5">
          <Section title="外观">
            <div className="tab-strip" role="tablist" aria-label="主题">
              {THEMES.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={settings.ui.theme === t.id}
                    onClick={() => patch({ ui: { ...settings.ui, theme: t.id } })}
                    className="inline-flex items-center gap-1.5"
                  >
                    <Icon size={14} strokeWidth={1.75} aria-hidden />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </Section>

          <Section title="显示方式">
            <div className="tab-strip" role="tablist" aria-label="书签显示方式">
              {(
                [
                  { id: 'title' as const, label: '仅标题' },
                  { id: 'title_domain' as const, label: '标题 + 域名' },
                  { id: 'title_url' as const, label: '标题 + 网址' },
                ]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={settings.ui.displayMode === m.id}
                  onClick={() => patch({ ui: { ...settings.ui, displayMode: m.id } })}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </Section>

          <Section title="扫描方式">
            <details>
              <summary className="cursor-pointer text-sm text-[var(--text-2)]">高级设置</summary>
              <div className="mt-4 grid grid-cols-1 gap-4">
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[var(--text-3)]">同时检查几个网站（1–16）</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={16}
                    value={settings.scan.concurrency}
                    onChange={(e) =>
                      patch({ scan: { ...settings.scan, concurrency: Math.max(1, Math.min(16, Number(e.target.value) || 4)) } })
                    }
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[var(--text-3)]">每个网站最多等多久（毫秒）</span>
                  <input
                    className="input"
                    type="number"
                    min={1000}
                    step={1000}
                    value={settings.scan.timeout}
                    onChange={(e) =>
                      patch({ scan: { ...settings.scan, timeout: Math.max(1000, Number(e.target.value) || 10000) } })
                    }
                  />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="accent-[var(--accent)]"
                    checked={settings.scan.checkIntranet}
                    onChange={(e) => patch({ scan: { ...settings.scan, checkIntranet: e.target.checked } })}
                  />
                  检查内网与本地地址（默认跳过）
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="accent-[var(--accent)]"
                    checked={settings.scan.followRedirects}
                    onChange={(e) => patch({ scan: { ...settings.scan, followRedirects: e.target.checked } })}
                  />
                  跟随重定向（关闭则把跳转标记为已搬家）
                </label>
              </div>
            </details>
          </Section>
        </div>

        <div className="flex flex-col gap-5">
          <Section title="已忽略的链接">
            {(() => {
              const ignored = Object.entries(meta).filter(([, e]) => e.ignored);
              if (ignored.length === 0) return <p className="text-sm text-[var(--text-3)]">没有忽略的链接</p>;
              return (
                <div className="panel max-h-56 overflow-auto">
                  {ignored.map(([key]) => (
                    <div key={key} className="row">
                      <span className="truncate text-sm">{key}</span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          const next: MetaMap = { ...meta, [key]: { ...meta[key], ignored: false } };
                          void setMeta(next);
                        }}
                      >
                        取消忽略
                      </button>
                    </div>
                  ))}
                </div>
              );
            })()}
          </Section>

          <Section title="多设备同步">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-[var(--accent)]"
                checked={settings.sync}
                onChange={(e) => patch({ sync: e.target.checked })}
              />
              通过浏览器账号同步标签、规则与智能文件夹
            </label>
            <p className="mt-2 text-xs text-[var(--text-3)]">
              只同步标签/备注/规则/设置（不含 API 密钥），书签本身由浏览器同步。开启后重启页面生效。
            </p>
          </Section>

          <Section title="帮助与数据">
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => patch({ ui: { ...settings.ui, onboarded: false } })}>
                重新看一遍新手引导
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() =>
                  askConfirm('清除所有操作记录和系统日志？', () => {
                    void Promise.all([setStored(STORAGE_KEYS.ops, []), setStored(STORAGE_KEYS.audit, [])]).then(() => {
                      useAppStore.setState({ ops: [], audit: [] });
                      pushToast('已清除操作记录');
                    });
                  }, true)
                }
              >
                清除操作记录
              </button>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
