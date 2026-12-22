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

export interface NlRuleFilter {
  site?: string;
  folder?: string;
  tag?: string;
  text?: string;
  is?: string;
}

/** 把自然语言指令的 filter 转成规则 match；目录/标签/状态条件无法表达时明确拒绝。 */
export function ruleMatchFromFilter(filter: NlRuleFilter): { match: Rule['match'] } | { error: 'unsupported' | 'empty' } {
  if (filter.folder || filter.tag || filter.is) return { error: 'unsupported' };
  const match: Rule['match'] = {};
  const site = filter.site?.trim();
  const text = filter.text?.trim();
  if (site) match.domain = site;
  if (text) match.keyword = text;
  if (!match.domain && !match.keyword) return { error: 'empty' };
  return { match };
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
