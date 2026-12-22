import { describe, expect, it } from 'vitest';
import { pushRecent } from './recent';

describe('pushRecent', () => {
  it('moves existing item to front and dedupes', () => {
    expect(pushRecent(['a', 'b', 'c'], 'b', 5)).toEqual(['b', 'a', 'c']);
  });

  it('trims, ignores empty and enforces max', () => {
    expect(pushRecent(['a', 'b'], ' c ', 2)).toEqual(['c', 'a']);
    expect(pushRecent(['a'], '   ', 5)).toEqual(['a']);
    expect(pushRecent(['a'], 'b', 0)).toEqual(['a']);
  });
});
