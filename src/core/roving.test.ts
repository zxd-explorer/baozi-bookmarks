import { describe, expect, it } from 'vitest';
import { rovingIndex } from './roving';

describe('rovingIndex', () => {
  it('wraps with arrow keys in both directions', () => {
    expect(rovingIndex(0, 3, 'ArrowRight')).toBe(1);
    expect(rovingIndex(2, 3, 'ArrowRight')).toBe(0);
    expect(rovingIndex(0, 3, 'ArrowLeft')).toBe(2);
    expect(rovingIndex(1, 3, 'ArrowDown')).toBe(2);
    expect(rovingIndex(1, 3, 'ArrowUp')).toBe(0);
  });

  it('jumps to first/last enabled item on Home/End', () => {
    const disabled = (i: number) => i === 0 || i === 3;
    expect(rovingIndex(1, 4, 'Home', disabled)).toBe(1);
    expect(rovingIndex(1, 4, 'End', disabled)).toBe(2);
  });

  it('skips disabled items and wraps', () => {
    const disabled = (i: number) => i === 1;
    expect(rovingIndex(0, 3, 'ArrowRight', disabled)).toBe(2);
    expect(rovingIndex(2, 3, 'ArrowRight', disabled)).toBe(0);
  });

  it('returns null for empty lists, all disabled, or unrelated keys', () => {
    expect(rovingIndex(0, 0, 'ArrowRight')).toBeNull();
    expect(rovingIndex(0, 2, 'ArrowRight', () => true)).toBeNull();
    expect(rovingIndex(0, 3, 'Enter')).toBeNull();
  });
});
