import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from './app';
import { DEFAULT_SETTINGS } from '../../core/types';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('settings sync', () => {
  it('seeds sync storage from current local data when sync is first enabled', async () => {
    const localSet = vi.fn().mockResolvedValue(undefined);
    const syncSet = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('chrome', {
      storage: {
        local: { get: vi.fn(), set: localSet },
        sync: { get: vi.fn(), set: syncSet },
      },
    });
    useAppStore.setState({
      loaded: true,
      settings: { ...DEFAULT_SETTINGS, sync: false, ai: { ...DEFAULT_SETTINGS.ai, apiKey: 'secret' } },
      meta: { 'a.com': { tags: ['x'] } },
      rules: [{ id: 'r1', match: { domain: 'a.com' }, action: { tag: 'x' }, enabled: true }],
      smartFolders: [{ id: 'sf1', name: 'A', query: 'site:a.com' }],
    });
    await useAppStore.getState().setSettings({ ...useAppStore.getState().settings, sync: true });
    const syncPayloads = syncSet.mock.calls.map((c) => c[0] as Record<string, unknown>);
    const keys = syncPayloads.map((p) => Object.keys(p)[0]);
    expect(keys).toEqual(
      expect.arrayContaining(['baozi.settings', 'baozi.meta', 'baozi.rules', 'baozi.smartFolders']),
    );
    const syncedSettings = syncPayloads.find((p) => 'baozi.settings' in p)!['baozi.settings'] as typeof DEFAULT_SETTINGS;
    expect(syncedSettings.ai.apiKey).toBe('');
    expect(syncPayloads.find((p) => 'baozi.meta' in p)!['baozi.meta']).toEqual({ 'a.com': { tags: ['x'] } });
  });
});

describe('settings defaults', () => {
  it('includes recent searches/routes and scan excluded hosts defaults', () => {
    expect(DEFAULT_SETTINGS.ui.recentSearches).toEqual([]);
    expect(DEFAULT_SETTINGS.ui.recentRoutes).toEqual([]);
    expect(DEFAULT_SETTINGS.ui.searchEngine).toBe('bing');
    expect(DEFAULT_SETTINGS.ui.customSearchUrl).toBe('');
    expect(DEFAULT_SETTINGS.scan.excludedHosts).toEqual([]);
  });
});
