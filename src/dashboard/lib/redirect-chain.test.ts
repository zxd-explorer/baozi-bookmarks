import { afterEach, describe, expect, it, vi } from 'vitest';
import { startRedirectTracker } from './redirect-chain';

function makeEvent() {
  const listeners: ((details: unknown) => void)[] = [];
  return {
    addListener: (fn: (details: unknown) => void) => listeners.push(fn),
    removeListener: (fn: (details: unknown) => void) => {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    },
    emit: (details: unknown) => listeners.slice().forEach((fn) => fn(details)),
    count: () => listeners.length,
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
});
