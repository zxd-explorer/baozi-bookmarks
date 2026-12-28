import { describe, expect, it } from 'vitest';
import { normalizeRedirectChain } from './redirects';
import { hasCredentials, hostOf, isIntranet, normalizeUrl, stripTracking, urlKey } from './url';

describe('url', () => {
  it('normalizes a messy url', () => {
    expect(normalizeUrl('HTTPS://WWW.Example.com:443/a/?utm_source=x&b=2#frag')).toBe('https://example.com/a?b=2');
  });

  it('treats http/https, www and trailing slash as the same key', () => {
    expect(urlKey('http://example.com/a/')).toBe(urlKey('https://www.example.com/a'));
  });

  it('sorts query params in the key', () => {
    expect(urlKey('https://example.com/?b=2&a=1')).toBe(urlKey('https://example.com/?a=1&b=2'));
  });

  it('does not collide when a query value contains separators', () => {
    expect(urlKey('https://x.com/?a=1%26b=2')).not.toBe(urlKey('https://x.com/?a=1&b=2'));
    expect(urlKey('https://x.com/?a=1%26b%3D2')).toBe(urlKey('https://x.com/?a=1%26b%3D2&utm_source=x'));
  });

  it('returns null for non-http and invalid urls', () => {
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('chrome://settings')).toBeNull();
    expect(normalizeUrl('not a url')).toBeNull();
  });

  it('strips tracking params only', () => {
    expect(stripTracking('https://example.com/?utm_source=x&id=7&fbclid=abc')).toBe('https://example.com/?id=7');
  });

  it('detects credentials', () => {
    expect(hasCredentials('https://u:p@x.com')).toBe(true);
    expect(hasCredentials('https://x.com')).toBe(false);
  });

  it('detects intranet hosts', () => {
    for (const u of [
      'http://localhost:3000',
      'http://192.168.1.5',
      'http://10.0.0.1',
      'http://172.16.0.1',
      'http://nas.local',
      'http://foo.internal',
      'http://intranet',
      'http://[fe80::1]/',
      'http://[::1]/',
    ]) {
      expect(isIntranet(u), u).toBe(true);
    }
    expect(isIntranet('https://example.com')).toBe(false);
  });

  it('does not throw on unicode domains', () => {
    expect(() => normalizeUrl('https://例子.测试/路径')).not.toThrow();
    expect(() => urlKey('https://例子.测试/路径')).not.toThrow();
  });

  it('extracts host', () => {
    expect(hostOf('https://www.Example.com/x')).toBe('www.example.com');
  });
});

import { cleanUrl } from './url-clean';
import { flattenTree } from './tree';
import { countUrlCleanup, planUrlCleanup } from './url-clean';

describe('url clean', () => {
  it('removes tracking params only', () => {
    const res = cleanUrl('https://example.com/a?id=7&utm_source=x&fbclid=abc#top');
    expect(res?.cleaned).toBe('https://example.com/a?id=7#top');
    expect(res?.removed.sort()).toEqual(['fbclid', 'utm_source']);
  });

  it('drops empty query mark when all params removed', () => {
    expect(cleanUrl('https://example.com/a?utm_medium=mail')?.cleaned).toBe('https://example.com/a');
  });

  it('returns null when nothing to remove or invalid', () => {
    expect(cleanUrl('https://example.com/a?id=7')).toBeNull();
    expect(cleanUrl('javascript:alert(1)')).toBeNull();
    expect(cleanUrl('not a url')).toBeNull();
  });

  it('plans cleanup for bookmarks', () => {
    const index = flattenTree([
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            title: '书签栏',
            parentId: '0',
            children: [
              { id: 'a', title: 'A', url: 'https://example.com/a?utm_source=x', parentId: '1' },
              { id: 'b', title: 'B', url: 'https://example.com/b?id=2', parentId: '1' },
            ],
          },
        ],
      },
    ]);
    const plan = planUrlCleanup(index);
    expect(plan.length).toBe(1);
    expect(plan[0].bookmark.id).toBe('a');
    expect(plan[0].cleaned).toBe('https://example.com/a');
    expect(countUrlCleanup(index)).toBe(1);
  });

  it('counts the same bookmarks as planUrlCleanup on edge cases', () => {
    const urls = [
      'https://example.com/#/page?utm_source=x',
      'https://example.com/a?utm%5Fsource=1',
      '  https://example.com/a?utm_source=1',
      'https://example.com/a?x=1&UTM_SOURCE=2#frag',
      'https://example.com/a?x=utm_source',
      'https://example.com/a?x=1',
      'not a url?utm_source=1',
      'https:example.com/a?utm_source=1',
      'http:/example.com/a?utm_source=1',
      'https:\\\\example.com\\a?utm_source=1',
      'https://?utm_source=1',
      'https://exa mple.com/a?utm_source=1',
      'https://example.com:99999/a?utm_source=1',
      'https://example.com/a?\tutm_source=1',
      'https://example.com/a?utm_\rsource=1',
      'https://例子.测试/a?utm_source=1',
      'https://user:pass@example.com/a?utm_source=1',
    ];
    for (const url of urls) {
      const index = flattenTree([
        {
          id: '0',
          title: '',
          children: [
            { id: '1', title: '书签栏', parentId: '0', children: [{ id: 'a', title: 'A', url, parentId: '1' }] },
          ],
        },
      ]);
      expect(countUrlCleanup(index), url).toBe(planUrlCleanup(index).length);
    }
  });
});

describe('redirect chain', () => {
  it('normalizes, strips tracking and collapses consecutive duplicates', () => {
    expect(
      normalizeRedirectChain([
        'https://example.com/a?utm_source=x#top',
        'https://example.com/b',
        'http://www.example.com/b/?utm_medium=y',
        'http://www.example.com/b/',
      ]),
    ).toEqual(['https://example.com/a', 'https://example.com/b', 'http://example.com/b']);
  });
});

describe('security host filtering', () => {
  it('blocks link-local, metadata, cgnat, trailing dots and localhost suffixes', () => {
    for (const u of [
      'http://169.254.169.254/latest/meta-data',
      'http://0.0.0.0/',
      'http://100.64.0.1/',
      'http://foo.localhost/',
      'http://localhost./',
      'http://nas.local./',
      'http://[::]/',
      'http://[::ffff:127.0.0.1]/',
    ]) {
      expect(isIntranet(u), u).toBe(true);
    }
    expect(isIntranet('https://8.8.8.8/')).toBe(false);
  });

  it('normalizes trailing dot in urlKey/hostOf', () => {
    expect(hostOf('https://example.com./x')).toBe('example.com');
    expect(urlKey('https://example.com./x')).toBe('example.com/x');
  });

  it('skips ignored bookmarks in url cleanup plan', () => {
    const index = flattenTree([
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            title: '书签栏',
            parentId: '0',
            children: [{ id: 'a', title: 'A', url: 'https://example.com/a?utm_source=x', parentId: '1' }],
          },
        ],
      },
    ]);
    expect(planUrlCleanup(index, { 'example.com/a': { ignored: true } })).toEqual([]);
    expect(planUrlCleanup(index, { 'example.com/a': { ignored: false } })).toHaveLength(1);
  });
});
