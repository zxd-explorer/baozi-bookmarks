import { afterEach, describe, expect, it, vi } from 'vitest';
import { startRedirectTracker } from './redirect-chain';

function makeEvent() {
  const listeners: ((details: unknown) => void)[] = [];
  let filter: unknown;
  return {
    addListener: (fn: (details: unknown) => void, f?: unknown) => {
      listeners.push(fn);
      filter = f;
    },
    removeListener: (fn: (details: unknown) => void) => {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    },
    emit: (details: unknown) => listeners.slice().forEach((fn) => fn(details)),
    count: () => listeners.length,
    get filter() {
      return filter;
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('redirect tracker', () => {
  it('keeps the original chain when a redirect hop is also a watched URL', () => {
    const events = {
      onBeforeRequest: makeEvent(),
      onBeforeRedirect: makeEvent(),
      onCompleted: makeEvent(),
      onErrorOccurred: makeEvent(),
    };
    vi.stubGlobal('chrome', { webRequest: events });
    const tracker = startRedirectTracker(['https://a.com', 'https://b.com']);
    expect(tracker).not.toBeNull();
    expect(events.onBeforeRequest.filter).toEqual({ urls: ['<all_urls>'], types: ['main_frame'] });
    events.onBeforeRequest.emit({ requestId: 'r1', url: 'https://a.com' });
    events.onBeforeRedirect.emit({ requestId: 'r1', redirectUrl: 'https://b.com' });
    expect(tracker!.getChain('https://a.com')).toEqual(['https://a.com', 'https://b.com']);
    // redirect re-entry for watched target must not overwrite the active chain
    events.onBeforeRequest.emit({ requestId: 'r1', url: 'https://b.com' });
    events.onBeforeRedirect.emit({ requestId: 'r1', redirectUrl: 'https://c.com' });
    expect(tracker!.getChain('https://a.com')).toEqual(['https://a.com', 'https://b.com', 'https://c.com']);
    expect(tracker!.getChain('https://b.com')).toBeUndefined();
    events.onCompleted.emit({ requestId: 'r1' });
    expect(tracker!.getChain('https://a.com')).toEqual(['https://a.com', 'https://b.com', 'https://c.com']);
    tracker!.stop();
    expect(events.onBeforeRequest.count()).toBe(0);
    expect(events.onBeforeRedirect.count()).toBe(0);
    expect(events.onCompleted.count()).toBe(0);
    expect(events.onErrorOccurred.count()).toBe(0);
  });

  it('rolls back already registered listeners when registration throws', () => {
    let calls = 0;
    const first = makeEvent();
    const failing = {
      ...makeEvent(),
      addListener: () => {
        calls++;
        throw new Error('bad filter');
      },
    };
    vi.stubGlobal('chrome', {
      webRequest: {
        onBeforeRequest: first,
        onBeforeRedirect: failing,
        onCompleted: makeEvent(),
        onErrorOccurred: makeEvent(),
      },
    });
    expect(startRedirectTracker(['https://a.com'])).toBeNull();
    expect(calls).toBe(1);
    expect(first.count()).toBe(0);
  });

  it('drops stale active requests after the cleanup window', () => {
    const events = {
      onBeforeRequest: makeEvent(),
      onBeforeRedirect: makeEvent(),
      onCompleted: makeEvent(),
      onErrorOccurred: makeEvent(),
    };
    vi.stubGlobal('chrome', { webRequest: events });
    let now = 1_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const tracker = startRedirectTracker(['https://a.com'])!;
    events.onBeforeRequest.emit({ requestId: 'r1', url: 'https://a.com' });
    now += 61_000;
    // 过期请求不再产出链，且重新请求可正常建立
    events.onBeforeRedirect.emit({ requestId: 'r1', redirectUrl: 'https://b.com' });
    expect(tracker.getChain('https://a.com')).toBeUndefined();
    events.onBeforeRequest.emit({ requestId: 'r2', url: 'https://a.com' });
    events.onBeforeRedirect.emit({ requestId: 'r2', redirectUrl: 'https://c.com' });
    expect(tracker.getChain('https://a.com')).toEqual(['https://a.com', 'https://c.com']);
    tracker.stop();
    nowSpy.mockRestore();
  });
});
