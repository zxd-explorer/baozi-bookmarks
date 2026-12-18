import type { BookmarkIndex, FlatBookmark } from './types';
import { isTrackingParam } from './url';

export interface UrlCleanResult {
  cleaned: string;
  removed: string[];
}

/** Remove tracking query params (utm_*, fbclid, gclid, ...). Returns null when nothing to remove. */
export function cleanUrl(raw: string): UrlCleanResult | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const removed: string[] = [];
  for (const key of [...u.searchParams.keys()]) {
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

export function planUrlCleanup(index: BookmarkIndex): UrlCleanItem[] {
  const out: UrlCleanItem[] = [];
  for (const b of index.bookmarks) {
    const res = cleanUrl(b.url);
    if (res && res.cleaned !== b.url) out.push({ bookmark: b, cleaned: res.cleaned, removed: res.removed });
  }
  return out;
}
