import { describe, expect, it } from 'vitest';
import { classifyHttp, reasonForHttp, reasonForError, reasonLabel } from './scanner/classify';
import { displayTitle, bookmarksInFolder, groupByFolder, matchesStatusFilter, type BookmarkStatusFilter } from './bookmarks-view';
import { buildOrganizePrompt, countTaxonomy, flattenTaxonomyPaths, parseTaxonomy } from './organize';
import { flattenTree } from './tree';
import type { TreeNode } from './types';

const tree: TreeNode[] = [
  {
    id: '0',
    title: '',
    children: [
      {
        id: '1',
        title: '书签栏',
        parentId: '0',
        children: [
          {
            id: '10',
            title: '开发',
            parentId: '1',
            children: [
              { id: '100', title: 'GitHub', url: 'https://github.com/a', parentId: '10' },
              { id: '101', title: 'Docs', url: 'https://example.com/docs?token=1', parentId: '10' },
            ],
          },
          { id: '110', title: 'Loose', url: 'https://loose.example.com', parentId: '1' },
        ],
      },
    ],
  },
];

describe('scanner reasons', () => {
  it('maps http status to reason codes', () => {
    expect(classifyHttp(404)).toBe('dead');
    expect(reasonForHttp(404)).toBe('not_found');
    expect(reasonForHttp(410)).toBe('gone');
    expect(reasonForHttp(401)).toBe('login');
    expect(reasonForHttp(403)).toBe('forbidden');
    expect(reasonForHttp(429)).toBe('rate_limit');
    expect(reasonForHttp(503)).toBe('server_error');
    expect(reasonLabel('timeout')).toBe('超时');
    expect(reasonLabel('nope')).toBe('其他原因');
  });

  it('maps network errors', () => {
    expect(reasonForError({ name: 'AbortError' })).toBe('timeout');
    expect(reasonForError({ message: 'net::ERR_CERT_AUTHORITY_INVALID' })).toBe('cert');
    expect(reasonForError({ message: 'net::ERR_NAME_NOT_RESOLVED' })).toBe('dns');
  });
});

describe('bookmarks view', () => {
  const index = flattenTree(tree);

  it('renders display modes', () => {
    const b = index.bookmarksById.get('100')!;
    expect(displayTitle(b, 'title')).toBe('GitHub');
    expect(displayTitle(b, 'title_domain')).toBe('GitHub · github.com');
    const withQuery = index.bookmarksById.get('101')!;
    expect(displayTitle(withQuery, 'title_url')).toBe('Docs · https://example.com/docs');
  });

  it('matches status filters with stable codes', () => {
    const meta = {
      'github.com/a': { check: { status: 'dead' as const, checkedAt: 1 } },
      'example.com/docs?token=1': { check: { status: 'ok' as const, checkedAt: 1 } },
      'loose.example.com': { check: { status: 'needs-review' as const, checkedAt: 1 } },
    };
    const dups = new Set(['example.com/docs?token=1']);
    const [gh, docs, loose] = index.bookmarks;
    const has = (f: BookmarkStatusFilter, b: typeof gh) => matchesStatusFilter(f, b, meta, dups);
    expect(has('all', gh)).toBe(true);
    expect(has('dead', gh)).toBe(true);
    expect(has('dead', docs)).toBe(false);
    expect(has('ok', docs)).toBe(true);
    expect(has('review', loose)).toBe(true);
    expect(has('dup', docs)).toBe(true);
    expect(has('dup', gh)).toBe(false);
    expect(has('unscanned', gh)).toBe(false);
    const rootBookmark = { ...gh, folderDepth: 0 };
    expect(matchesStatusFilter('untagged', rootBookmark, meta, dups)).toBe(true);
    expect(matchesStatusFilter('untagged', rootBookmark, { ...meta, 'github.com/a': { ...meta['github.com/a'], ignored: true } }, dups)).toBe(false);
  });

  it('groups and filters by folder', () => {
    expect(bookmarksInFolder(index, null).length).toBe(3);
    expect(bookmarksInFolder(index, '10').length).toBe(2);
    expect(bookmarksInFolder(index, '1').length).toBe(3);
    const groups = groupByFolder(index);
    expect(groups.find((g) => g.folderId === '10')?.bookmarks.length).toBe(2);
  });
});

describe('organize taxonomy', () => {
  it('parses ai taxonomy and filters unknown ids', () => {
    const nodes = parseTaxonomy(
      '```json\n{"folders":[{"name":"编程","children":[{"name":"前端","bookmarkIds":["100"]}],"bookmarkIds":["101"]},{"name":"其他","bookmarkIds":["bad-id"]}]}\n```',
      new Set(['100', '101']),
    );
    expect(nodes.length).toBe(2);
    expect(countTaxonomy(nodes)).toEqual({ folders: 3, bookmarks: 2 });
    const paths = flattenTaxonomyPaths(nodes);
    expect(paths[0]).toEqual({ path: '编程', bookmarkIds: ['101'] });
    expect(paths[1]).toEqual({ path: '编程/前端', bookmarkIds: ['100'] });
  });

  it('rejects garbage', () => {
    expect(parseTaxonomy('not json', new Set(['1']))).toEqual([]);
    expect(buildOrganizePrompt([])).toContain('书签格式');
  });

  it('organize prompt respects privacy flag', () => {
    const bm = { id: '1', parentId: '10', title: 'T', url: 'https://example.com/a?secret=1', urlKey: 'k', folderId: '10', folderPath: '开发', folderDepth: 1 };
    expect(buildOrganizePrompt([bm])).not.toContain('secret=1');
    expect(buildOrganizePrompt([bm], false)).toContain('secret=1');
  });

  it('respects requested depth in prompt and parser', () => {
    const bm = { id: '1', parentId: '10', title: 'T', url: 'https://example.com/a', urlKey: 'k', folderId: '10', folderPath: '开发', folderDepth: 1 };
    expect(buildOrganizePrompt([bm], true, 2)).toContain('最多 2 层');
    expect(buildOrganizePrompt([bm], true, 9)).toContain('最多 3 层');
    const raw = '{"folders":[{"name":"编程","children":[{"name":"前端","children":[{"name":"JS","bookmarkIds":["1"]}],"bookmarkIds":[]}],"bookmarkIds":["2"]}]}';
    const flat = parseTaxonomy(raw, new Set(['1', '2']), 1);
    expect(flat[0].children).toEqual([]);
    expect(flat[0].bookmarkIds).toEqual(['2']);
    const two = parseTaxonomy(raw, new Set(['1', '2']), 2);
    expect(two[0].children[0].name).toBe('前端');
    expect(two[0].children[0].children).toEqual([]);
    const three = parseTaxonomy(raw, new Set(['1', '2']), 3);
    expect(three[0].children[0].children[0].name).toBe('JS');
  });
});

import { canonicalFolderName, planFolderMerges } from './similar-folders';
import { tagColorClass, tagColorIndex } from './tags';
import { serializeBookmarkListHtml } from './importexport';

describe('similar folders and tag colors', () => {
  it('detects synonym sibling folders', () => {
    const t: TreeNode[] = [
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            title: '书签栏',
            parentId: '0',
            children: [
              { id: 'a', title: '开发', parentId: '1', children: [] },
              { id: 'b', title: 'Dev', parentId: '1', children: [] },
              { id: 'c', title: '编程', parentId: '1', children: [] },
              { id: 'd', title: '设计', parentId: '1', children: [] },
            ],
          },
        ],
      },
    ];
    const index = flattenTree(t);
    const groups = planFolderMerges(index);
    expect(groups.length).toBe(1);
    expect(groups[0].folders.length).toBe(3);
    expect(canonicalFolderName('Dev')).toBe('开发');
  });

  it('tag colors are deterministic and in range', () => {
    const a = tagColorIndex('开发');
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(8);
    expect(tagColorIndex('开发')).toBe(a);
    expect(tagColorClass('开发')).toBe(`tag-c${a}`);
  });

  it('serializes a bookmark list to html', () => {
    const html = serializeBookmarkListHtml([{ title: 'A & B', url: 'https://example.com/?a=1&b=2' }]);
    expect(html).toContain('A &amp; B');
    expect(html).toContain('https://example.com/?a=1&amp;b=2');
  });
});

import { reasonHint } from './scanner/classify';
import { keepReason } from './changes';

describe('human copy helpers', () => {
  it('gives hints for reasons', () => {
    expect(reasonHint('not_found')).toContain('已删除');
    expect(reasonHint('login')).toContain('其实能用');
    expect(reasonHint('unknown')).toBe('');
  });

  it('explains why to keep one duplicate', () => {
    expect(keepReason(['https://www.example.com/a?utm_source=x', 'https://example.com/a'], [1, 2], [0, 0])).toContain('跟踪参数');
    expect(keepReason(['https://example.com/a', 'https://example.com/a/'], [1, 2], [0, 0])).toContain('斜杠');
    expect(keepReason(['https://a.com/', 'https://a.com/'], [1, 2], [5, 0])).toContain('访问');
  });
});
