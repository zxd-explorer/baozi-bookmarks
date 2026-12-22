import { afterEach, describe, expect, it } from 'vitest';
import { formatEta } from './scan-eta';
import { setLang } from './i18n';

afterEach(() => setLang('zh'));

describe('formatEta', () => {
  it('returns null without progress or when done', () => {
    expect(formatEta(0, 10, 1000)).toBeNull();
    expect(formatEta(10, 10, 1000)).toBeNull();
    expect(formatEta(1, 0, 1000)).toBeNull();
  });

  it('formats seconds and minutes', () => {
    // 10 done of 20 in 50s => remaining 50s
    expect(formatEta(10, 20, 50_000)).toBe('50秒');
    // 1 done of 4 in 43.333s => remaining 130s => 2分10秒
    expect(formatEta(3, 6, 130_000)).toBe('2分10秒');
    expect(formatEta(1, 5, 60_000)).toBe('4分钟');
  });

  it('rounds up partial seconds', () => {
    expect(formatEta(1, 2, 100)).toBe('1秒');
  });
});
