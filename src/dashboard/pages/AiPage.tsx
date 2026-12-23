import { t } from '../../core/i18n';
import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';
import { AI_PRESETS, REASONING_EFFORTS, callChat, isAiConfigured, type ReasoningEffort } from '../../core/ai/providers';
import { requestHostPermission } from '../lib/permissions';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { TabStrip } from '../components/TabStrip';

export function AiPage() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [testing, setTesting] = useState(false);
  useNavProgress('ai', testing ? 'busy' : null);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const patchAi = (ai: Partial<typeof settings.ai>) => {
    void updateSettings((cur) => ({ ...cur, ai: { ...cur.ai, ...ai } })).then((ok) => {
      if (ok) setSavedAt(Date.now());
    });
  };

  const testAi = async () => {
    setTesting(true);
    setTestResult(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (!isAiConfigured(settings.ai)) {
        setTestResult({ ok: false, text: t('先填好接口地址、模型名和密钥再测试') });
        return;
      }
      const ok = await requestHostPermission();
      if (!mountedRef.current || controller.signal.aborted) return;
      if (!ok) {
        setTestResult({ ok: false, text: t('需要访问网站的权限才能连 AI 接口') });
        return;
      }
      const started = Date.now();
      const reply = await callChat(settings.ai, t('只回复两个字：正常'), controller.signal);
      if (!mountedRef.current || controller.signal.aborted) return;
      setTestResult({ ok: true, text: t('连接正常（{v0}ms）：{v1}', { v0: Date.now() - started, v1: reply.slice(0, 20) }) });
    } catch (err) {
      if (!mountedRef.current || controller.signal.aborted) return;
      setTestResult({ ok: false, text: t('连接失败：{v0}', { v0: err instanceof Error ? err.message : String(err) }) });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) setTesting(false);
    }
  };

  const preset = AI_PRESETS.find((p) => p.baseUrl === settings.ai.baseUrl.trim());

  return (
    <div className="page">
      <PageHeader title={t('AI 助手')} subtitle={t('帮你自动打标签、改标题、智能整理书签')}>
        {savedAt && <span className="text-xs text-[var(--text-3)]">{t('已自动保存')}</span>}
      </PageHeader>

      <Section title={t('接口配置')}>
        <p className="mb-4 text-xs leading-6 text-[var(--text-3)]">
          {t('AI 功能需要你自己准备服务商的接口地址和密钥，不配置也不影响其他功能。密钥在服务商官网注册后申请。')}</p>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('服务商')}</span>
              <select
                className="input"
                value={preset?.id ?? 'custom'}
                onChange={(e) => {
                  const p = AI_PRESETS.find((x) => x.id === e.target.value);
                  if (!p) return;
                  setTestResult(null);
                  const switched = p.baseUrl !== settings.ai.baseUrl.trim();
                  patchAi({
                    baseUrl: p.baseUrl,
                    model: p.model || settings.ai.model,
                    ...(switched ? { apiKey: '' } : {}),
                  });
                }}
              >
                {AI_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {t(p.name)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('模型')}</span>
              <input
                className="input"
                value={settings.ai.model}
                placeholder={t('例如 deepseek-flash')}
                onChange={(e) => patchAi({ model: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('接口地址')}</span>
              <input
                className="input"
                value={settings.ai.baseUrl}
                placeholder="https://api.deepseek.com/v1"
                onChange={(e) => patchAi({ baseUrl: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('密钥')}</span>
              <div className="relative">
                <input
                  className="input pr-11"
                  type={showKey ? 'text' : 'password'}
                  value={settings.ai.apiKey}
                  placeholder={t('在服务商官网申请')}
                  onChange={(e) => patchAi({ apiKey: e.target.value })}
                />
                <button
                  type="button"
                  className="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
                  aria-label={showKey ? t('隐藏密钥') : t('显示密钥')}
                  onClick={() => setShowKey(!showKey)}
                >
                  {showKey ? <EyeOff size={15} strokeWidth={1.75} aria-hidden /> : <Eye size={15} strokeWidth={1.75} aria-hidden />}
                </button>
              </div>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
            <span className="text-xs text-[var(--text-3)]">{t('思考强度')}</span>
            <TabStrip label={t('思考强度')}>
              {REASONING_EFFORTS.map((e) => (
                <button
                  key={e}
                  type="button"
                  role="tab"
                  aria-selected={(settings.ai.reasoningEffort ?? 'low') === e}
                  onClick={() => patchAi({ reasoningEffort: e as ReasoningEffort })}
                >
                  {e === 'low' ? t('低') : e === 'medium' ? t('中') : t('高')}
                </button>
              ))}
            </TabStrip>
            <span className="text-xs text-[var(--text-3)]">{t('默认低；不支持该参数的服务商会自动忽略')}</span>
          </div>
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
            style={{ borderColor: 'var(--border)' }}
          >
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-[var(--accent)]"
                checked={settings.ai.privacy}
                onChange={(e) => patchAi({ privacy: e.target.checked })}
              />
              {t('发送前去掉网址里的查询参数和登录信息，只保留页面地址')}</label>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn-primary" disabled={testing} onClick={() => void testAi()}>
                {testing ? t('测试中…') : t('测试连接')}
              </button>
              {testResult && (
                <span className="text-xs" style={{ color: testResult.ok ? 'var(--ok)' : 'var(--danger)' }} role="status">
                  {testResult.text}
                </span>
              )}
            </div>
          </div>
        </div>
      </Section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Section title={t('发给 AI 的内容示例')}>
          <div className="panel p-4 text-xs leading-6 text-[var(--text-2)]">
            <div className="text-[var(--text-3)]">{t('原始网址')}</div>
            <div className="truncate">https://example.com/article?id=42&amp;utm_source=weixin#comments</div>
            <div className="mt-3 text-[var(--text-3)]">{t('发给 AI 的网址')}</div>
            <div className="truncate">{settings.ai.privacy ? 'https://example.com/article' : 'https://example.com/article?id=42&utm_source=weixin#comments'}</div>
            <div className="mt-3 text-[var(--text-3)]">{t('不会发给 AI：内网地址、带账号密码的链接')}</div>
          </div>
        </Section>
        <Section title={t('隐私与数据')}>
          <ul className="space-y-2 text-sm leading-6 text-[var(--text-2)]">
            <li>{t('不用 AI 也能用：失效检查、重复清理、文件夹整理、标签、规则、智能文件夹、导入导出、时间线。')}</li>
            <li>{t('只有扫描链接或使用 AI 功能时才会联网，其他操作都在本机完成。')}</li>
            <li>{t('密钥只保存在本机浏览器里，不会导出，也不会写进日志。')}</li>
          </ul>
          <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() =>
                askConfirm(t('清除 AI 配置（接口地址、密钥、模型）？'), () => {
                  patchAi({ apiKey: '', model: '', baseUrl: 'https://api.deepseek.com/v1' });
                }, true)
              }
            >
              {t('清除 AI 配置')}</button>
          </div>
        </Section>
      </div>
    </div>
  );
}
