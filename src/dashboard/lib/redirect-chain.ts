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

  const active = new Map<string, { origin: string; chain: string[] }>();
  const chains = new Map<string, string[]>();
  const filter: chrome.webRequest.RequestFilter = { urls: ['<all_urls>'] };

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
    active.set(d.requestId, { origin, chain: [d.url] });
    return undefined;
  };
  const onBeforeRedirect = (d: chrome.webRequest.OnBeforeRedirectDetails) => {
    const entry = active.get(d.requestId);
    if (!entry) return;
    entry.chain.push(d.redirectUrl);
    // Make the chain available as soon as a redirect is observed so the
    // worker's result message racing with onCompleted still gets it.
    remember(entry.origin, entry.chain);
  };
  const finish = (d: { requestId: string }) => {
    const entry = active.get(d.requestId);
    if (!entry) return;
    active.delete(d.requestId);
    remember(entry.origin, entry.chain);
  };
  const onCompleted = (d: chrome.webRequest.OnCompletedDetails) => finish(d);
  const onErrorOccurred = (d: chrome.webRequest.OnErrorOccurredDetails) => finish(d);

  chrome.webRequest.onBeforeRequest.addListener(onBeforeRequest, filter);
  chrome.webRequest.onBeforeRedirect.addListener(onBeforeRedirect, filter);
  chrome.webRequest.onCompleted.addListener(onCompleted, filter);
  chrome.webRequest.onErrorOccurred.addListener(onErrorOccurred, filter);

  return {
    getChain: (url) => chains.get(url),
    stop: () => {
      chrome.webRequest.onBeforeRequest.removeListener(onBeforeRequest);
      chrome.webRequest.onBeforeRedirect.removeListener(onBeforeRedirect);
      chrome.webRequest.onCompleted.removeListener(onCompleted);
      chrome.webRequest.onErrorOccurred.removeListener(onErrorOccurred);
      active.clear();
    },
  };
}
