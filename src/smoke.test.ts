import { describe, expect, it } from 'vitest';
import manifest from '../public/manifest.json';

describe('manifest', () => {
  it('has core permissions and no store key', () => {
    expect(manifest.permissions).toContain('bookmarks');
    expect((manifest as Record<string, unknown>).key).toBeUndefined();
    expect((manifest as Record<string, unknown>).update_url).toBeUndefined();
    expect(manifest.manifest_version).toBe(3);
  });

  it('keeps history and webRequest optional with all_urls host optional', () => {
    expect(manifest.permissions).not.toContain('history');
    expect(manifest.permissions).not.toContain('webRequest');
    expect(manifest.optional_permissions).toEqual(expect.arrayContaining(['history', 'webRequest']));
    expect(manifest.optional_host_permissions).toEqual(['<all_urls>']);
  });
});
