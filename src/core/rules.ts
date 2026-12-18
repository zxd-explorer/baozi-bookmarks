import type { BookmarkIndex, FlatBookmark, Rule } from './types';
import { hostOf } from './url';

export interface RulePlanItem {
  bookmark: FlatBookmark;
  tag?: string;
  folder?: string;
}

export function matchRule(rule: Rule, b: FlatBookmark): boolean {
  if (!rule.enabled) return false;
  const { domain, keyword, urlContains } = rule.match;
  if (domain) {
    const host = hostOf(b.url);
    const d = domain.toLowerCase();
    if (!(host === d || host.endsWith(`.${d}`))) return false;
  }
  if (urlContains) {
    if (!b.url.toLowerCase().includes(urlContains.toLowerCase())) return false;
  }
  if (keyword) {
    const k = keyword.toLowerCase();
    if (!`${b.title} ${b.url}`.toLowerCase().includes(k)) return false;
  }
  return Boolean(domain || keyword || urlContains);
}

export function planRule(rule: Rule, index: BookmarkIndex): RulePlanItem[] {
  return index.bookmarks.filter((b) => matchRule(rule, b)).map((b) => ({
    bookmark: b,
    tag: rule.action.tag,
    folder: rule.action.folder,
  }));
}

export function planAllRules(rules: Rule[], index: BookmarkIndex): RulePlanItem[] {
  const seen = new Set<string>();
  const out: RulePlanItem[] = [];
  for (const rule of rules) {
    for (const item of planRule(rule, index)) {
      const key = `${item.bookmark.id}|${item.tag ?? ''}|${item.folder ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}
