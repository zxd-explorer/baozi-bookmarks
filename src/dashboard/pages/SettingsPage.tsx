import { useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { useScanStore } from '../store/scan';
import { STORAGE_KEYS, clearAllStored, setStored } from '../../core/storage';
import { runThemeReveal } from '../lib/theme-transition';
import { DEFAULT_SETTINGS } from '../../core/types';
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

  const resetAll = () => {
    void (async () => {
      useScanStore.getState().cancel();
      // cancel() 内部的 setStored 是异步的，让它在清理前先写完
      await new Promise((r) => setTimeout(r, 0));
      await clearAllStored();
      useAppStore.setState({
        settings: DEFAULT_SETTINGS,
        meta: {},
        ops: [],
        audit: [],
        rules: [],
        smartFolders: [],
        snapshots: [],
        visits: {},
        lastVisit: {},
        historyLoaded: false,
        loaded: false,
      });
      useUiStore.setState({ organizeTurns: [], toasts: [], confirm: null, paletteOpen: false, bookmarkFilter: null });
      useUiStore.getState().resetOrganizeDraft();
      // 整页重载，等同新装插件：路由回到默认、内存状态全部重来、新手引导会出现
      location.hash = '#/overview';
      location.reload();
    })();
  };

  const patch = (next: Partial<typeof settings>) => {
    void setSettings({
      ai: { ...settings.ai, ...(next.ai ?? {}) },
      scan: { ...settings.scan, ...(next.scan ?? {}) },
      ui: { ...settings.ui, ...(next.ui ?? {}) },
      sync: next.sync ?? settings.sync,
      customTags: next.customTags ?? settings.customTags,
    }).then(() => setSavedAt(Date.now()));
  };

  return (
    <div className="page">
      <PageHeader title="设置" subtitle="显示、扫描与帮助">
        {savedAt && <span className="text-xs text-[var(--text-3)]">已自动保存</span>}
      </PageHeader>

      <Section title="外观与显示">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          <div>
            <div className="mb-3 text-xs text-[var(--text-3)]">主题</div>
            <div className="tab-strip" role="tablist" aria-label="主题">
              {THEMES.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={settings.ui.theme === t.id}
                    onClick={(e) => {
                      runThemeReveal(
                        () => patch({ ui: { ...settings.ui, theme: t.id } }),
                        { x: e.clientX, y: e.clientY },
                      );
                    }}
                    className="inline-flex items-center gap-1.5"
                  >
                    <Icon size={14} strokeWidth={1.75} aria-hidden />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="mb-3 text-xs text-[var(--text-3)]">书签显示方式</div>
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
          </div>
        </div>
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="扫描方式">
          <details>
            <summary className="cursor-pointer py-1 text-sm text-[var(--text-2)]">高级设置</summary>
            <div className="mt-5 grid grid-cols-1 gap-5">
              <label className="block">
                <span className="mb-2 block text-xs text-[var(--text-3)]">同时检查几个网站（1–16）</span>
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
                <span className="mb-2 block text-xs text-[var(--text-3)]">每个网站最多等多久（毫秒）</span>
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
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  className="accent-[var(--accent)]"
                  checked={settings.scan.checkIntranet}
                  onChange={(e) => patch({ scan: { ...settings.scan, checkIntranet: e.target.checked } })}
                />
                检查内网与本地地址（默认跳过）
              </label>
              <label className="flex items-center gap-2.5 text-sm">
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

        <Section title="多设备同步">
          <div className="space-y-3">
            <label className="flex items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 accent-[var(--accent)]"
                checked={settings.sync}
                onChange={(e) => patch({ sync: e.target.checked })}
              />
              <span>通过浏览器账号同步标签、规则与智能文件夹</span>
            </label>
          </div>
        </Section>

        <Section title="已忽略的链接">
          {(() => {
            const ignored = Object.entries(meta).filter(([, e]) => e.ignored);
            if (ignored.length === 0) return <p className="text-sm text-[var(--text-3)]">没有忽略的链接</p>;
            return (
              <div className="panel">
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

        <Section title="帮助与数据">
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={() => patch({ ui: { ...settings.ui, onboarded: false } })}>
              重新看一遍新手引导
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() =>
                askConfirm(
                  '恢复出厂设置？会清空 AI 配置（密钥/模型）、标签与备注、规则、智能文件夹、恢复点、操作记录和同步设置；书签本身不受影响，且无法撤销。',
                  resetAll,
                  true,
                )
              }
            >
              恢复出厂设置
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() =>
                askConfirm('清除所有操作记录？清除后之前的操作不能再撤销。', () => {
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
  );
}
