import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEARCH_ENGINE,
  bookmarkSearchUrl,
  normalizeSearchEngine,
  searchEngineUrl,
} from './search-engine';

describe('search engine urls', () => {
  it('defaults to Bing and falls back for unknown values', () => {
    expect(DEFAULT_SEARCH_ENGINE).toBe('bing');
    expect(normalizeSearchEngine(undefined)).toBe('bing');
    expect(normalizeSearchEngine('nope')).toBe('bing');
    expect(normalizeSearchEngine('google')).toBe('google');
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

  it('prefers bookmark title, falls back to url, and skips empty bookmarks', () => {
    expect(bookmarkSearchUrl('bing', '包子书签整理', 'https://example.com')).toBe(
      'https://www.bing.com/search?q=%E5%8C%85%E5%AD%90%E4%B9%A6%E7%AD%BE%E6%95%B4%E7%90%86',
    );
    expect(bookmarkSearchUrl('google', '   ', 'https://example.com/a')).toBe(
      'https://www.google.com/search?q=https%3A%2F%2Fexample.com%2Fa',
    );
    expect(bookmarkSearchUrl('bing', '', '')).toBeNull();
  });
});
