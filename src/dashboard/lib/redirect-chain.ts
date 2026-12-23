import { normalizeRedirectChain } from '../../core/redirects';

export interface RedirectTracker {
  getChain(url: string): string[] | undefined;
  stop(): void;
}

export async function hasWebRequestPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.contains) return false;
  try {
    return await chrome.permissions.contains({ permissions: ['webRequest'] });
  } catch {
    return false;
  }
}

/**
 * 用 optional webRequest 权限旁路记录真实重定向链；无权限或环境不支持时返回 null（扫描照常）。
 * 只观察发起扫描的目标 URL，不读请求/响应体，也不影响请求本身。
 */
export function startRedirectTracker(urls: Iterable<string>): RedirectTracker | null {
  if (typeof chrome === 'undefined' || !chrome.webRequest?.onBeforeRequest?.addListener) return null;
  const byHref = new Map<string, string>();
  const add = (raw: string) => {
    if (!raw) return;
    if (!byHref.has(raw)) byHref.set(raw, raw);
    try {
      const href = new URL(raw).href;
      if (!byHref.has(href)) byHref.set(href, raw);
    } catch {
      // keep raw match only
    }
  };
  for (const u of urls) add(u);
  if (byHref.size === 0) return null;

  const active = new Map<string, { origin: string; chain: string[]; at: number }>();
  const chains = new Map<string, string[]>();
  // 只监听页面导航请求（书签打开与重定向链均为 main_frame），不捕获子资源请求
  const filter: chrome.webRequest.RequestFilter = { urls: ['<all_urls>'], types: ['main_frame'] };
  const STALE_MS = 60_000;

  const prune = (now: number): void => {
    for (const [id, entry] of active) {
      if (now - entry.at > STALE_MS) active.delete(id);
    }
  };

  const remember = (origin: string, chain: string[]): void => {
    const normalized = normalizeRedirectChain(chain);
    if (normalized.length > 1) chains.set(origin, normalized);
  };
  const onBeforeRequest = (d: chrome.webRequest.OnBeforeRequestDetails): undefined => {
    const origin = byHref.get(d.url);
    if (!origin) return undefined;
    // Redirect hops can fire onBeforeRequest again with the same requestId;
    // keep the original request's chain if the hop URL is itself watched.
    if (active.has(d.requestId)) return undefined;
    const now = Date.now();
    prune(now);
    active.set(d.requestId, { origin, chain: [d.url], at: now });
    return undefined;
  };
  const onBeforeRedirect = (d: chrome.webRequest.OnBeforeRedirectDetails) => {
    const entry = active.get(d.requestId);
    if (!entry) return;
    const now = Date.now();
    if (now - entry.at > STALE_MS) {
      active.delete(d.requestId);
      return;
    }
    entry.at = now;
    entry.chain.push(d.redirectUrl);
    // Make the chain available as soon as a redirect is observed so the
    // worker's result message racing with onCompleted still gets it.
    remember(entry.origin, entry.chain);
  };
  const finish = (d: { requestId: string }) => {
    const entry = active.get(d.requestId);
    if (!entry) return;
    active.delete(d.requestId);
    if (Date.now() - entry.at > STALE_MS) return;
    remember(entry.origin, entry.chain);
  };
  const onCompleted = (d: chrome.webRequest.OnCompletedDetails) => finish(d);
  const onErrorOccurred = (d: chrome.webRequest.OnErrorOccurredDetails) => finish(d);

  type WebRequestLike = {
    addListener: (fn: (details: never) => void, filter: chrome.webRequest.RequestFilter) => void;
    removeListener: (fn: (details: never) => void) => void;
  };
  const registrations: [WebRequestLike, (details: never) => void][] = [
    [chrome.webRequest.onBeforeRequest as unknown as WebRequestLike, onBeforeRequest as (details: never) => void],
    [chrome.webRequest.onBeforeRedirect as unknown as WebRequestLike, onBeforeRedirect as (details: never) => void],
    [chrome.webRequest.onCompleted as unknown as WebRequestLike, onCompleted as (details: never) => void],
    [chrome.webRequest.onErrorOccurred as unknown as WebRequestLike, onErrorOccurred as (details: never) => void],
  ];
  const added: [WebRequestLike, (details: never) => void][] = [];
  try {
    for (const [event, listener] of registrations) {
      event.addListener(listener, filter);
      added.push([event, listener]);
    }
  } catch {
    // 权限/参数异常时回滚已注册的监听器，避免残留
    for (const [event, listener] of added) {
      try {
        event.removeListener(listener);
      } catch {
        // ignore
      }
    }
    active.clear();
    return null;
  }

  return {
    getChain: (url) => {
      prune(Date.now());
      return chains.get(url);
    },
    stop: () => {
      for (const [event, listener] of registrations) {
        try {
          event.removeListener(listener);
        } catch {
          // 已移除或环境异常时继续清理其余监听器
        }
      }
      active.clear();
      chains.clear();
    },
  };
}
