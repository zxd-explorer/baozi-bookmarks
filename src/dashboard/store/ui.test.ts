import { describe, expect, it } from 'vitest';
import { parseRoute, toHash } from './ui';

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
