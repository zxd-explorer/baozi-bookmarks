import { EN } from './i18n.en';
import { ES } from './i18n.es';
import { JA } from './i18n.ja';
/**
 * 轻量界面多语言核心：中文为源文案，英文查 i18n.en.ts 词典（缺失时回退中文）。
 * 默认中文（单测/无浏览器环境）；应用启动时按设置与浏览器语言调用 setLang。
 */
export type Lang = 'zh' | 'en' | 'es' | 'ja';
export type LangPref = 'auto' | Lang;

type Vars = Record<string, string | number>;

let current: Lang = 'zh';

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  current = lang;
}

const LOCALES: Record<Lang, string> = { zh: 'zh-CN', en: 'en-US', es: 'es-ES', ja: 'ja-JP' };

/** 当前语言的 BCP 47 标记，用于 toLocale* 日期/数字格式化。 */
export function localeTag(): string {
  return LOCALES[current];
}

/** 'auto' 跟随浏览器语言：zh→中, es→西, ja→日，其余回退英文；拿不到语言时回退中文。 */
export function resolveLang(pref: LangPref | undefined, browserLang?: string): Lang {
  if (pref === 'zh' || pref === 'en' || pref === 'es' || pref === 'ja') return pref;
  const raw = (browserLang ?? '').trim().toLowerCase();
  if (!raw) return 'zh';
  if (raw.startsWith('zh')) return 'zh';
  if (raw.startsWith('es')) return 'es';
  if (raw.startsWith('ja')) return 'ja';
  return 'en';
}

const DICTS: Record<Lang, Record<string, string>> = { zh: {}, en: EN, es: ES, ja: JA };

function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => (key in vars ? String(vars[key]) : `{${key}}`));
}

/** 中英对照：中文源文案 + 可选变量表；英文取自词典（或第二参数显式覆盖）。 */
export function t(zh: string, enOrVars?: string | Vars, vars?: Vars): string {
  const override = typeof enOrVars === 'string' ? enOrVars : undefined;
  const values = typeof enOrVars === 'string' ? vars : (enOrVars ?? vars);
  const template = current === 'zh' ? zh : (override ?? DICTS[current][zh] ?? zh);
  return interpolate(template, values);
}

/**
 * 带数量的中英对照：英文词典用 `单数|复数` 两条，自动填 {n} 与 {v0}。
 */
export function tn(n: number, zh: string, vars?: Vars): string {
  const raw = current === 'zh' ? zh : (DICTS[current][zh] ?? zh);
  const template = raw.includes('|') ? (n === 1 ? raw.split('|')[0] : raw.split('|')[1]) : raw;
  return interpolate(template, { v0: n, n, ...vars });
}
