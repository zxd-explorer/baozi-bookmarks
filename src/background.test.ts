import { afterEach, describe, expect, it, vi } from 'vitest';

type Listener = (...args: never[]) => void;

function makeChromeMock(initialSettings: Record<string, unknown> = {}) {
  const local: Record<string, unknown> = { 'baozi.settings': initialSettings };
  const session: Record<string, unknown> = {};
  const menus: { id: string; title: string; contexts: string[] }[] = [];
  const installed: Listener[] = [];
  const started: Listener[] = [];
  const changed: Listener[] = [];
  const menuClicked: Listener[] = [];
  const tabsCreate = vi.fn(async ({ url }: { url: string }) => ({ id: 42, windowId: 1, url }));
  const tabsUpdate = vi.fn(async () => ({}));
  const tabsGet = vi.fn(async (id: number) => ({ id, windowId: 1 }));
  const windowsUpdate = vi.fn(async () => ({}));
  const mock = {
    runtime: {
      getURL: (p: string) => `chrome-extension://test/${p}`,
      onInstalled: { addListener: (fn: Listener) => installed.push(fn) },
      onStartup: { addListener: (fn: Listener) => started.push(fn) },
    },
    contextMenus: {
      removeAll: (cb?: () => void) => {
        menus.length = 0;
        cb?.();
      },
      create: (opts: { id: string; title: string; contexts: string[] }, cb?: () => void) => {
        menus.push(opts);
        cb?.();
      },
      onClicked: { addListener: (fn: Listener) => menuClicked.push(fn) },
    },
    storage: {
      local: {
        get: vi.fn(async (key: string | null) => {
          if (key === null) return { ...local };
          return key in local ? { [key]: local[key] } : {};
        }),
      },
      session: {
        get: vi.fn(async (key: string | null) => {
          if (key === null) return { ...session };
          return key in session ? { [key]: session[key] } : {};
        }),
        set: vi.fn(async (obj: Record<string, unknown>) => {
          Object.assign(session, obj);
        }),
      },
      onChanged: { addListener: (fn: Listener) => changed.push(fn) },
    },
    tabs: { create: tabsCreate, update: tabsUpdate, get: tabsGet },
    windows: { update: windowsUpdate },
  };
  return {
    mock,
    local,
    session,
    menus,
    installed,
    changed,
    menuClicked,
    tabsCreate,
    tabsUpdate,
    tabsGet,
    windowsUpdate,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('background menus', () => {
  it('registers localized page/link menus and follows language setting changes', async () => {
    vi.useFakeTimers();
    const env = makeChromeMock({ ui: { lang: 'zh' } });
    vi.stubGlobal('chrome', env.mock);
    await import('./background');
    expect(env.installed).toHaveLength(1);
    env.installed[0]();
    await vi.advanceTimersByTimeAsync(200);
    expect(env.menus.map((m) => m.id)).toEqual(['baozi-search-page', 'baozi-search-link']);
    expect(env.menus[0].contexts).toEqual(['page']);
    expect(env.menus[1].contexts).toEqual(['link']);
    expect(env.menus[0].title).toBe('在包子书签整理中查找当前页面');

    env.local['baozi.settings'] = { ui: { lang: 'en' } };
    env.changed[0](
      { 'baozi.settings': { oldValue: { ui: { lang: 'zh' } }, newValue: { ui: { lang: 'en' } } } } as never,
      'local' as never,
    );
    await vi.advanceTimersByTimeAsync(200);
    expect(env.menus[0].title).toBe('Find current page in Baozi Bookmark Organizer');
  });

  it('registers menus with Firefox promise-style contextMenus APIs', async () => {
    vi.useFakeTimers();
    const env = makeChromeMock({ ui: { lang: 'zh' } });
    env.mock.contextMenus.removeAll = vi.fn(async () => {
      env.menus.length = 0;
    });
    env.mock.contextMenus.create = vi.fn(async (opts: { id: string; title: string; contexts: string[] }) => {
      env.menus.push(opts);
      return opts.id;
    });
    vi.stubGlobal('browser', env.mock);
    await import('./background');
    env.installed[0]();
    await vi.advanceTimersByTimeAsync(200);
    expect(env.menus.map((m) => m.id)).toEqual(['baozi-search-page', 'baozi-search-link']);
    expect(env.mock.contextMenus.removeAll).toHaveBeenCalledWith();
  });

  it('opens a new dashboard tab or focuses the tracked tab from menu clicks', async () => {
    vi.useFakeTimers();
    const env = makeChromeMock({ ui: { lang: 'zh' } });
    vi.stubGlobal('chrome', env.mock);
    await import('./background');
    env.menuClicked[0]({
      menuItemId: 'baozi-search-page',
      pageUrl: 'https://example.com/a?x=1',
    } as never);
    await vi.advanceTimersByTimeAsync(10);
    await Promise.resolve();
    expect(env.tabsCreate).toHaveBeenCalledTimes(1);
    const createdUrl = env.tabsCreate.mock.calls[0][0].url as string;
    expect(createdUrl).toContain('chrome-extension://test/dashboard.html#/bookmarks?q=');
    expect(createdUrl).toContain(encodeURIComponent('https://example.com/a?x=1'));

    env.session['baozi.dashboardTabId'] = 7;
    env.menuClicked[0]({ menuItemId: 'baozi-search-link', linkUrl: 'https://link.example.com' } as never);
    await vi.advanceTimersByTimeAsync(10);
    await Promise.resolve();
    await Promise.resolve();
    expect(env.tabsGet).toHaveBeenCalledWith(7);
    expect(env.tabsUpdate).toHaveBeenCalledWith(7, expect.objectContaining({ active: true }));
    expect(env.windowsUpdate).toHaveBeenCalledWith(1, { focused: true });
  });

  it('registers menus without runtime.onStartup (Firefox event page)', async () => {
    vi.useFakeTimers();
    const env = makeChromeMock({ ui: { lang: 'zh' } });
    delete (env.mock.runtime as { onStartup?: unknown }).onStartup;
    vi.stubGlobal('chrome', env.mock);
    await import('./background');
    env.installed[0]();
    await vi.advanceTimersByTimeAsync(200);
    expect(env.menus.map((m) => m.id)).toEqual(['baozi-search-page', 'baozi-search-link']);
  });
});
