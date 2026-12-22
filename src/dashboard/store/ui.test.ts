import { describe, expect, it } from 'vitest';
import { appendToast, parseRoute, toHash } from './ui';

describe('route', () => {
  it('parses known routes', () => {
    expect(parseRoute('#/search')).toBe('overview');
    expect(parseRoute('#/scan')).toBe('scan');
    expect(parseRoute('#/settings')).toBe('settings');
  });

  it('falls back to overview', () => {
    expect(parseRoute('')).toBe('overview');
    expect(parseRoute('#/nope')).toBe('overview');
  });

  it('serializes hash', () => {
    expect(toHash('settings')).toBe('#/settings');
  });
});

describe('toasts', () => {
  it('keeps at most 5 toasts and replaces same text', () => {
    let list = [] as { id: number; text: string }[];
    for (let i = 0; i < 7; i++) list = appendToast(list, { id: i, text: `t${i}` });
    expect(list.map((t) => t.id)).toEqual([2, 3, 4, 5, 6]);
    list = appendToast(list, { id: 9, text: 't4' });
    expect(list.length).toBe(5);
    expect(list.filter((t) => t.text === 't4').length).toBe(1);
    expect(list.at(-1)?.id).toBe(9);
  });
});

describe('merged restore route', () => {
  it('maps legacy #/safety to transfer', () => {
    expect(parseRoute('#/safety')).toBe('transfer');
    expect(parseRoute('#/transfer')).toBe('transfer');
  });
});
