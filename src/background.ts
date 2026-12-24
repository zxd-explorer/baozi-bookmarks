import './browser-alias';
import { resolveLang, setLang, t, type LangPref } from './core/i18n';
import { buildHash } from './core/hash';

const MENU_PAGE = 'baozi-search-page';
const MENU_LINK = 'baozi-search-link';
const DASHBOARD_TAB_KEY = 'baozi.dashboardTabId';

let menuChain: Promise<void> = Promise.resolve();
let menuTimer: ReturnType<typeof setTimeout> | null = null;
const promiseBrowser = typeof (globalThis as { browser?: unknown }).browser !== 'undefined';

/** Chrome 回调式与 Firefox Promise 式 contextMenus.removeAll 兼容，避免 Firefox 回调不触发时挂起。 */
function removeAllMenus(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    try {
      const ret = promiseBrowser ? chrome.contextMenus.removeAll() : chrome.contextMenus.removeAll(done);
      if (ret && typeof (ret as unknown as PromiseLike<unknown>).then === 'function') {
        void Promise.resolve(ret).then(done, done);
        return;
      }
      if (promiseBrowser || typeof ret !== 'undefined') done();
      else setTimeout(done, 250);
    } catch {
      done();
    }
  });
}

function createMenu(props: chrome.contextMenus.CreateProperties): void {
  try {
    if (promiseBrowser) {
      const ret = chrome.contextMenus.create(props);
      if (ret && typeof (ret as unknown as PromiseLike<unknown>).then === 'function') {
        void Promise.resolve(ret).catch(() => {});
      }
      return;
    }
    chrome.contextMenus.create(props, () => void chrome.runtime?.lastError);
  } catch {
    // 忽略单条菜单注册失败
  }
}

/** 注册网页/链接右键菜单（Chrome/Edge 不提供书签管理器右键菜单上下文）。 */
async function registerMenusNow(): Promise<void> {
  let pref: LangPref = 'auto';
  try {
    const stored = await chrome.storage.local.get('baozi.settings');
    const settings = stored?.['baozi.settings'] as { ui?: { lang?: LangPref } } | undefined;
    pref = settings?.ui?.lang ?? 'auto';
  } catch {
    // 设置读取失败时按浏览器语言
  }
  setLang(resolveLang(pref, typeof navigator !== 'undefined' ? navigator.language : undefined));
  const pageTitle = t('在包子书签整理中查找当前页面');
  const linkTitle = t('在包子书签整理中查找此链接');
  await removeAllMenus();
  createMenu({ id: MENU_PAGE, title: pageTitle, contexts: ['page'] });
  createMenu({ id: MENU_LINK, title: linkTitle, contexts: ['link'] });
}

/** 串行 + 防抖重注册，避免设置连续变化时 removeAll/create 竞态。 */
function scheduleMenus(delay = 120): void {
  if (menuTimer !== null) clearTimeout(menuTimer);
  menuTimer = setTimeout(() => {
    menuTimer = null;
    menuChain = menuChain.then(() => registerMenusNow()).catch(() => {});
  }, delay);
}

function openDashboard(hash: string): void {
  const url = `${chrome.runtime.getURL('dashboard.html')}${hash}`;
  void (async () => {
    try {
      const stored = await chrome.storage.session.get(DASHBOARD_TAB_KEY);
      const tabId = stored?.[DASHBOARD_TAB_KEY];
      if (typeof tabId === 'number') {
        try {
          const tab = await chrome.tabs.get(tabId);
          if (tab?.id !== undefined) {
            await chrome.tabs.update(tab.id, { url, active: true });
            if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
            return;
          }
        } catch {
          // 标签页已关闭，下面新建
        }
      }
    } catch {
      // storage.session 不可用时直接新建
    }
    try {
      const created = await chrome.tabs.create({ url });
      if (created.id !== undefined) {
        await chrome.storage.session.set({ [DASHBOARD_TAB_KEY]: created.id });
      }
    } catch {
      // 无法创建时忽略
    }
  })();
}

chrome.runtime.onInstalled.addListener(() => scheduleMenus(0));
// Firefox 事件页不一定提供 runtime.onStartup，缺失时顶层不可抛错
chrome.runtime.onStartup?.addListener(() => scheduleMenus(0));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  const change = changes['baozi.settings'];
  if (!change) return;
  const oldLang = (change.oldValue as { ui?: { lang?: string } } | undefined)?.ui?.lang;
  const newLang = (change.newValue as { ui?: { lang?: string } } | undefined)?.ui?.lang;
  if (oldLang !== newLang) scheduleMenus();
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === MENU_PAGE && info.pageUrl) {
    openDashboard(buildHash('bookmarks', { q: info.pageUrl }));
  } else if (info.menuItemId === MENU_LINK && info.linkUrl) {
    openDashboard(buildHash('bookmarks', { q: info.linkUrl }));
  }
});
