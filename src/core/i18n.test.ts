import { afterEach, describe, expect, it } from 'vitest';
import { getLang, localeTag, resolveLang, setLang, t, tn } from './i18n';
import { EN } from './i18n.en';
import { ES } from './i18n.es';
import { JA } from './i18n.ja';
import { AI_PRESETS } from './ai/providers';

afterEach(() => setLang('zh'));

describe('resolveLang', () => {
  it('follows browser language when auto: zh / es / ja, others fall back to en', () => {
    expect(resolveLang('auto', 'zh-CN')).toBe('zh');
    expect(resolveLang('auto', 'zh-TW')).toBe('zh');
    expect(resolveLang('auto', 'es-ES')).toBe('es');
    expect(resolveLang('auto', 'es-MX')).toBe('es');
    expect(resolveLang('auto', 'ja-JP')).toBe('ja');
    expect(resolveLang('auto', 'ko-KR')).toBe('en');
  });

  it('defaults to zh when browser language is unavailable', () => {
    expect(resolveLang(undefined, '')).toBe('zh');
    expect(resolveLang('auto', undefined)).toBe('zh');
  });

  it('honors explicit preference over browser language', () => {
    expect(resolveLang('zh', 'en-US')).toBe('zh');
    expect(resolveLang('en', 'zh-CN')).toBe('en');
    expect(resolveLang('es', 'zh-CN')).toBe('es');
    expect(resolveLang('ja', 'en-US')).toBe('ja');
  });
});

describe('t / tn', () => {
  it('returns chinese by default and the selected language after switching', () => {
    expect(getLang()).toBe('zh');
    expect(t('总览')).toBe('总览');
    setLang('en');
    expect(t('总览')).toBe('Overview');
    expect(localeTag()).toBe('en-US');
    setLang('es');
    expect(t('总览')).toBe(ES['总览']);
    expect(localeTag()).toBe('es-ES');
    setLang('ja');
    expect(t('总览')).toBe(JA['总览']);
    expect(localeTag()).toBe('ja-JP');
  });

  it('falls back to chinese for missing translations', () => {
    setLang('en');
    expect(t('未收录的文案')).toBe('未收录的文案');
    expect(t('总览', 'Custom')).toBe('Custom');
  });

  it('interpolates named vars in every language', () => {
    expect(t('还有 {v0} 项待处理', { v0: 3 })).toBe('还有 3 项待处理');
    for (const lang of ['en', 'es', 'ja'] as const) {
      setLang(lang);
      expect(t('还有 {v0} 项待处理', { v0: 3 })).not.toContain('{v0}');
    }
  });

  it('supports singular/plural dictionary entries in tn', () => {
    setLang('en');
    expect(tn(1, '还有 {v0} 项待处理')).toContain('1');
    expect(tn(1, '{v0} 条')).toBe('1 item');
    expect(tn(2, '{v0} 条')).toBe('2 items');
    expect(tn(1, '已跳过 {v0} 个域名')).toBe('Skipped 1 host');
    expect(tn(3, '已跳过 {v0} 个域名')).toBe('Skipped 3 hosts');
    setLang('es');
    expect(tn(1, '{v0} 条')).toBe('1 elemento');
    expect(tn(4, '{v0} 条')).toBe('4 elementos');
    expect(tn(1, '删除 {v0} 条书签？删除前会自动创建恢复点。')).toContain('1 marcador');
    setLang('ja');
    expect(tn(1, '{v0} 条')).not.toContain('|');
    setLang('zh');
    expect(tn(2, '还有 {v0} 项待处理')).toBe('还有 2 项待处理');
  });
});

describe('dictionaries', () => {
  const zhKeys = Object.keys(EN).sort();
  const dicts = { en: EN, es: ES, ja: JA } as const;

  it('all dictionaries cover the same keys', () => {
    expect(Object.keys(ES).sort()).toEqual(zhKeys);
    expect(Object.keys(JA).sort()).toEqual(zhKeys);
  });

  it('placeholders in every value match the source key', () => {
    const bad: string[] = [];
    for (const [lang, dict] of Object.entries(dicts)) {
      for (const [key, value] of Object.entries(dict)) {
        const keyVars = [...new Set(key.match(/\{v\d+\}/g) ?? [])].sort().join(',');
        const forms = value.split('|');
        for (const form of forms) {
          const formVars = [...new Set(form.match(/\{v\d+\}/g) ?? [])].sort().join(',');
          if (keyVars !== formVars || !form.trim()) bad.push(`${lang}: ${key} => ${value}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('count templates provide singular and plural forms in en/es', () => {
    const pluralKeys = [
      '{v0} 条',
      '{v0} 条失效链接',
      '{v0} 条重复书签',
      '{v0} 条未归类书签',
      '{v0} 条可优化网址',
      '{v0} 个待整理文件夹',
      '共 {v0} 条书签',
      '扫描完成，共检查 {v0} 个链接',
      '已删除 {v0} 条',
      '已清理 {v0} 条重复书签',
      '已收起 {v0} 条书签',
      '已移动 {v0} 条',
      '删除 {v0} 条书签？删除前会自动创建恢复点。',
      '本地整理，还有 {v0} 项待处理。',
      '已跳过 {v0} 个域名',
      '空文件夹 {v0} 个',
    ];
    for (const [lang, dict] of Object.entries({ en: EN, es: ES })) {
      for (const key of pluralKeys) {
        const forms = (dict[key] ?? '').split('|');
        expect(forms, `${lang}: ${key}`).toHaveLength(2);
        expect(forms.every((form) => form.trim().length > 0), `${lang}: ${key}`).toBe(true);
      }
    }
  });

  it('covers every ai preset display name', () => {
    for (const p of AI_PRESETS) {
      if (!/[\u4e00-\u9fff]/.test(p.name)) continue;
      expect(EN[p.name], `en ${p.name}`).toBeTruthy();
      expect(ES[p.name], `es ${p.name}`).toBeTruthy();
      expect(JA[p.name], `ja ${p.name}`).toBeTruthy();
    }
  });

  it('no untranslated chinese is left in english or spanish values', () => {
    const bad = [...Object.entries(EN), ...Object.entries(ES)]
      .filter(([, v]) => /[\u4e00-\u9fff]/.test(v.replace(/\{[^}]+\}/g, '')))
      .map(([k]) => k);
    expect(bad).toEqual([]);
  });
});
