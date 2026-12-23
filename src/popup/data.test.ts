import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadPopupData, popupStatsFrom } from './data';
import { flattenTree } from '../core/tree';
import { urlKey } from '../core/url';

afterEach(() => vi.unstubAllGlobals());

const tree = [
  {
    id: '0',
    title: '',
    children: [
      {
        id: '1',
        parentId: '0',
        title: '书签栏',
        children: [
          { id: '10', parentId: '1', title: 'dup1', url: 'https://dup.example.com/' },
          { id: '11', parentId: '1', title: 'dup2', url: 'https://dup.example.com/' },
          { id: '12', parentId: '1', title: 'dead', url: 'https://dead.example.com/' },
          { id: '2', parentId: '1', title: '空文件夹', children: [] },
        ],
      },
    ],
  },
];

describe('popup stats', () => {
  it('computes task counts from the bookmark tree and meta', () => {
    const index = flattenTree(tree);
    const meta = { [urlKey('https://dead.example.com/')!]: { check: { status: 'dead' as const, checkedAt: 1 } } };
    expect(popupStatsFrom(index, meta)).toEqual({
      dead: 1,
      dup: 1,
      empty: 1,
      over: 0,
      bookmarks: 3,
    });
  });

  it('loads local data and preserves local apiKey when syncing settings', async () => {
    const local: Record<string, unknown> = {
      'baozi.settings': {
        sync: true,
        ai: { baseUrl: 'https://local/v1', apiKey: 'local-key', model: 'm', privacy: true },
        ui: { lang: 'en' },
      },
      'baozi.meta': { local: { tags: ['a'] } },
    };
    const sync: Record<string, unknown> = {
      'baozi.settings': { sync: true, ai: { baseUrl: 'https://sync/v1', model: 'sm', privacy: true }, customTags: ['c'] },
      'baozi.meta': { synced: { tags: ['b'] } },
    };
    vi.stubGlobal('chrome', {
      bookmarks: { getTree: vi.fn(async () => tree) },
      storage: {
        local: { get: vi.fn(async (key: string) => ({ [key]: local[key] })) },
        sync: { get: vi.fn(async (key: string) => ({ [key]: sync[key] })) },
      },
    });
    const data = await loadPopupData();
    expect(data.settings.ai.apiKey).toBe('local-key');
    expect(data.settings.ai.model).toBe('sm');
    expect(data.settings.customTags).toEqual(['c']);
    expect(data.settings.ui.lang).toBe('en');
    expect(data.meta).toEqual({ synced: { tags: ['b'] } });
    expect(data.stats.bookmarks).toBe(3);
  });
});
