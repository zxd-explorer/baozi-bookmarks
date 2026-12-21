import { aiEligible, aiSafeUrl, extractJson, redactUrl } from './ai/providers';
import type { FlatBookmark } from './types';

export interface TaxonomyNode {
  name: string;
  children: TaxonomyNode[];
  bookmarkIds: string[];
}

export function buildOrganizePrompt(bookmarks: FlatBookmark[], privacy = true, depth = 3): string {
  const maxDepth = Math.min(3, Math.max(1, Math.trunc(depth) || 1));
  const lines = aiEligible(bookmarks)
    .slice(0, 300)
    .map((b) => `${b.id} | ${b.title} | ${aiSafeUrl(b.url, privacy) ?? redactUrl(b.url)} | ${b.folderPath}`)
    .join('\n');
  return [
    '你是一个书签整理助手。请把下面的书签按主题重新整理成清晰的分类体系。',
    `要求：一级分类最多 6 个，最多 ${maxDepth} 层，总分类数不超过 30 个；每个书签最多分到一个分类；分类名用中文或通用英文术语，不要写整句话。`,
    '只输出 JSON：{"folders":[{"name":"编程","children":[{"name":"前端","children":[],"bookmarkIds":["id1"]}],"bookmarkIds":[]}]}，不要输出其他内容。',
    '书签格式：id | 标题 | 网址 | 所在目录',
    '',
    lines,
  ].join('\n');
}

function normalizeName(name: string): string {
  return name.trim().slice(0, 30);
}

export function parseTaxonomy(text: string, allowedIds: Set<string>, maxDepth = 3): TaxonomyNode[] {
  const depthLimit = Math.min(3, Math.max(1, Math.trunc(maxDepth) || 1));
  const raw = extractJson(text, '{', '}');
  if (!raw) return [];
  try {
    const obj = JSON.parse(raw) as {
      folders?: { name?: unknown; children?: unknown; bookmarkIds?: unknown }[];
    };
    if (!Array.isArray(obj.folders)) return [];
    const seen = new Set<string>();
    const parseNode = (node: { name?: unknown; children?: unknown; bookmarkIds?: unknown }, depth: number): TaxonomyNode | null => {
      if (typeof node.name !== 'string') return null;
      const name = normalizeName(node.name);
      if (!name || depth > depthLimit) return null;
      const ids = Array.isArray(node.bookmarkIds)
        ? node.bookmarkIds.filter((id): id is string => typeof id === 'string' && allowedIds.has(id) && !seen.has(id))
        : [];
      for (const id of ids) seen.add(id);
      const children = Array.isArray(node.children)
        ? node.children
            .map((c) => parseNode(c as { name?: unknown; children?: unknown; bookmarkIds?: unknown }, depth + 1))
            .filter((c): c is TaxonomyNode => c !== null)
        : [];
      return { name, children, bookmarkIds: ids };
    };
    const roots = obj.folders
      .map((f) => parseNode(f, 1))
      .filter((f): f is TaxonomyNode => f !== null);
    if (roots.length > 6) return roots.slice(0, 6);
    return roots;
  } catch {
    return [];
  }
}

export function countTaxonomy(nodes: TaxonomyNode[]): { folders: number; bookmarks: number } {
  let folders = 0;
  let bookmarks = 0;
  const walk = (list: TaxonomyNode[]): void => {
    for (const n of list) {
      folders++;
      bookmarks += n.bookmarkIds.length;
      walk(n.children);
    }
  };
  walk(nodes);
  return { folders, bookmarks };
}

export function flattenTaxonomyPaths(nodes: TaxonomyNode[], parent = ''): { path: string; bookmarkIds: string[] }[] {
  const out: { path: string; bookmarkIds: string[] }[] = [];
  for (const n of nodes) {
    const path = parent ? `${parent}/${n.name}` : n.name;
    if (n.bookmarkIds.length > 0) out.push({ path, bookmarkIds: n.bookmarkIds });
    out.push(...flattenTaxonomyPaths(n.children, path));
  }
  return out;
}
