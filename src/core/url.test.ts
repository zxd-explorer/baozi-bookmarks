import { describe, expect, it } from 'vitest';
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
