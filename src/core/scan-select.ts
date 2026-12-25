import type { BookmarkIndex, CheckResult, FlatBookmark, MetaMap } from './types';
import { hostOf } from './url';

/** 把设置页 textarea 的域名列表规范成去重的小写主机名。 */
export function parseExcludedHosts(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    const host = raw.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (host && !out.includes(host)) out.push(host);
  }
  return out;
}

export function isHostExcluded(host: string, excludedHosts: string[] | undefined): boolean {
  const h = host.trim().toLowerCase();
  if (!h) return false;
  for (const raw of excludedHosts ?? []) {
    const ex = raw.trim().toLowerCase();
    if (!ex) continue;
    if (h === ex || h.endsWith(`.${ex}`)) return true;
  }
  return false;
}

/** 抽查最久没检查过的书签：跳过 ignored / 排除域名，按 checkedAt 升序取前 limit。 */
export function selectStaleBookmarks(
  index: BookmarkIndex,
  meta: MetaMap,
  limit: number,
  excludedHosts: string[] = [],
): FlatBookmark[] {
  if (limit <= 0) return [];
  const eligible = index.bookmarks.filter((b) => {
    if (meta[b.urlKey]?.ignored) return false;
    return !isHostExcluded(hostOf(b.url), excludedHosts);
  });
  return eligible
    .map((b) => ({ b, at: meta[b.urlKey]?.check?.checkedAt ?? 0 }))
    .sort((a, b) => a.at - b.at || (a.b.dateAdded ?? 0) - (b.b.dateAdded ?? 0))
    .slice(0, limit)
    .map((x) => x.b);
}

/** 因排除域名而不会参与全量扫描的域名数量（仅统计有未忽略书签的域名）。 */
export function countExcludedHosts(index: BookmarkIndex, meta: MetaMap, excludedHosts: string[] | undefined): number {
  const hosts = new Set<string>();
  for (const b of index.bookmarks) {
    if (meta[b.urlKey]?.ignored) continue;
    const host = hostOf(b.url);
    if (host && isHostExcluded(host, excludedHosts)) hosts.add(host);
  }
  return hosts.size;
}

/** 手动「其实能用」写入的 ok 没有 HTTP code，用于与真实扫描的 ok 区分。 */
export function isManualUsableCheck(check: CheckResult | undefined): boolean {
  return check?.status === 'ok' && check.code === undefined;
}

/** 从勾选集合去掉一条（跳出去核对过的条目）；不在集合中时原样返回，避免无意义重渲染。 */
export function deselectId(selected: Set<string>, id: string): Set<string> {
  if (!selected.has(id)) return selected;
  const next = new Set(selected);
  next.delete(id);
  return next;
}
