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

/** 轻量判断：只看 query 里是否含跟踪参数，不构造 URL 对象；判定与 cleanUrl 保持一致。 */
function hasTracking(raw: string): boolean {
  const s = raw.trim();
  const hash = s.indexOf('#');
  const head = hash < 0 ? s : s.slice(0, hash);
  const start = head.indexOf('?');
  if (start < 0) return false;
  // 只对 http(s) + 规范主机名走快路径；非标准写法/非法 URL/IDN/IPv6/userinfo 交回 cleanUrl 精确判
  const host = /^https?:\/\/([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.?)(?::(\d{1,5}))?(?:\/|\?|$)/i.exec(head);
  if (!host || (host[2] !== undefined && Number(host[2]) > 65535)) return cleanUrl(raw) !== null;
  for (const part of head.slice(start + 1).split('&')) {
    if (!part) continue;
    let rawKey = part.split('=')[0];
    if (!rawKey) continue;
    // URL 解析会剔除 TAB/换行；URLSearchParams 会解码 key（%5F、+）；仅在有转义时解码，非法转义退回原串
    if (rawKey.includes('\t') || rawKey.includes('\n') || rawKey.includes('\r')) rawKey = rawKey.replace(/[\t\r\n]/g, '');
    let key = rawKey;
    if (key.includes('%') || key.includes('+')) {
      try {
        key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
      } catch {
        /* keep raw */
      }
    }
    if (isTrackingParam(key)) return true;
  }
  return false;
}
