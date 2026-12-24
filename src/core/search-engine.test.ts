import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEARCH_ENGINE,
  bookmarkSearchUrl,
  launcherSearchTarget,
  normalizeSearchEngine,
  searchEngineUrl,
  validateCustomSearchUrl,
} from './search-engine';

describe('search engine urls', () => {
  it('defaults to Bing and falls back for unknown values', () => {
    expect(DEFAULT_SEARCH_ENGINE).toBe('bing');
    expect(normalizeSearchEngine(undefined)).toBe('bing');
    expect(normalizeSearchEngine('nope')).toBe('bing');
    expect(normalizeSearchEngine('google')).toBe('google');
    expect(normalizeSearchEngine('custom')).toBe('custom');
    expect(searchEngineUrl(undefined, 'hello world')).toBe('https://www.bing.com/search?q=hello%20world');
  });

  it('builds encoded urls for every supported engine', () => {
    expect(searchEngineUrl('bing', '包子 书签')).toBe(
      'https://www.bing.com/search?q=%E5%8C%85%E5%AD%90%20%E4%B9%A6%E7%AD%BE',
    );
    expect(searchEngineUrl('google', 'a&b')).toBe('https://www.google.com/search?q=a%26b');
    expect(searchEngineUrl('baidu', ' React ')).toBe('https://www.baidu.com/s?wd=React');
    expect(searchEngineUrl('duckduckgo', 'vite docs')).toBe('https://duckduckgo.com/?q=vite%20docs');
  });

  it('supports custom templates with {query}, %s, fallback append, and invalid fallback to Bing', () => {
    expect(searchEngineUrl('custom', 'a b', 'https://search.example.com/?q={query}&lang=zh')).toBe(
      'https://search.example.com/?q=a%20b&lang=zh',
    );
    expect(searchEngineUrl('custom', 'a b', 'https://search.example.com/search?kw=%s')).toBe(
      'https://search.example.com/search?kw=a%20b',
    );
    expect(searchEngineUrl('custom', 'a b', 'https://search.example.com/find')).toBe(
      'https://search.example.com/find?q=a%20b',
    );
    expect(searchEngineUrl('custom', 'a b', 'https://search.example.com/find?x=1')).toBe(
      'https://search.example.com/find?x=1&q=a%20b',
    );
    expect(searchEngineUrl('custom', 'a b', 'javascript:alert(1)')).toBe(
      'https://www.bing.com/search?q=a%20b',
    );
    expect(searchEngineUrl('custom', 'a b', '')).toBe('https://www.bing.com/search?q=a%20b');
  });

  it('validates custom search url in real time', () => {
    expect(validateCustomSearchUrl('')).toBe('empty');
    expect(validateCustomSearchUrl('   ')).toBe('empty');
    expect(validateCustomSearchUrl('https://search.example.com/?q={query}')).toBeNull();
    expect(validateCustomSearchUrl('http://search.example.com')).toBeNull();
    expect(validateCustomSearchUrl('javascript:alert(1)')).toBe('invalid');
    expect(validateCustomSearchUrl('search.example.com')).toBe('invalid');
  });

  it('prefers bookmark title, falls back to url, and skips empty bookmarks', () => {
    expect(bookmarkSearchUrl('bing', '包子书签整理', 'https://example.com')).toBe(
      'https://www.bing.com/search?q=%E5%8C%85%E5%AD%90%E4%B9%A6%E7%AD%BE%E6%95%B4%E7%90%86',
    );
    expect(bookmarkSearchUrl('google', '   ', 'https://example.com/a')).toBe(
      'https://www.google.com/search?q=https%3A%2F%2Fexample.com%2Fa',
    );
    expect(bookmarkSearchUrl('custom', 'hello', '', 'https://s.example.com/?q={query}')).toBe(
      'https://s.example.com/?q=hello',
    );
    expect(bookmarkSearchUrl('bing', '', '')).toBeNull();
  });

  it('uses native search when available and configured engine on Firefox', () => {
    expect(launcherSearchTarget(true, 'google', 'hello')).toEqual({ kind: 'native' });
    expect(launcherSearchTarget(false, 'google', 'hello')).toEqual({
      kind: 'url',
      url: 'https://www.google.com/search?q=hello',
    });
    expect(launcherSearchTarget(false, 'custom', 'q x', 'https://s.example.com/?q={query}')).toEqual({
      kind: 'url',
      url: 'https://s.example.com/?q=q%20x',
    });
  });
});
