import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { AI_PRESETS, callChat } from '../../core/ai/providers';
import { requestHostPermission } from '../lib/permissions';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';

export function AiPage() {
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const patchAi = (ai: Partial<typeof settings.ai>) => {
    void setSettings({ ...settings, ai: { ...settings.ai, ...ai } }).then(() => setSavedAt(Date.now()));
  };

  const testAi = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const ok = await requestHostPermission();
      if (!ok) {
        setTestResult({ ok: false, text: '需要访问网站的权限才能连 AI 接口' });
        return;
      }
      const started = Date.now();
      const reply = await callChat(settings.ai, '只回复两个字：正常');
      setTestResult({ ok: true, text: `连接正常（${Date.now() - started}ms）：${reply.slice(0, 20)}` });
    } catch (err) {
      setTestResult({ ok: false, text: `连接失败：${err instanceof Error ? err.message : String(err)}` });
    } finally {
      setTesting(false);
    }
  };

  const preset = AI_PRESETS.find((p) => p.baseUrl === settings.ai.baseUrl);

  return (
    <div className="page">
      <PageHeader title="AI 助手" subtitle="用于自动打标签、改标题、智能整理与一句话指令">
        {savedAt && <span className="text-xs text-[var(--text-3)]">已自动保存</span>}
      </PageHeader>

      <Section title="接口配置">
        <p className="mb-4 text-xs leading-5 text-[var(--text-3)]">
          这个功能要另外购买或申请 AI 服务；不配置也能用其他所有功能。密钥在服务商官网注册后申请。
        </p>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">服务商</span>
              <select
                className="input"
                value={preset?.id ?? 'custom'}
                onChange={(e) => {
                  const p = AI_PRESETS.find((x) => x.id === e.target.value);
                  if (p) patchAi({ baseUrl: p.baseUrl, model: p.model || settings.ai.model });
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
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">模型</span>
              <input
                className="input"
                value={settings.ai.model}
                placeholder="例如 deepseek-chat"
                onChange={(e) => patchAi({ model: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">接口地址</span>
              <input
                className="input"
                value={settings.ai.baseUrl}
                placeholder="https://api.deepseek.com/v1"
                onChange={(e) => patchAi({ baseUrl: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">密钥</span>
              <div className="relative">
                <input
                  className="input pr-11"
                  type={showKey ? 'text' : 'password'}
                  value={settings.ai.apiKey}
                  placeholder="在服务商官网申请"
                  onChange={(e) => patchAi({ apiKey: e.target.value })}
                />
                <button
                  type="button"
                  className="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
                  aria-label={showKey ? '隐藏密钥' : '显示密钥'}
                  onClick={() => setShowKey(!showKey)}
                >
                  {showKey ? <EyeOff size={15} strokeWidth={1.75} aria-hidden /> : <Eye size={15} strokeWidth={1.75} aria-hidden />}
                </button>
              </div>
            </label>
            <label className="block md:col-span-2">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">预设分类（逗号分隔，AI 优先使用）</span>
              <input
                className="input"
                value={settings.ai.categories.join('，')}
                placeholder="开发，设计，阅读，工具"
                onChange={(e) =>
                  patchAi({
                    categories: e.target.value
                      .split(/[，,]/)
                      .map((x) => x.trim())
                      .filter(Boolean),
                  })
                }
              />
            </label>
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
              发送前去掉网址里的查询参数和登录信息
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn-primary" disabled={testing} onClick={() => void testAi()}>
                {testing ? '测试中…' : '测试连接'}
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
        <Section title="发送内容样例">
          <div className="panel p-4 text-xs text-[var(--text-2)]">
            <div className="text-[var(--text-3)]">原始网址</div>
            <div className="truncate">https://example.com/article?id=42&amp;utm_source=weixin#comments</div>
            <div className="mt-2 text-[var(--text-3)]">发送给 AI</div>
            <div className="truncate">{settings.ai.privacy ? 'https://example.com/article?id=42' : 'https://example.com/article?id=42&utm_source=weixin#comments'}</div>
            <div className="mt-3 text-[var(--text-3)]">不上送：内网地址、登录凭据（用户名密码）</div>
          </div>
        </Section>
        <Section title="隐私与数据">
          <ul className="space-y-1.5 text-sm text-[var(--text-2)]">
            <li>完全离线：失效扫描、重复检测、文件夹清理、规则、智能文件夹、导入导出、时间线。</li>
            <li>密钥只存在本机浏览器存储，不导出、不写日志。</li>
            <li>只有主动使用 AI 功能时才会联网。</li>
          </ul>
          <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() =>
                askConfirm('清除 AI 配置（接口地址、密钥、模型）？', () => {
                  patchAi({ apiKey: '', model: '', baseUrl: 'https://api.deepseek.com/v1' });
                }, true)
              }
            >
              清除 AI 配置
            </button>
          </div>
        </Section>
      </div>
    </div>
  );
}
