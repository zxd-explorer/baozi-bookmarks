import { describe, expect, it } from 'vitest';
// @ts-ignore vitest runs in Node; app tsconfig has no Node types
import fs from 'node:fs';
import manifest from '../public/manifest.json';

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
});

describe('build output', () => {
  it('contains required extension entries and popup chunk when dist exists', () => {
    if (!fs.existsSync('dist')) return;
    for (const f of ['manifest.json', 'background.js', 'dashboard.html', 'popup.html', 'assets']) {
      expect(fs.existsSync(`dist/${f}`), `dist/${f}`).toBe(true);
    }
    const files = fs.readdirSync('dist') as string[];
    expect(files.some((f) => /^popup-.*\.js$/.test(f))).toBe(true);
    const distManifest = JSON.parse(fs.readFileSync('dist/manifest.json', 'utf8')) as { permissions?: string[] };
    expect(distManifest.permissions).toContain('contextMenus');
  });
});
