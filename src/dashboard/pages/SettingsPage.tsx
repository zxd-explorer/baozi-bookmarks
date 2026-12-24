import { useEffect, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { useScanStore } from '../store/scan';
import { STORAGE_KEYS, clearAllStored, setStored } from '../../core/storage';
import { mergeSettings } from '../store/app';
import { newOpId } from '../../core/undo';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { THEMES } from '../lib/theme';
import { TabStrip } from '../components/TabStrip';
import { t, type LangPref } from '../../core/i18n';
import { SEARCH_ENGINES, validateCustomSearchUrl, type SearchEngine } from '../../core/search-engine';
import { parseExcludedHosts } from '../../core/scan-select';

export function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const meta = useAppStore((s) => s.meta);
  const updateMetaEntry = useAppStore((s) => s.updateMetaEntry);
  const syncFailed = useAppStore((s) => s.syncFailed);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const undo = useAppStore((s) => s.undo);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [excludedText, setExcludedText] = useState(() => (settings.scan.excludedHosts ?? []).join('\n'));

  useEffect(() => {
    setExcludedText((current) =>
      JSON.stringify(parseExcludedHosts(current)) === JSON.stringify(settings.scan.excludedHosts ?? [])
        ? current
        : (settings.scan.excludedHosts ?? []).join('\n'),
    );
  }, [settings.scan.excludedHosts]);

  const resetAll = () => {
    void (async () => {
      await useScanStore.getState().cancel();
      await clearAllStored();
      useAppStore.setState({
        settings: mergeSettings(undefined),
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

  const engineLabel = (id: SearchEngine): string =>
    id === 'baidu'
      ? t('百度')
      : id === 'duckduckgo'
        ? 'DuckDuckGo'
        : id === 'google'
          ? 'Google'
          : id === 'custom'
            ? t('自定义')
            : 'Bing';

  const patch = (next: Partial<typeof settings>) => {
    void useAppStore
      .getState()
      .updateSettings((current) => ({
        ai: { ...current.ai, ...(next.ai ?? {}) },
        scan: { ...current.scan, ...(next.scan ?? {}) },
        ui: { ...current.ui, ...(next.ui ?? {}) },
        sync: next.sync ?? current.sync,
        customTags: next.customTags ?? current.customTags,
      }))
      .then((ok) => {
        if (ok) setSavedAt(Date.now());
        else pushToast(t('保存设置失败：本地存储不可用'));
      });
  };

  return (
    <div className="page">
      <PageHeader title={t('设置')} subtitle={t('显示、扫描与帮助')}>
        {savedAt && <span className="text-xs text-[var(--text-3)]">{t('已自动保存')}</span>}
      </PageHeader>

      <Section title={t('外观与显示')}>
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          <div>
            <div className="mb-3 text-xs text-[var(--text-3)]">{t('主题')}</div>
            <TabStrip label={t('主题')}>
              {THEMES.map((th) => {
                const Icon = th.icon;
                return (
                  <button
                    key={th.id}
                    type="button"
                    role="tab"
                    aria-selected={settings.ui.theme === th.id}
                    onClick={() => patch({ ui: { ...settings.ui, theme: th.id } })}
                    className="inline-flex items-center gap-1.5"
                  >
                    <Icon size={14} strokeWidth={1.75} aria-hidden />
                    {t(th.label)}
                  </button>
                );
              })}
            </TabStrip>
          </div>
          <div>
            <div className="mb-3 text-xs text-[var(--text-3)]">{t('界面语言')}</div>
            <TabStrip label={t('界面语言')}>
              {(
                [
                  { id: 'auto' as const, label: t('跟随浏览器') },
                  { id: 'zh' as const, label: '中文' },
                  { id: 'en' as const, label: 'English' },
                  { id: 'es' as const, label: 'Español' },
                  { id: 'ja' as const, label: '日本語' },
                ] satisfies { id: LangPref; label: string }[]
              ).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="tab"
                  aria-selected={(settings.ui.lang ?? 'auto') === l.id}
                  onClick={() => patch({ ui: { ...settings.ui, lang: l.id } })}
                >
                  {l.label}
                </button>
              ))}
            </TabStrip>
          </div>
          <div>
            <div className="mb-3 text-xs text-[var(--text-3)]">{t('书签显示方式')}</div>
            <TabStrip label={t('书签显示方式')}>
              {(
                [
                  { id: 'title' as const, label: t('仅标题') },
                  { id: 'title_domain' as const, label: t('标题 + 域名') },
                  { id: 'title_url' as const, label: t('标题 + 网址') },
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
            </TabStrip>
          </div>
          <div>
            <div className="mb-3 text-xs text-[var(--text-3)]">{t('搜索引擎')}</div>
            <TabStrip label={t('搜索引擎')}>
              {SEARCH_ENGINES.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={(settings.ui.searchEngine ?? 'bing') === id}
                  onClick={() => patch({ ui: { ...settings.ui, searchEngine: id } })}
                >
                  {engineLabel(id)}
                </button>
              ))}
            </TabStrip>
            {settings.ui.searchEngine === 'custom' && (
              <div className="mt-3 max-w-80">
                <input
                  className="input w-full text-sm"
                  value={settings.ui.customSearchUrl ?? ''}
                  onChange={(e) => patch({ ui: { ...settings.ui, customSearchUrl: e.target.value } })}
                  placeholder="https://example.com/search?q={query}"
                  aria-label={t('自定义搜索地址')}
                  aria-invalid={validateCustomSearchUrl(settings.ui.customSearchUrl ?? '') === 'invalid'}
                />
                {validateCustomSearchUrl(settings.ui.customSearchUrl ?? '') === 'invalid' && (
                  <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>
                    {t('自定义搜索地址需以 http:// 或 https:// 开头，否则将使用 Bing')}
                  </p>
                )}
                {validateCustomSearchUrl(settings.ui.customSearchUrl ?? '') === 'empty' && (
                  <p className="mt-1.5 text-xs text-[var(--text-3)]">{t('留空时使用 Bing 搜索')}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </Section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Section title={t('扫描方式')}>
          <details>
            <summary className="cursor-pointer py-1 text-sm text-[var(--text-2)]">{t('高级设置')}</summary>
            <div className="mt-5 grid grid-cols-1 gap-5">
              <label className="block">
                <span className="mb-2 block text-xs text-[var(--text-3)]">{t('同时检查几个网站（1–16）')}</span>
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
                <span className="mb-2 block text-xs text-[var(--text-3)]">{t('每个网站最多等多久（毫秒）')}</span>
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
                {t('检查内网与本地地址（默认跳过）')}</label>
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  className="accent-[var(--accent)]"
                  checked={settings.scan.followRedirects}
                  onChange={(e) => patch({ scan: { ...settings.scan, followRedirects: e.target.checked } })}
                />
                {t('跟随重定向（关闭则把跳转标记为已搬家）')}</label>
              <label className="block">
                <span className="mb-2 block text-xs text-[var(--text-3)]">{t('排除不扫描的域名（一行一个）')}</span>
                <textarea
                  className="input min-h-24 text-sm"
                  value={excludedText}
                  placeholder={t('例如：example.com')}
                  onChange={(e) => {
                    const value = e.target.value;
                    setExcludedText(value);
                    const hosts = parseExcludedHosts(value);
                    if (JSON.stringify(hosts) !== JSON.stringify(settings.scan.excludedHosts ?? [])) {
                      patch({ scan: { ...settings.scan, excludedHosts: hosts } });
                    }
                  }}
                  onBlur={() => setExcludedText(parseExcludedHosts(excludedText).join('\n'))}
                />
                <span className="mt-1 block text-xs text-[var(--text-3)]">{t('匹配该域名及其子域名；全量扫描与抽查都会跳过')}</span>
              </label>
              <p className="text-xs leading-5 text-[var(--text-3)]">
                {t('扫描时可申请 webRequest 可选权限以记录真实跳转链；不授权也能扫描，只是不显示跳转链。')}
              </p>
            </div>
          </details>
        </Section>

        <Section title={t('多设备同步')}>
          <div className="space-y-3">
            <label className="flex items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 accent-[var(--accent)]"
                checked={settings.sync}
                onChange={(e) => patch({ sync: e.target.checked })}
              />
              <span>{t('通过浏览器账号同步标签、规则与智能文件夹')}</span>
            </label>
            {settings.sync && syncFailed && (
              <p className="text-xs leading-5" style={{ color: 'var(--danger)' }} role="alert">
                {t('同步写入失败：数据可能超过浏览器同步存储配额，本地已保存。')}
              </p>
            )}
          </div>
        </Section>

        <Section title={t('已忽略的链接')}>
          {(() => {
            const ignored = Object.entries(meta).filter(([, e]) => e.ignored);
            if (ignored.length === 0) return <p className="text-sm text-[var(--text-3)]">{t('没有忽略的链接')}</p>;
            return (
              <div className="panel">
                {ignored.map(([key]) => (
                  <div key={key} className="row">
                    <span className="truncate text-sm">{key}</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        const prev = meta[key] ?? {};
                        if (!prev.ignored) return;
                        const rec = {
                          id: newOpId(),
                          at: Date.now(),
                          action: 'meta' as const,
                          summary: t('取消忽略'),
                          affected: [{ before: { urlKey: key, ignored: true }, after: { urlKey: key, ignored: false } }],
                        };
                        void (async () => {
                          await updateMetaEntry(key, { ignored: false });
                          await pushOp(rec);
                          await pushAudit({ at: Date.now(), action: 'ignore', count: 1, summary: rec.summary });
                          pushToast(t('取消忽略'), { label: t('撤销'), run: () => void undo(rec.id) });
                        })();
                      }}
                    >
                      {t('取消忽略')}</button>
                  </div>
                ))}
              </div>
            );
          })()}
        </Section>

        <Section title={t('帮助与数据')}>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={() => patch({ ui: { ...settings.ui, onboarded: false } })}>
              {t('重新看一遍新手引导')}</button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() =>
                askConfirm(
                  t('恢复出厂设置？会清空 AI 配置（密钥/模型）、标签与备注、规则、智能文件夹、恢复点、操作记录和同步设置；书签本身不受影响，且无法撤销。'),
                  resetAll,
                  true,
                )
              }
            >
              {t('恢复出厂设置')}</button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() =>
                askConfirm(t('清除所有操作记录？清除后之前的操作不能再撤销。'), () => {
                  void Promise.all([setStored(STORAGE_KEYS.ops, []), setStored(STORAGE_KEYS.audit, [])]).then(() => {
                    useAppStore.setState({ ops: [], audit: [] });
                    pushToast(t('已清除操作记录'));
                  });
                }, true)
              }
            >
              {t('清除操作记录')}</button>
          </div>
        </Section>
      </div>
    </div>
  );
}
