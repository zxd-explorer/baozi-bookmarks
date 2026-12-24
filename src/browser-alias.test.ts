import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('browser alias', () => {
  it('maps chrome to the native promise browser object on Firefox', async () => {
    const browser = { runtime: { id: 'firefox' } };
    vi.stubGlobal('browser', browser);
    vi.stubGlobal('chrome', undefined);
    await import('./browser-alias');
    expect((globalThis as { chrome?: unknown }).chrome).toBe(browser);
  });

  it('keeps chrome untouched when browser is absent', async () => {
    const chrome = { runtime: { id: 'chrome' } };
    vi.stubGlobal('browser', undefined);
    vi.stubGlobal('chrome', chrome);
    await import('./browser-alias');
    expect((globalThis as { chrome?: unknown }).chrome).toBe(chrome);
  });
});
