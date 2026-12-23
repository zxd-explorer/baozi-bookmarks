import type { BookmarkIndex, MetaMap } from './types';
import { parseHttpUrl, urlKey } from './url';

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
  const rootBookmarks = index.bookmarks
    .filter((b) => b.folderDepth === -1)
    .map((b) => `<DT><A HREF="${escapeHtml(b.url)}">${escapeHtml(b.title)}</A>`);
  const body = [
    ...roots.map((root) => {
      const lines = [`<DT><H3>${escapeHtml(root.title)}</H3>`, '<DL><p>', renderFolder(root.id, '    '), '</DL><p>'];
      return lines.join('\n');
    }),
    ...rootBookmarks,
  ].join('\n');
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
  // 支持双引号/单引号/无引号属性，以及属性间多余空白
  const re = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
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
  // 按标签逐个扫描而不是按行：支持单行多个 <DT>/<A>、跨行标签和单引号属性
  const tokenRe =
    /<DL\b[^>]*>|<\/DL\s*>|<H3\b[^>]*>([\s\S]*?)<\/H3\s*>|<A\b((?:"[^"]*"|'[^']*'|[^>])*)>([\s\S]*?)<\/A\s*>/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(html))) {
    const token = match[0];
    if (/^<\/DL/i.test(token)) {
      stack.pop();
      continue;
    }
    if (/^<DL\b/i.test(token)) continue;
    if (match[1] !== undefined) {
      const node: ParsedNode = { title: decodeEntities(match[1].trim()), children: [] };
      const parent = stack[stack.length - 1];
      if (parent) parent.children!.push(node);
      else roots.push(node);
      stack.push(node);
      continue;
    }
    if (match[2] !== undefined) {
      const attrs = parseAttrs(match[2]);
      if (!attrs.href) continue;
      const node: ParsedNode = {
        title: decodeEntities(match[3].trim()),
        url: decodeEntities(attrs.href),
      };
      const parent = stack[stack.length - 1];
      if (parent) parent.children!.push(node);
      else roots.push(node);
    }
  }
  return roots;
}

export interface ImportPreview {
  total: number;
  existing: number;
  newCount: number;
}

export function previewImport(nodes: ParsedNode[], index: BookmarkIndex): ImportPreview {
  const seen = new Set(index.bookmarks.map((b) => b.urlKey).filter(Boolean));
  let total = 0;
  let existing = 0;
  const walk = (list: ParsedNode[]): void => {
    for (const node of list) {
      if (node.url) {
        if (!parseHttpUrl(node.url)) continue;
        total++;
        const key = urlKey(node.url);
        if (key && seen.has(key)) existing++;
        else if (key) seen.add(key);
      } else if (node.children) walk(node.children);
    }
  };
  walk(nodes);
  return { total, existing, newCount: total - existing };
}

export function checksum(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

export function serializeBookmarkListHtml(items: { title: string; url: string }[]): string {
  const lines = items.map((b) => `<DT><A HREF="${escapeHtml(b.url)}">${escapeHtml(b.title || b.url)}</A>`);
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n${lines.join('\n')}\n</DL><p>`;
}

export function exportJson(index: BookmarkIndex, meta: MetaMap): string {
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    bookmarks: index.bookmarks.map((b) => ({ title: b.title, url: b.url, folderPath: b.folderPath })),
    meta,
  };
  const body = JSON.stringify(payload);
  return JSON.stringify({ ...payload, checksum: checksum(body) }, null, 2);
}

