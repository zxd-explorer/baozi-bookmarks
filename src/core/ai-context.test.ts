import { describe, expect, it } from 'vitest';
import { flattenTree } from './tree';
import { buildAiContextJson, buildAiContextMarkdown, collectAiContext } from './ai-context';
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
              { id: '100', title: 'GitHub', url: 'https://github.com/user/repo?utm_source=x&tab=readme', parentId: '10' },
              { id: '101', title: 'GH', url: 'https://www.github.com/user/repo/?utm_source=y&tab=readme', parentId: '10' },
              { id: '102', title: '内网', url: 'http://192.168.1.2/admin', parentId: '10' },
              { id: '103', title: '带密码', url: 'https://user:pass@example.com/a', parentId: '10' },
            ],
          },
          { id: '110', title: '根级', url: 'https://example.org/loose', parentId: '1' },
        ],
      },
    ],
  },
];

describe('ai context pack', () => {
  const index = flattenTree(tree);
  const meta = {
    'github.com/user/repo?tab=readme': { tags: ['代码', '工具'], note: '常用仓库' },
    'example.com/a': { tags: ['私有'] },
    'example.org/loose': { ignored: true },
  };

  it('collects deduped items and skips private/ignored bookmarks', () => {
    const pack = collectAiContext(index, meta, 1_700_000_000_000);
    expect(pack.totalBookmarks).toBe(5);
    expect(pack.items.map((i) => i.title)).toEqual(['GitHub']);
    expect(pack.items[0].url).toBe('https://github.com/user/repo?tab=readme');
    expect(pack.items[0].tags).toEqual(['代码', '工具']);
    expect(pack.collapsedDuplicates).toBe(1);
    expect(pack.skippedPrivate).toBe(2);
    expect(pack.skippedIgnored).toBe(1);
    expect(pack.topTags).toEqual([
      { name: '代码', count: 1 },
      { name: '工具', count: 1 },
    ]);
  });

  it('keeps private urls and ignored items out of markdown and json', () => {
    const md = buildAiContextMarkdown(index, meta, 1_700_000_000_000);
    expect(md).toContain('## 摘要');
    expect(md).toContain('### 书签栏/开发');
    expect(md).toContain('GitHub — https://github.com/user/repo?tab=readme');
    expect(md).toContain('常用标签');
    expect(md).not.toContain('utm_source');
    expect(md).not.toContain('192.168.1.2');
    expect(md).not.toContain('user:pass');
    expect(md).not.toContain('example.org/loose');

    const data = JSON.parse(buildAiContextJson(index, meta, 1_700_000_000_000)) as {
      format: string;
      version: number;
      generatedAt: string;
      summary: { exportedBookmarks: number; skippedPrivate: number; skippedIgnored: number; collapsedDuplicates: number };
      bookmarks: { title: string; url: string; tags: string[]; note?: string }[];
    };
    expect(data.format).toBe('baozi-ai-context');
    expect(data.version).toBe(1);
    expect(data.generatedAt).toBe('2023-11-14T22:13:20.000Z');
    expect(data.summary.exportedBookmarks).toBe(1);
    expect(data.summary.skippedPrivate).toBe(2);
    expect(data.summary.skippedIgnored).toBe(1);
    expect(data.summary.collapsedDuplicates).toBe(1);
    expect(data.bookmarks[0]).toMatchObject({ title: 'GitHub', tags: ['代码', '工具'], note: '常用仓库' });
  });

  it('keeps longest duplicate title and merges tags', () => {
    const tree2: TreeNode[] = [
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            title: '书签栏',
            children: [
              { id: 'a', title: 'A', url: 'https://example.com/p?utm_source=1', parentId: '1' },
              { id: 'b', title: 'A 更长的标题', url: 'https://example.com/p', parentId: '1' },
            ],
          },
        ],
      },
    ];
    const idx = flattenTree(tree2);
    const pack = collectAiContext(idx, { 'example.com/p': { tags: ['x'] } }, 1);
    expect(pack.items).toHaveLength(1);
    expect(pack.items[0].title).toBe('A 更长的标题');
  });
});
