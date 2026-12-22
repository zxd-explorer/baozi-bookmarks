import { describe, expect, it } from 'vitest';
import { flattenTree } from './tree';
import { buildShareText, collectShareItems, decodeShareCode, decodeShareInput, encodeShareCode, parseShareText, type ShareItem } from './share-code';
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
          { id: '100', title: 'GitHub', url: 'https://github.com/user/repo?utm_source=x&tab=readme', parentId: '1' },
          { id: '101', title: 'GH', url: 'https://www.github.com/user/repo/?utm_source=y&tab=readme', parentId: '1' },
          { id: '102', title: '内网', url: 'http://192.168.1.2/admin', parentId: '1' },
          { id: '103', title: '带密码', url: 'https://user:pass@example.com/a', parentId: '1' },
          { id: '104', title: '忽略', url: 'https://ignored.example.com/x', parentId: '1' },
        ],
      },
    ],
  },
];

describe('collectShareItems', () => {
  const index = flattenTree(tree);
  const meta = {
    'github.com/user/repo?tab=readme': { tags: ['代码', '工具'] },
    'github.com/user/repo?tab=readme#': { tags: ['工具'] },
    'ignored.example.com/x': { ignored: true },
  };

  it('skips intranet, credentials and ignored, strips tracking and merges duplicates', () => {
    const res = collectShareItems(index, meta);
    expect(res.skippedPrivate).toBe(2);
    expect(res.skippedIgnored).toBe(1);
    expect(res.collapsedDuplicates).toBe(1);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].url).toBe('https://github.com/user/repo?tab=readme');
    expect(res.items[0].title).toBe('GitHub');
    expect(res.items[0].tags.sort()).toEqual(['代码', '工具']);
  });
});

describe('share code roundtrip', () => {
  const items: ShareItem[] = [
    { title: '中文标题 🍞 emoji', url: 'https://example.com/a?b=1', tags: ['标签一', 'tag2'] },
    { title: '', url: 'https://example.org/', tags: [] },
  ];

  it('encodes with BZ1- prefix and decodes back identically', async () => {
    const code = await encodeShareCode(items);
    expect(code.startsWith('BZ1-z')).toBe(true);
    const decoded = await decodeShareCode(code);
    expect(decoded).toEqual(items);
  });

  it('keeps 100 items compact (a few KB)', async () => {
    const many: ShareItem[] = Array.from({ length: 100 }, (_, i) => ({
      title: `示例书签 ${i}`,
      url: `https://example.com/path/${i}?id=${i}`,
      tags: ['示例'],
    }));
    const code = await encodeShareCode(many);
    expect(code.length).toBeLessThan(8000);
    expect(await decodeShareCode(code)).toEqual(many);
  });

  it('rejects malformed codes', async () => {
    await expect(decodeShareCode('not-a-code')).rejects.toThrow();
    await expect(decodeShareCode('BZ1-xabc')).rejects.toThrow();
    await expect(decodeShareCode('BZ1-z!!!')).rejects.toThrow();
    await expect(decodeShareCode('BZ1-rabc')).rejects.toThrow();
    await expect(decodeShareCode('BZ1-z')).rejects.toThrow();
  });

  it('drops non-http(s) urls from a valid payload', async () => {
    const raw = JSON.stringify({ v: 1, t: [['bad', 'javascript:alert(1)'], ['ok', 'https://ok.example/']] });
    const bytes = new TextEncoder().encode(raw);
    const bin = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
    const code = 'BZ1-r' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const decoded = await decodeShareCode(code);
    expect(decoded).toEqual([{ title: 'ok', url: 'https://ok.example/', tags: [] }]);
  });
});

describe('share scope and text list', () => {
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
              id: 'f1',
              title: '开发',
              parentId: '1',
              children: [
                { id: 'b1', title: 'React', url: 'https://react.dev/', parentId: 'f1' },
                {
                  id: 'f2',
                  title: '前端',
                  parentId: 'f1',
                  children: [{ id: 'b2', title: 'Vite', url: 'https://vite.dev/', parentId: 'f2' }],
                },
              ],
            },
            { id: 'b3', title: '新闻', url: 'https://news.example.com/', parentId: '1' },
          ],
        },
      ],
    },
  ];
  const index = flattenTree(tree);
  const meta = { 'vite.dev': { tags: ['开发'] }, 'react.dev': { tags: ['开发'] } };

  it('filters by folder including subfolders', () => {
    const res = collectShareItems(index, meta, { type: 'folder', folderId: 'f1' });
    expect(res.items.map((i) => i.title).sort()).toEqual(['React', 'Vite']);
  });

  it('filters by tag', () => {
    const res = collectShareItems(index, meta, { type: 'tag', tag: '开发' });
    expect(res.items.map((i) => i.title).sort()).toEqual(['React', 'Vite']);
  });

  it('builds and parses a plain text list roundtrip', () => {
    const items: ShareItem[] = [
      { title: '中文标题', url: 'https://example.com/a', tags: [] },
      { title: 'Two words', url: 'https://example.org/b?x=1', tags: [] },
    ];
    const text = buildShareText(items);
    expect(text.split('\n')).toHaveLength(2);
    const parsed = parseShareText(text);
    expect(parsed).toEqual(items);
  });

  it('parses loose text (bullets, bare urls, trailing punctuation) and dedupes', () => {
    const parsed = parseShareText('- 标题A https://a.example/x).\nhttps://b.example/\n重复 https://a.example/x\n无链接的行');
    expect(parsed.map((i) => i.url)).toEqual(['https://a.example/x', 'https://b.example/']);
    expect(parsed[0].title).toBe('标题A');
    expect(parsed[1].title).toBe('https://b.example/');
  });

  it('decodeShareInput accepts code or text and rejects junk', async () => {
    const items: ShareItem[] = [{ title: 'A', url: 'https://a.example/', tags: [] }];
    const code = await encodeShareCode(items);
    expect(await decodeShareInput(code)).toEqual(items);
    expect(await decodeShareInput('A https://a.example/')).toEqual(items);
    await expect(decodeShareInput('没有网址')).rejects.toThrow();
  });
});

describe('share code safety and URL edge cases', () => {
  it('keeps balanced parentheses in wiki URLs but strips unmatched punctuation', () => {
    const parsed = parseShareText('Wiki https://en.wikipedia.org/wiki/Foo_(bar)\n(see https://example.com/a)');
    expect(parsed.map((x) => x.url)).toEqual([
      'https://en.wikipedia.org/wiki/Foo_(bar)',
      'https://example.com/a',
    ]);
  });

  it('filters non-http entries from share collection', () => {
    const index = flattenTree([
      {
        id: '0',
        title: '',
        children: [
          {
            id: '1',
            title: '书签栏',
            parentId: '0',
            children: [
              { id: 'a', title: 'JS', url: 'javascript:alert(1)', parentId: '1' },
              { id: 'b', title: 'OK', url: 'https://ok.example/', parentId: '1' },
            ],
          },
        ],
      },
    ]);
    const res = collectShareItems(index, {});
    expect(res.items.map((i) => i.url)).toEqual(['https://ok.example/']);
    expect(res.skippedPrivate).toBe(1);
  });

  it('rejects oversized codes and fields', async () => {
    await expect(decodeShareCode(`BZ1-z${'A'.repeat(2_000_001)}`)).rejects.toThrow();
    const mk = async (title: string, url: string) => {
      const buff = new TextEncoder().encode(JSON.stringify({ v: 1, t: [[title, url]] }));
      const b64 = btoa(String.fromCharCode(...buff)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      return `BZ1-r${b64}`;
    };
    await expect(decodeShareCode(await mk('t'.repeat(501), 'https://ok.example/'))).rejects.toThrow();
    await expect(decodeShareCode(await mk('ok', 'https://ok.example/'))).resolves.toHaveLength(1);
  });
});
