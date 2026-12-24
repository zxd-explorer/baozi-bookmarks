import { beforeAll, describe, expect, it } from 'vitest';
// @ts-ignore vitest runs in Node; app tsconfig has no Node types
import fs from 'node:fs';
// @ts-ignore Node typings are not part of app tsconfig
import { execSync } from 'node:child_process';
import manifest from '../public/manifest.json';

const MESSAGE_RE = /__MSG_(\w+)__/g;

function messageKeys(value: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(...Array.from(v.matchAll(MESSAGE_RE), (m) => m[1]));
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(value);
  return out;
}

function readLocales(dir: string): Record<string, Record<string, { message: string }>> {
  const out: Record<string, Record<string, { message: string }>> = {};
  for (const locale of ['zh_CN', 'en', 'es', 'ja']) {
    out[locale] = JSON.parse(fs.readFileSync(`${dir}/${locale}/messages.json`, 'utf8'));
  }
  return out;
}

describe('firefox build output', () => {
  beforeAll(() => {
    // vitest 会把 NODE_ENV 设为 test，导致 Vite 产出 jsx-dev-runtime；强制 production 与真实构建一致
    execSync('npm run build:firefox', { stdio: 'ignore', timeout: 120_000, env: { ...process.env, NODE_ENV: 'production' } });
  }, 120_000);

  it('uses Firefox MV3 background scripts and AMO manifest fields', () => {
    const m = JSON.parse(fs.readFileSync('dist-firefox/manifest.json', 'utf8')) as {
      background?: { scripts?: string[]; service_worker?: string; type?: string };
      permissions?: string[];
      browser_specific_settings?: {
        gecko?: {
          id?: string;
          strict_min_version?: string;
          data_collection_permissions?: { required?: string[]; optional?: string[] };
        };
      };
    };
    expect(m.background).toEqual({ scripts: ['background.js'], type: 'module' });
    expect(m.background?.service_worker).toBeUndefined();
    expect(m.permissions).not.toContain('favicon');
    expect(m.permissions).not.toContain('search');
    expect(m.permissions).toContain('bookmarks');
    expect(m.browser_specific_settings?.gecko?.id).toBe('baozi-bookmarks@zxd-explorer.github.io');
    expect(m.browser_specific_settings?.gecko?.strict_min_version).toBe('142.0');
    expect(m.browser_specific_settings?.gecko?.data_collection_permissions).toEqual({
      required: ['none'],
      optional: ['bookmarksInfo'],
    });
    for (const f of ['background.js', 'dashboard.html', 'popup.html', 'assets', '_locales']) {
      expect(fs.existsSync(`dist-firefox/${f}`), `dist-firefox/${f}`).toBe(true);
    }
    const fxAssets = fs.readdirSync('dist-firefox/assets') as string[];
    expect(fxAssets.some((f) => f.includes('jsx-dev-runtime'))).toBe(false);
  });
});

describe('manifest', () => {
  it('has core permissions and no store key', () => {
    expect(manifest.permissions).toContain('bookmarks');
    expect((manifest as Record<string, unknown>).key).toBeUndefined();
    expect((manifest as Record<string, unknown>).update_url).toBeUndefined();
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toContain('contextMenus');
    expect((manifest.action as { default_popup?: string }).default_popup).toBe('popup.html');
  });

  it('keeps history and webRequest optional with all_urls host optional', () => {
    expect(manifest.permissions).not.toContain('history');
    expect(manifest.permissions).not.toContain('webRequest');
    expect(manifest.optional_permissions).toEqual(expect.arrayContaining(['history', 'webRequest']));
    expect(manifest.optional_host_permissions).toEqual(['<all_urls>']);
  });

  it('localizes manifest strings with _locales covering every locale', () => {
    expect(manifest.default_locale).toBe('zh_CN');
    const locales = readLocales('public/_locales');
    const used = new Set(messageKeys(manifest));
    expect(used.size).toBeGreaterThan(0);
    for (const loc of ['zh_CN', 'en', 'es', 'ja']) {
      const messages = locales[loc];
      for (const key of used) expect(messages[key]?.message, `${loc}.${key}`).toBeTruthy();
      expect(Object.keys(messages).sort()).toEqual([...used].sort());
    }
  });
});

describe('build output', () => {
  beforeAll(() => {
    // 总是重建产物，保证断言针对当前源码而不是陈旧/缺失的 dist
    execSync('npm run build', { stdio: 'ignore', timeout: 120_000, env: { ...process.env, NODE_ENV: 'production' } });
  }, 120_000);

  it('contains required extension entries and popup chunk', () => {
    for (const f of ['manifest.json', 'background.js', 'dashboard.html', 'popup.html', 'assets', '_locales']) {
      expect(fs.existsSync(`dist/${f}`), `dist/${f}`).toBe(true);
    }
    const files = fs.readdirSync('dist') as string[];
    expect(files.some((f) => /^popup-.*\.js$/.test(f))).toBe(true);
    expect((fs.readdirSync('dist/assets') as string[]).some((f) => f.includes('jsx-dev-runtime'))).toBe(false);
    const distManifest = JSON.parse(fs.readFileSync('dist/manifest.json', 'utf8')) as {
      permissions?: string[];
      default_locale?: string;
    };
    expect(distManifest.permissions).toContain('contextMenus');
    expect(distManifest.default_locale).toBe('zh_CN');
    const distLocales = readLocales('dist/_locales');
    expect(Object.keys(distLocales)).toEqual(['zh_CN', 'en', 'es', 'ja']);
  });
});
