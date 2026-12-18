import type { BookmarkIndex, MetaMap, TreeNode } from './types';
import { urlKey } from './url';

export interface ParsedNode {
  title: string;
  url?: string;
  children?: ParsedNode[];
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function serializeBookmarksHtml(index: BookmarkIndex): string {
  const childrenByFolder = new Map<string, BookmarkIndex['bookmarks']>();
  for (const b of index.bookmarks) {
    const list = childrenByFolder.get(b.folderId) ?? [];
    list.push(b);
    childrenByFolder.set(b.folderId, list);
  }
  const foldersByParent = new Map<string, BookmarkIndex['folders']>();
  for (const f of index.folders) {
    const list = foldersByParent.get(f.parentId) ?? [];
    list.push(f);
    foldersByParent.set(f.parentId, list);
  }
  const renderFolder = (folderId: string, indent: string): string => {
    const lines: string[] = [];
    for (const f of foldersByParent.get(folderId) ?? []) {
      lines.push(`${indent}<DT><H3>${escapeHtml(f.title)}</H3>`);
      lines.push(`${indent}<DL><p>`);
      lines.push(renderFolder(f.id, indent + '    '));
      lines.push(`${indent}</DL><p>`);
    }
    for (const b of childrenByFolder.get(folderId) ?? []) {
      lines.push(`${indent}<DT><A HREF="${escapeHtml(b.url)}">${escapeHtml(b.title)}</A>`);
    }
    return lines.join('\n');
  };
  const roots = index.folders.filter((f) => f.depth === 0);
  const body = roots
    .map((root) => {
      const lines = [`<DT><H3>${escapeHtml(root.title)}</H3>`, '<DL><p>', renderFolder(root.id, '    '), '</DL><p>'];
      return lines.join('\n');
    })
    .join('\n');
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
${body}
</DL><p>`;
}

function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z-]+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) attrs[m[1].toLowerCase()] = m[2];
  return attrs;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

export function parseBookmarksHtml(html: string): ParsedNode[] {
  const roots: ParsedNode[] = [];
  const stack: ParsedNode[] = [];
  for (const rawLine of html.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^<DL><p>/i.test(line)) {
      // container opening; current stack top is the folder we're inside
      continue;
    }
    if (/^<\/DL>/i.test(line)) {
      stack.pop();
      continue;
    }
    const h3 = line.match(/<H3[^>]*>([\s\S]*?)<\/H3>/i);
    if (h3) {
      const node: ParsedNode = { title: decodeEntities(h3[1].trim()), children: [] };
      const parent = stack[stack.length - 1];
      if (parent) parent.children!.push(node);
      else roots.push(node);
      stack.push(node);
      continue;
    }
    const a = line.match(/<A\s([^>]*)>([\s\S]*?)<\/A>/i);
    if (a) {
      const attrs = parseAttrs(a[1]);
      if (!attrs.href) continue;
      const node: ParsedNode = { title: decodeEntities(a[2].trim()), url: attrs.href };
      const parent = stack[stack.length - 1];
      if (parent) parent.children!.push(node);
      else roots.push(node);
    }
  }
  return roots;
}

export function countNodes(nodes: ParsedNode[]): number {
  let n = 0;
  for (const node of nodes) {
    if (node.url) n++;
    else if (node.children) n += countNodes(node.children);
  }
  return n;
}

export interface ImportPreview {
  total: number;
  existing: number;
  newCount: number;
}

export function previewImport(nodes: ParsedNode[], index: BookmarkIndex): ImportPreview {
  const existingKeys = new Set(index.bookmarks.map((b) => b.urlKey).filter(Boolean));
  let total = 0;
  let existing = 0;
  const walk = (list: ParsedNode[]): void => {
    for (const node of list) {
      if (node.url) {
        total++;
        const key = urlKey(node.url);
        if (key && existingKeys.has(key)) existing++;
      } else if (node.children) walk(node.children);
    }
  };
  walk(nodes);
  return { total, existing, newCount: total - existing };
}

export function exportJson(index: BookmarkIndex, meta: MetaMap): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      bookmarks: index.bookmarks.map((b) => ({ title: b.title, url: b.url, folderPath: b.folderPath })),
      meta,
    },
    null,
    2,
  );
}

export function treeNodesFromIndex(): TreeNode[] {
  return [];
}
