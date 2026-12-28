import type { BookmarkIndex, FlatBookmark, MetaMap } from './types';
import { hostOf } from './url';
import { isUnclassified } from './tree';
import { isPinyinQuery, pinyinInitials } from './pinyin';

export interface SearchQuery {
  text: string;
  site?: string;
  folder?: string;
  tag?: string;
  is?: 'dead' | 'dup' | 'untagged';
}

export function parseQuery(input: string): SearchQuery {
  const q: SearchQuery = { text: '' };
  const rest: string[] = [];
  for (const part of input.trim().split(/\s+/).filter(Boolean)) {
    if (part.startsWith('site:')) q.site = part.slice(5).toLowerCase();
    else if (part.startsWith('folder:')) q.folder = part.slice(7);
    else if (part.startsWith('tag:')) q.tag = part.slice(4);
    else if (part.startsWith('is:')) {
      const v = part.slice(3);
      if (v === 'dead' || v === 'dup' || v === 'untagged') q.is = v;
    } else rest.push(part);
  }
  q.text = rest.join(' ');
  return q;
}

function fuzzyMatchLower(text: string, needle: string): boolean {
  if (!needle) return true;
  let i = 0;
  for (const ch of text) {
    if (ch === needle[i]) i++;
    if (i === needle.length) return true;
  }
  return i === needle.length;
}

export function fuzzyMatch(text: string, needle: string): boolean {
  return fuzzyMatchLower(text.toLowerCase(), needle.toLowerCase());
}

/** 纯字母查询（≥2 位）可匹配标题拼音首字母 / 英文缩写子序列，如 bzsqzl → 包子书签整理。 */
export function pinyinMatch(title: string, needle: string): boolean {
  if (!isPinyinQuery(needle)) return false;
  return fuzzyMatchLower(pinyinInitials(title), needle);
}

function dupKeys(index: BookmarkIndex): Set<string> {
  const seen = new Set<string>();
  const dups = new Set<string>();
  for (const b of index.bookmarks) {
    if (!b.urlKey) continue;
    if (seen.has(b.urlKey)) dups.add(b.urlKey);
    else seen.add(b.urlKey);
  }
  return dups;
}

function matchWith(q: SearchQuery, b: FlatBookmark, meta: MetaMap, dups: Set<string> | undefined, needle: string): boolean {
  const m = meta[b.urlKey];
  if (q.site) {
    const host = hostOf(b.url);
    if (!(host === q.site || host.endsWith(`.${q.site}`))) return false;
  }
  if (q.folder && !b.folderPath.includes(q.folder)) return false;
  if (q.tag && !(m?.tags ?? []).includes(q.tag)) return false;
  if (q.is && m?.ignored) return false;
  if (q.is === 'dead' && m?.check?.status !== 'dead') return false;
  if (q.is === 'untagged' && !isUnclassified(b, meta)) return false;
  if (q.is === 'dup' && (!dups || !dups.has(b.urlKey))) return false;
  if (q.text) {
    const title = b.title.toLowerCase();
    const hay = `${title} ${b.url.toLowerCase()} ${b.folderPath.toLowerCase()}`;
    if (!hay.includes(needle) && !fuzzyMatchLower(title, needle) && !pinyinMatch(b.title, needle)) return false;
  }
  return true;
}

export function matchBookmark(
  q: SearchQuery,
  b: FlatBookmark,
  meta: MetaMap,
  dups?: Set<string>,
  needle = q.text.toLowerCase(),
): boolean {
  return matchWith(q, b, meta, dups, needle);
}

export const SEARCH_INDEX_THRESHOLD = 5_000;

/** ≥5k 书签时用字符倒排索引缩小文本候选；不含标点等可跳过约束，最终仍由 matchBookmark 校验。 */
const INDEXED_CHAR = /[a-z0-9\u3400-\u9fff\uf900-\ufaff]/;
const postingsCache = new WeakMap<BookmarkIndex, Map<string, number[]>>();

function buildPostings(index: BookmarkIndex): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (let i = 0; i < index.bookmarks.length; i++) {
    const b = index.bookmarks[i];
    const title = b.title.toLowerCase();
    const hay = `${title} ${b.url.toLowerCase()} ${b.folderPath.toLowerCase()}`;
    const chars = new Set<string>();
    for (const ch of hay) if (INDEXED_CHAR.test(ch)) chars.add(ch);
    for (const ch of pinyinInitials(b.title)) chars.add(ch);
    for (const ch of chars) {
      const list = map.get(ch);
      if (list) list.push(i);
      else map.set(ch, [i]);
    }
  }
  return map;
}

function getPostings(index: BookmarkIndex): Map<string, number[]> {
  let map = postingsCache.get(index);
  if (!map) {
    map = buildPostings(index);
    postingsCache.set(index, map);
  }
  return map;
}

function intersectSorted(a: number[], b: number[]): number[] {
  const out: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push(a[i]);
      i++;
      j++;
    } else if (a[i] < b[j]) i++;
    else j++;
  }
  return out;
}

function candidatePositions(postings: Map<string, number[]>, needle: string): number[] | null {
  const chars = new Set<string>();
  for (const ch of needle) if (INDEXED_CHAR.test(ch)) chars.add(ch);
  if (chars.size === 0) return null;
  const lists: number[][] = [];
  for (const ch of chars) {
    const list = postings.get(ch);
    if (!list) return [];
    lists.push(list);
  }
  lists.sort((x, y) => x.length - y.length);
  let acc = lists[0];
  for (let k = 1; k < lists.length && acc.length > 0; k++) acc = intersectSorted(acc, lists[k]);
  return acc;
}

/** site: 查询按 host 预分组缓存，避免每次查询对每条书签重新解析 URL。 */
const hostCache = new WeakMap<BookmarkIndex, Map<string, number[]>>();

function getHostMap(index: BookmarkIndex): Map<string, number[]> {
  let map = hostCache.get(index);
  if (!map) {
    map = new Map<string, number[]>();
    for (let i = 0; i < index.bookmarks.length; i++) {
      const host = hostOf(index.bookmarks[i].url);
      const list = map.get(host);
      if (list) list.push(i);
      else map.set(host, [i]);
    }
    hostCache.set(index, map);
  }
  return map;
}

function siteCandidates(index: BookmarkIndex, site: string): number[] {
  const map = getHostMap(index);
  const out: number[] = [];
  for (const [host, positions] of map) {
    if (host === site || host.endsWith(`.${site}`)) {
      for (const p of positions) out.push(p);
    }
  }
  out.sort((a, b) => a - b);
  return out;
}

export function filterBookmarks(index: BookmarkIndex, q: SearchQuery, meta: MetaMap): FlatBookmark[] {
  const dups = q.is === 'dup' ? dupKeys(index) : undefined;
  const needle = q.text.toLowerCase();
  if (q.site && !needle) {
    return siteCandidates(index, q.site)
      .map((i) => index.bookmarks[i])
      .filter((b) => matchBookmark(q, b, meta, dups, needle));
  }
  if (needle && index.bookmarks.length >= SEARCH_INDEX_THRESHOLD) {
    const candidates = candidatePositions(getPostings(index), needle);
    if (candidates) {
      const out: FlatBookmark[] = [];
      for (const i of candidates) {
        const b = index.bookmarks[i];
        if (matchBookmark(q, b, meta, dups, needle)) out.push(b);
      }
      return out;
    }
  }
  return index.bookmarks.filter((b) => matchBookmark(q, b, meta, dups, needle));
}
