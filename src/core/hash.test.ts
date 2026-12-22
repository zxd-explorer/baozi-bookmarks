import { describe, expect, it } from 'vitest';
import { buildHash, parseHash, parseHashParams } from './hash';

describe('hash helpers', () => {
  it('builds and parses route with encoded params', () => {
    const hash = buildHash('bookmarks', { focus: 'a b&c', q: '中文', empty: '', none: null });
    expect(hash.startsWith('#/bookmarks?')).toBe(true);
    const parsed = parseHash(hash);
    expect(parsed.route).toBe('bookmarks');
    expect(parsed.params).toEqual({ focus: 'a b&c', q: '中文' });
    expect(parseHashParams('#/folders?focus=f1')).toEqual({ focus: 'f1' });
  });

  it('omits query when no params', () => {
    expect(buildHash('overview')).toBe('#/overview');
    expect(parseHash('#/overview?x=1').route).toBe('overview');
  });
});
