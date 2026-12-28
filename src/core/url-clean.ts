import type { BookmarkIndex, FlatBookmark, MetaMap } from './types';
import { isTrackingParam, parseHttpUrl } from './url';

export interface UrlCleanResult {
  cleaned: string;
  removed: string[];
}

/** Remove tracking query params (utm_*, fbclid, gclid, ...). Returns null when nothing to remove. */
export function cleanUrl(raw: string): UrlCleanResult | null {
  const u = parseHttpUrl(raw);
  if (!u) return null;
  const removed: string[] = [];
  for (const key of new Set(u.searchParams.keys())) {
    if (isTrackingParam(key)) {
      removed.push(key);
      u.searchParams.delete(key);
    }
  }
  if (removed.length === 0) return null;
  let cleaned = u.toString();
  if (cleaned.endsWith('?')) cleaned = cleaned.slice(0, -1);
  return { cleaned, removed: [...new Set(removed)] };
}

export interface UrlCleanItem {
  bookmark: FlatBookmark;
  cleaned: string;
  removed: string[];
}

export function planUrlCleanup(index: BookmarkIndex, meta?: MetaMap): UrlCleanItem[] {
  const out: UrlCleanItem[] = [];
  for (const b of index.bookmarks) {
    if (meta?.[b.urlKey]?.ignored) continue;
    const res = cleanUrl(b.url);
    if (res && res.cleaned !== b.url) out.push({ bookmark: b, cleaned: res.cleaned, removed: res.removed });
  }
  return out;
}

/** 只数脏网址数量：不 new URL、不拼字符串，供侧栏角标每次 index/meta 变化重算。 */
export function countUrlCleanup(index: BookmarkIndex, meta?: MetaMap): number {
  let n = 0;
  for (const b of index.bookmarks) {
    if (meta?.[b.urlKey]?.ignored) continue;
    if (hasTracking(b.url)) n++;
  }
  return n;
}

/** 轻量判断：只看 query 里是否含跟踪参数，不构造 URL 对象也不 decode。 */
function hasTracking(raw: string): boolean {
  const start = raw.indexOf('?');
  if (start < 0) return false;
  const end = raw.indexOf('#', start);
  const query = raw.slice(start + 1, end < 0 ? undefined : end);
  if (!query) return false;
  const noProtocol = raw.slice(0, start);
  if (!/^https?:\/\//i.test(noProtocol)) return false;
  for (const part of query.split('&')) {
    if (!part) continue;
    const key = part.split('=')[0];
    if (key && isTrackingParam(key)) return true;
  }
  return false;
}
