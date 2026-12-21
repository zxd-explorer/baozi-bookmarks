import type { BookmarkIndex, FlatBookmark, MetaMap } from './types';
import { hostOf } from './url';
import { isUnclassified } from './tree';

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
    if (!hay.includes(needle) && !fuzzyMatchLower(title, needle)) return false;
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

export function filterBookmarks(index: BookmarkIndex, q: SearchQuery, meta: MetaMap): FlatBookmark[] {
  // shortcut: linear filter, upgrade to inverted index if bookmarks > 20k
  const dups = q.is === 'dup' ? dupKeys(index) : undefined;
  const needle = q.text.toLowerCase();
  return index.bookmarks.filter((b) => matchBookmark(q, b, meta, dups, needle));
}
