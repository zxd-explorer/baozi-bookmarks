import type { BookmarkIndex, MetaMap } from './types';
import { parseHttpUrl } from './url';

export type UrlReplaceRule =
  | { mode: 'prefix'; from: string; to: string }
  | { mode: 'host'; from: string; to: string; includeSubdomains: boolean };

export interface UrlReplaceChange {
  id: string;
  title: string;
  before: string;
  after: string;
}

export interface UrlReplacePlan {
  changes: UrlReplaceChange[];
  skippedIgnored: number;
  skippedInvalid: number;
}

export function isHttpPrefix(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

export function isHostname(value: string): boolean {
  const v = value.trim().toLowerCase();
  return v.length > 0 && !/[\s/:?#]/.test(v) && v.includes('.');
}

/** 把旧 URL 按规则换成新 URL；返回 null 表示不匹配或替换后无效/未变化。 */
export function replaceUrl(raw: string, rule: UrlReplaceRule): string | null {
  const original = parseHttpUrl(raw);
  if (!original) return null;
  if (rule.mode === 'prefix') {
    const from = rule.from.trim();
    const to = rule.to.trim();
    if (!isHttpPrefix(from) || !isHttpPrefix(to)) return null;
    if (!raw.startsWith(from)) return null;
    const next = to + raw.slice(from.length);
    if (next === raw) return null;
    return parseHttpUrl(next) ? next : null;
  }
  const fromHost = rule.from.trim().toLowerCase();
  const toHost = rule.to.trim().toLowerCase();
  if (!isHostname(fromHost) || !isHostname(toHost)) return null;
  const host = original.hostname.toLowerCase();
  const matched = host === fromHost || (rule.includeSubdomains && host.endsWith('.' + fromHost));
  if (!matched) return null;
  const suffix = rule.includeSubdomains && host !== fromHost ? host.slice(0, host.length - fromHost.length - 1) : '';
  const nextUrl = new URL(raw);
  nextUrl.hostname = suffix ? `${suffix}.${toHost}` : toHost;
  const next = nextUrl.toString();
  if (next === raw) return null;
  return parseHttpUrl(next) ? next : null;
}

/** 预览批量替换影响范围；跳过已忽略、不匹配、替换后无效或未变化的书签。 */
export function planUrlReplace(index: BookmarkIndex, meta: MetaMap, rule: UrlReplaceRule): UrlReplacePlan {
  const changes: UrlReplaceChange[] = [];
  let skippedIgnored = 0;
  let skippedInvalid = 0;
  for (const b of index.bookmarks) {
    if (meta[b.urlKey]?.ignored) {
      skippedIgnored++;
      continue;
    }
    if (!parseHttpUrl(b.url)) continue;
    const matched = replaceUrl(b.url, rule);
    if (!matched) {
      // 替换后无变化或无效的计入 skippedInvalid 仅当原 URL 命中规则
      if (rule.mode === 'prefix' ? b.url.startsWith(rule.from.trim()) : hostOfUrl(b.url) === rule.from.trim().toLowerCase() || (rule.includeSubdomains && hostOfUrl(b.url).endsWith('.' + rule.from.trim().toLowerCase()))) {
        skippedInvalid++;
      }
      continue;
    }
    changes.push({ id: b.id, title: b.title || b.url, before: b.url, after: matched });
  }
  return { changes, skippedIgnored, skippedInvalid };
}

function hostOfUrl(raw: string): string {
  return parseHttpUrl(raw)?.hostname.toLowerCase() ?? '';
}
