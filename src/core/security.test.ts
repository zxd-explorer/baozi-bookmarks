import { describe, expect, it } from 'vitest';
import { aiEligible, aiSafeUrl, buildTagPrompt, isAllowedAiBaseUrl, parseNlCommand } from './ai/providers';
import { t, setLang } from './i18n';

describe('AI privacy boundaries', () => {
  it('drops intranet, link-local and credential URLs regardless of privacy flag', () => {
    expect(aiSafeUrl('http://169.254.169.254/latest', false)).toBeNull();
    expect(aiSafeUrl('https://user:pass@example.com/a', false)).toBeNull();
    expect(aiSafeUrl('https://example.com/a?x=1', false)).toBe('https://example.com/a?x=1');
    expect(aiSafeUrl('https://example.com/a?x=1', true)).toBe('https://example.com/a');
    const items = aiEligible([
      { url: 'https://ok.example/' },
      { url: 'https://u:p@bad.example/' },
      { url: 'http://127.0.0.1/' },
    ]);
    expect(items.map((x) => x.url)).toEqual(['https://ok.example/']);
    expect(buildTagPrompt([{ url: 'https://u:p@bad.example/', title: 'Bad' }], false)).not.toContain('u:p@');
  });

  it('allows HTTPS or localhost HTTP only for AI endpoints', () => {
    expect(isAllowedAiBaseUrl('https://api.example.com/v1')).toBe(true);
    expect(isAllowedAiBaseUrl('http://api.example.com/v1')).toBe(false);
    expect(isAllowedAiBaseUrl('http://localhost:11434/v1')).toBe(true);
    expect(isAllowedAiBaseUrl('http://127.0.0.1:1234/v1')).toBe(true);
    expect(isAllowedAiBaseUrl('http://[::1]:8080/v1')).toBe(true);
  });

  it('sanitizes malformed natural-language filter values', () => {
    const cmd = parseNlCommand('{"action":"move","filter":{"site":123,"text":"docs","is":"bad"},"to":"开发"}');
    expect(cmd).toEqual({ action: 'move', filter: { text: 'docs' }, to: '开发' });
    expect(parseNlCommand('{"action":"move","filter":null,"to":"x"}')).toBeNull();
  });
});

describe('dynamic snapshot summary translations', () => {
  it('covers every snapshot summary key in four languages', () => {
    const keys = [
      '操作前自动备份',
      '手动创建',
      '删除书签前',
      '批量删除书签前',
      '批量移动书签前',
      '批量打标签前',
      '批量收起前',
      '清理文件夹前',
      '清理空目录前',
      '更新网址前',
      '优化网址前',
      '导入 JSON 前',
      '导入书签前',
      '安全清理前',
      '应用规则前',
      '智能文件夹批量删除前',
      '合并同义文件夹前',
      '自然语言指令前',
      '替换网址前',
    ];
    for (const lang of ['en', 'es', 'ja'] as const) {
      setLang(lang);
      for (const key of keys) {
        expect(t(key), `${lang}:${key}`).not.toBe(key);
      }
    }
    setLang('zh');
  });
});
