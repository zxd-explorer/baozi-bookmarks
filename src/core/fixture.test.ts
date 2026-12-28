import { describe, expect, it } from 'vitest';
// @ts-ignore vitest runs in Node; app tsconfig has no Node types
import fs from 'node:fs';
import { parseBookmarksHtml, previewImport, serializeBookmarksHtml, type ParsedNode } from './importexport';
import type { TreeNode } from './types';
import { flattenTree } from './tree';
import { groupDuplicates, countDuplicateExtras } from './dedupe';
import { planUrlCleanup } from './url-clean';
import { findEmptyFolders } from './folder';
import { hasCredentials, isIntranet, parseHttpUrl, urlKey } from './url';

const HTML = fs.readFileSync('fixtures/bookmarks-export.html', 'utf8');

function toTree(nodes: ParsedNode[], prefix = ''): TreeNode[] {
  return nodes.map((node, i) => {
    const id = prefix ? `${prefix}-${i}` : `n-${i}`;
    if (node.children) return { id, title: node.title, children: toTree(node.children, id) };
    return { id, title: node.title, url: node.url, dateAdded: i };
  });
}

describe('acceptance fixture (fixtures/bookmarks-export.html)', () => {
  const nodes = parseBookmarksHtml(HTML);
  const tree = [{ id: '0', title: '', children: toTree(nodes) }];
  const index = flattenTree(tree);
  const urls = index.bookmarks.map((b) => b.url);

  it('parses the Netscape export into folders and bookmarks', () => {
    expect(index.bookmarks.length).toBeGreaterThan(0);
    expect(index.folders.length).toBeGreaterThan(0);
    // 导出按树顺序，往返保持目录/书签的交错顺序与内容
    expect(parseBookmarksHtml(serializeBookmarksHtml(tree))).toEqual(nodes);
  });

  it('covers duplicate, deep, empty folder, dirty url and dead cases', () => {
    expect(countDuplicateExtras(index)).toBeGreaterThan(0);
    expect(groupDuplicates(index).some((g) => g.key === urlKey('https://github.com/a'))).toBe(true);
    expect(findEmptyFolders(index).some((f) => f.title === '空文件夹')).toBe(true);
    expect(planUrlCleanup(index).some((i) => i.bookmark.url.includes('utm_source=news'))).toBe(true);
    expect(Math.max(...index.folders.map((f) => f.depth))).toBeGreaterThanOrEqual(3);
  });

  it('classifies intranet, credentials, polluted and non-http urls', () => {
    expect(urls.filter((u) => isIntranet(u))).toHaveLength(4);
    expect(urls.filter((u) => hasCredentials(u))).toHaveLength(1);
    expect(urls.filter((u) => !parseHttpUrl(u))).toHaveLength(2);
    expect(new Set(index.bookmarks.map((b) => urlKey(b.url))).size).toBeLessThan(index.bookmarks.length);
  });

  it('previews an import of the same export as fully existing', () => {
    const preview = previewImport(nodes, index);
    const httpCount = urls.filter((u) => parseHttpUrl(u)).length;
    expect(preview.total).toBe(httpCount);
    expect(preview.existing).toBe(httpCount);
    expect(preview.newCount).toBe(0);
  });
});
