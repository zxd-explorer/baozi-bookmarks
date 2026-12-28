import { afterEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS, getStored, setStored } from './storage';
import { classifyError, classifyHttp, shouldSkipScan, statusLabel } from './scanner/classify';
import { aiEligible, aiRequestHeaders, aiSafeUrl, buildNlCommandPrompt, buildTagPrompt, callChat, isAiConfigured, parseNlCommand, parseRenameResponse, parseTagResponse, redactUrl } from './ai/providers';
import { exportJson, parseBookmarksHtml, previewImport, serializeBookmarksHtml } from './importexport';
import { addSnapshot, mergeMetaOnRestore } from './snapshots';
import { matchRule, planAllRules, planRule, ruleMatchFromFilter, sanitizeRules } from './rules';
import { createSmartFolder, evaluateSmartFolder } from './smart-folders';
import { groupTimeline } from './timeline';
import { computeHabits } from './habits';
import { buildMarkdownReport } from './report';
import { findDormant, findStaleBookmarks } from './dormant';
import { barTopLevelCount, isBarPolluted } from './pollute';
import { planFlatten } from './flatten';
import { bookmarkLine } from './organize';
import { buildChangeListMarkdown, detectImportSource, duplicateExplain, summarizeChanges } from './changes';
import { flattenTree } from './tree';
import { setLang } from './i18n';
import type { Rule, Snapshot, TreeNode } from './types';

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
              { id: '100', title: 'GitHub', url: 'https://github.com/a?utm_source=x', parentId: '10', dateAdded: Date.UTC(2024, 0, 5) },
              { id: '101', title: 'GH dup', url: 'http://www.github.com/a/', parentId: '10', dateAdded: Date.UTC(2024, 0, 6) },
            ],
          },
          {
            id: '11',
            title: '子目录',
            parentId: '1',
            children: [
              { id: '110', title: '深层', url: 'https://deep.example.com', parentId: '11', dateAdded: Date.UTC(2025, 5, 1) },
            ],
          },
        ],
      },
      { id: '2', title: '其他书签', parentId: '0', children: [] },
    ],
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
  setLang('zh');
});

describe('storage', () => {
  it('returns fallback when chrome storage is missing', async () => {
    expect(await getStored('baozi.missing', 42)).toBe(42);
  });

  it('returns fallback when chrome storage throws', async () => {
    vi.stubGlobal('chrome', { storage: { local: { get: () => Promise.reject(new Error('boom')), set: () => Promise.resolve() } } });
    expect(await getStored('baozi.x', 'fallback')).toBe('fallback');
  });

  it('uses prefixed keys and reads back', async () => {
    const store: Record<string, unknown> = {};
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: (key: string) => Promise.resolve({ [key]: store[key] }),
          set: (obj: Record<string, unknown>) => {
            Object.assign(store, obj);
            return Promise.resolve();
          },
        },
      },
    });
    await setStored(STORAGE_KEYS.settings, { a: 1 });
    expect(Object.keys(store)[0]).toBe('baozi.settings');
    expect(await getStored(STORAGE_KEYS.settings, { a: 0 })).toEqual({ a: 1 });
  });
});

describe('scanner classify', () => {
  it('classifies http statuses', () => {
    expect(classifyHttp(200)).toBe('ok');
    expect(classifyHttp(404)).toBe('dead');
    expect(classifyHttp(410)).toBe('dead');
    expect(classifyHttp(401)).toBe('needs-review');
    expect(classifyHttp(429)).toBe('needs-review');
    expect(classifyHttp(500)).toBe('needs-review');
  });

  it('classifies errors', () => {
    expect(classifyError({ name: 'AbortError' })).toBe('needs-review');
    expect(classifyError({ name: 'TypeError' })).toBe('dead');
  });

  it('skips intranet and credential urls', () => {
    expect(shouldSkipScan('http://localhost:3000', () => true, () => false)).toBe(true);
    expect(shouldSkipScan('https://x.com', () => false, () => false)).toBe(false);
    expect(statusLabel('dead')).toBe('打不开');
  });
});

describe('ai providers', () => {
  it('redacts url credentials query and hash', () => {
    expect(redactUrl('https://u:p@example.com/path?token=1#frag')).toBe('https://example.com/path');
  });

  it('builds prompt with redacted urls and respects privacy flag', () => {
    const prompt = buildTagPrompt([{ title: 'T', url: 'https://example.com/a?secret=1' }]);
    expect(prompt).not.toContain('secret=1');
    expect(prompt).toContain('https://example.com/a');
    expect(buildTagPrompt([{ title: 'T', url: 'https://example.com/a?secret=1' }], false)).toContain('secret=1');
  });

  it('never sends intranet urls to ai', () => {
    expect(aiSafeUrl('http://192.168.1.2/x', true)).toBeNull();
    expect(aiEligible([{ url: 'http://localhost:3000' }, { url: 'https://example.com' }]).length).toBe(1);
    expect(bookmarkLine({ id: '1', title: 'LAN', url: 'http://192.168.1.2/x' }, true)).toBe('');
    expect(bookmarkLine({ id: '1', title: 'LAN', url: 'http://192.168.1.2/x' }, false)).toBe('');
    const prompt = buildTagPrompt(
      [
        { title: 'LAN', url: 'http://localhost:3000/x' },
        { title: 'Example', url: 'https://example.com/a' },
      ],
      false,
    );
    expect(prompt).not.toContain('localhost');
    expect(prompt).not.toContain('192.168');
    expect(prompt).toContain('1. Example | https://example.com/a');
  });

  it('adds OpenCode Go session header only for OpenCode endpoints', () => {
    const go = aiRequestHeaders('https://opencode.ai/inference/go/openai/v1', 'key');
    expect(go['x-opencode-session']).toBeTruthy();
    expect(go.Authorization).toBe('Bearer key');
    const other = aiRequestHeaders('https://api.openai.com/v1', 'key');
    expect(other['x-opencode-session']).toBeUndefined();
    expect(aiRequestHeaders('https://opencode.ai/inference/go/openai/v1', 'k')['x-opencode-session']).toBe(go['x-opencode-session']);
    expect(aiRequestHeaders('https://www.opencode.ai/inference/go/openai/v1', 'key')['x-opencode-session']).toBeTruthy();
    expect(aiRequestHeaders('https://opencode.ai/docs', 'key')['x-opencode-session']).toBeUndefined();
  });

  it('detects incomplete ai config', () => {
    expect(isAiConfigured({ baseUrl: '', apiKey: 'k', model: 'm', privacy: true })).toBe(false);
    expect(isAiConfigured({ baseUrl: 'https://x/v1', apiKey: '  ', model: 'm', privacy: true })).toBe(false);
    expect(isAiConfigured({ baseUrl: ' https://x/v1 ', apiKey: 'k', model: 'm', privacy: true })).toBe(true);
  });

  it('sends opencode session header and maps http errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { type: 'MissingSessionID', message: 'Request is missing x-opencode-session' } }), { status: 400 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const cfg = { baseUrl: 'https://opencode.ai/inference/go/openai/v1', apiKey: 'k', model: 'm', privacy: true };
    await expect(callChat(cfg, 'hi')).rejects.toThrow('Request is missing x-opencode-session');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)['x-opencode-session']).toBeTruthy();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'Invalid credential' } }), { status: 401 })),
    );
    await expect(callChat(cfg, 'hi')).rejects.toThrow('密钥无效或没有权限（Invalid credential）');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
    await expect(callChat({ baseUrl: 'https://x/v1', apiKey: 'k', model: 'm', privacy: true }, 'hi')).rejects.toThrow(
      '服务商暂时故障',
    );
  });

  it('streams sse deltas and falls back when server returns plain json', async () => {
    const sse = [
      'data: {"choices":[{"delta":{"content":"你"}}]}',
      '',
      'data: {"choices":[{"delta":{"content":"好"}}]}',
      'data: [DONE]',
    ].join('\n');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(sse, { status: 200 })));
    const deltas: string[] = [];
    const text = await callChat(
      { baseUrl: 'https://x/v1', apiKey: 'k', model: 'm', privacy: true },
      'hi',
      undefined,
      (c) => deltas.push(c),
    );
    expect(text).toBe('你好');
    expect(deltas).toEqual(['你', '好']);
    const body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string) as {
      stream?: boolean;
      reasoning_effort?: string;
    };
    expect(body.stream).toBe(true);
    expect(body.reasoning_effort).toBeUndefined();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ choices: [{ message: { content: '完整回复' } }] }), { status: 200 }),
      ),
    );
    const fallbackDeltas: string[] = [];
    const fallback = await callChat(
      { baseUrl: 'https://x/v1', apiKey: 'k', model: 'm', privacy: true },
      'hi',
      undefined,
      (c) => fallbackDeltas.push(c),
    );
    expect(fallback).toBe('完整回复');
    expect(fallbackDeltas).toEqual(['完整回复']);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(`${JSON.stringify({ choices: [{ message: { content: '带换行' } }] })}\n`, { status: 200 }),
      ),
    );
    await expect(
      callChat({ baseUrl: 'https://x/v1', apiKey: 'k', model: 'm', privacy: true }, 'hi', undefined, () => {}),
    ).resolves.toBe('带换行');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('data: {"choices":[{"delta":{"content":"尾"}}]}', { status: 200 })),
    );
    await expect(
      callChat({ baseUrl: 'https://x/v1', apiKey: 'k', model: 'm', privacy: true }, 'hi', undefined, () => {}),
    ).resolves.toBe('尾');
  });

  it('keeps user abort as AbortError and times out stalled requests', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
      ),
    );
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const aborted = callChat({ baseUrl: 'https://x/v1', apiKey: 'k', model: 'm', privacy: true }, 'hi', controller.signal);
      controller.abort();
      await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });

      const stalled = callChat({ baseUrl: 'https://x/v1', apiKey: 'k', model: 'm', privacy: true }, 'hi');
      const assertion = expect(stalled).rejects.toThrow('AI 服务超过 2 分钟没有响应');
      await vi.advanceTimersByTimeAsync(120_001);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps http error instead of AbortError when cancel races with 401 in english', async () => {
    setLang('en');
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        controller.abort();
        return new Response(JSON.stringify({ error: { message: 'bad key' } }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    await expect(
      callChat({ baseUrl: 'https://x/v1', apiKey: 'k', model: 'm', privacy: true }, 'hi', controller.signal),
    ).rejects.toThrow('401');
  });

  it('parses tag json with code fences', () => {
    expect(parseTagResponse('```json\n[{"index":1,"tags":["a","b","a"]},{"index":2,"tags":123}]\n```')).toEqual({ 1: ['a', 'b'] });
  });

  it('tolerates string index and delimited tag strings', () => {
    expect(parseTagResponse('[{"index":"1","tags":"a, b、a"},{"index":2,"tag":"工具"}]')).toEqual({
      1: ['a', 'b'],
      2: ['工具'],
    });
    expect(parseTagResponse('[{"index":0,"tags":["x"]},{"index":"bad","tags":["y"]}]')).toEqual({});
  });

  it('parses rename json', () => {
    expect(parseRenameResponse('[{"index":1,"title":"新标题"}]')).toEqual({ 1: '新标题' });
  });

  it('parses nl command', () => {
    expect(parseNlCommand('{"action":"move","filter":{"site":"github.com"},"to":"开发"}')).toEqual({ action: 'move', filter: { site: 'github.com' }, to: '开发', tag: undefined });
    expect(parseNlCommand('not json')).toBeNull();
    expect(buildNlCommandPrompt('x')).toContain('用户指令：x');
  });

});

describe('import/export', () => {
  it('roundtrips html', () => {
    const index = flattenTree(tree);
    const html = serializeBookmarksHtml(tree);
    const parsed = parseBookmarksHtml(html);
    const preview = previewImport(parsed, index);
    expect(preview.total).toBe(3);
    expect(preview.existing).toBe(3);
    expect(preview.newCount).toBe(0);
    const withTracking = parseBookmarksHtml('<DL><p>\n<DT><A HREF="https://github.com/a?utm_source=x">dup</A>\n<DT><A HREF="https://new.example.com/">new</A>\n</DL><p>');
    const p2 = previewImport(withTracking, index);
    expect(p2.existing).toBe(1);
    expect(p2.newCount).toBe(1);
  });

  it('treats H3 without DL as an empty folder without swallowing siblings', () => {
    const nodes = parseBookmarksHtml(
      '<DL><p><DT><H3>空目录</H3><DT><A HREF="https://a.example.com">A</A><DT><H3>有子项</H3><DL><p><DT><A HREF="https://b.example.com">B</A></DL><p></DL><p>',
    );
    expect(nodes).toHaveLength(3);
    expect(nodes[0]).toEqual({ title: '空目录', children: [] });
    expect(nodes[1].url).toBe('https://a.example.com');
    expect(nodes[2].children?.map((n) => n.url)).toEqual(['https://b.example.com']);
  });

  it('detectImportSource agrees with parseBookmarksHtml on single-quoted exports', () => {
    const html = `<DL><p><DT><H3>Folder</H3><DL><p><DT><A HREF='https://a.example.com/' ADD_DATE='1700000000'>A</A><DT><A HREF='https://www.a.example.com/?utm_source=x'>B</A></DL><p></DL><p>`;
    const info = detectImportSource(html);
    const nodes = parseBookmarksHtml(html);
    expect(info.bookmarkCount).toBe(2);
    expect(info.folderCount).toBe(1);
    expect(info.duplicateCount).toBe(1);
    expect(info.earliest).toBe(1700000000 * 1000);
    expect(info.latest).toBe(1700000000 * 1000);
    expect(previewImport(nodes, flattenTree(tree)).total).toBe(2);
  });

  it('explains query order only when non-tracking params match', () => {
    expect(duplicateExplain(['https://e.com/?a=1&b=2', 'https://e.com/?b=2&a=1'])).toContain('queryOrder');
    expect(
      duplicateExplain(['https://e.com/?utm_source=x', 'https://www.e.com/?b=2&a=1', 'http://e.com/?a=1&b=2']),
    ).not.toContain('queryOrder');
  });

  it('previews only-new with in-file duplicate keys', () => {
    const index = flattenTree(tree);
    const nodes = parseBookmarksHtml(
      '<DL><p>\n<DT><A HREF="https://new.example.com/">first</A>\n<DT><A HREF="https://www.new.example.com/?utm_source=x">dup</A>\n<DT><A HREF="https://github.com/a">existing</A>\n</DL><p>',
    );
    const preview = previewImport(nodes, index);
    expect(preview.total).toBe(3);
    expect(preview.existing).toBe(2);
    expect(preview.newCount).toBe(1);
  });

  it('parses multiple <DT> tags on one line and single-quoted attributes', () => {
    const nodes = parseBookmarksHtml(
      `<DL><p><DT><H3>开发</H3><DL><p><DT><A HREF='https://a.example.com/x?a=1&amp;b=2' ICON='fav.ico'>A &amp; B</A><DT><A HREF=https://b.example.com>B</A><DT><A href="https://c.example.com">C</A></DL><p><DT><A HREF="https://root.example.com">Root</A></DL><p>`,
    );
    expect(nodes).toHaveLength(2);
    expect(nodes[0].title).toBe('开发');
    expect(nodes[0].children?.map((n) => [n.title, n.url])).toEqual([
      ['A & B', 'https://a.example.com/x?a=1&b=2'],
      ['B', 'https://b.example.com'],
      ['C', 'https://c.example.com'],
    ]);
    expect(nodes[1]).toMatchObject({ title: 'Root', url: 'https://root.example.com' });
  });

  it('exports json with meta', () => {
    const index = flattenTree(tree);
    const json = JSON.parse(exportJson(index, { k: { tags: ['t'] } }));
    expect(json.version).toBe(2);
    expect(json.meta.k.tags).toEqual(['t']);
    expect(typeof json.checksum).toBe('string');
  });
});

describe('snapshots', () => {
  it('keeps latest 10', () => {
    let list: Snapshot[] = [];
    for (let i = 0; i < 12; i++) list = addSnapshot(list, { id: `s${i}`, createdAt: i, bookmarkCount: i, tree: [], meta: {} });
    expect(list.length).toBe(10);
    expect(list[0].id).toBe('s11');
  });

  it('merges meta on restore', () => {
    const merged = mergeMetaOnRestore({ k: { tags: ['a'] } }, { k: { tags: ['b'], note: 'n' } });
    expect(merged.k.tags).toEqual(['a', 'b']);
    expect(merged.k.note).toBe('n');
  });
});

describe('rules', () => {
  const rules: Rule[] = [
    { id: 'r1', match: { domain: 'github.com' }, action: { tag: 'code' }, enabled: true },
    { id: 'r2', match: { keyword: '深层' }, action: { folder: '归档' }, enabled: true },
    { id: 'r3', match: { domain: 'github.com' }, action: { tag: 'x' }, enabled: false },
  ];

  it('matches by domain and keyword', () => {
    const index = flattenTree(tree);
    expect(planRule(rules[0], index).length).toBe(2);
    expect(matchRule(rules[2], index.bookmarks[0])).toBe(false);
    expect(planAllRules(rules, index).length).toBe(3);
  });

  it('sanitizes imported rules and drops malformed entries', () => {
    const imported = sanitizeRules([
      { id: 'r1', match: { domain: ' github.com ' }, action: { tag: ' code ', folder: '' }, enabled: false },
      { id: '', match: { domain: 'a.com' }, action: { tag: 'x' } },
      { id: 'r2', match: {}, action: { tag: 'x' } },
      { id: 'r3', match: { keyword: 'k' }, action: {} },
      { id: 'r4', match: 'bad', action: { tag: 'x' } },
      { id: 'r5', match: { keyword: 'k' }, action: { folder: ' f ' }, extra: true },
      { id: 'r5', match: { keyword: 'dup' }, action: { tag: 'y' } },
    ]);
    expect(imported).toEqual([
      { id: 'r1', match: { domain: 'github.com' }, action: { tag: 'code' }, enabled: false },
      { id: 'r5', match: { keyword: 'k' }, action: { folder: 'f' }, enabled: true },
    ]);
  });

  it('converts NL filters to rule matches without dropping conditions', () => {
    expect(ruleMatchFromFilter({ site: 'github.com', text: '教程' })).toEqual({
      match: { domain: 'github.com', keyword: '教程' },
    });
    expect(ruleMatchFromFilter({ tag: 'x', site: 'github.com' })).toEqual({ error: 'unsupported' });
    expect(ruleMatchFromFilter({ folder: '开发' })).toEqual({ error: 'unsupported' });
    expect(ruleMatchFromFilter({ is: 'dead' })).toEqual({ error: 'unsupported' });
    expect(ruleMatchFromFilter({ text: '   ' })).toEqual({ error: 'empty' });
  });
});

describe('smart folders', () => {
  it('evaluates saved query', () => {
    const index = flattenTree(tree);
    const sf = createSmartFolder('GitHub', 'site:github.com');
    expect(evaluateSmartFolder(sf, index, {}).length).toBe(2);
  });
});

describe('timeline and habits', () => {
  it('groups by month newest first with localized labels', () => {
    const index = flattenTree(tree);
    const groups = groupTimeline(index);
    expect(groups[0].key).toBe('2025-06');
    expect(groups.length).toBe(2);
    expect(groups[0].label).toBe('2025年6月');
    setLang('en');
    expect(groupTimeline(index)[0].label).toBe('June 2025');
    setLang('es');
    expect(groupTimeline(index)[0].label).toBe('junio de 2025');
    setLang('ja');
    expect(groupTimeline(index)[0].label).toBe('2025年6月');
  });

  it('computes habits', () => {
    const index = flattenTree(tree);
    const habits = computeHabits(index, { 100: 3 });
    expect(habits.neverVisited).toBe(2);
    expect(habits.readRatio).toBe(33);
    expect(habits.topDomains[0].domain).toBe('github.com');
  });
});

describe('report', () => {
  it('builds markdown report with localized fallback text', () => {
    const index = flattenTree(tree);
    const md = buildMarkdownReport({ index, meta: {}, broken: 1 });
    expect(md).toContain('# 包子书签整理报告');
    expect(md).toContain('重复书签');
    setLang('en');
    const mdEn = buildMarkdownReport({ index, meta: {}, broken: 1 });
    expect(mdEn).not.toContain('（');
    expect(mdEn).toContain('(');
  });
});

describe('change list markdown', () => {
  it('counts distinct tags instead of per-bookmark tag assignments', () => {
    const index = flattenTree(tree);
    const summary = {
      deletedBookmarks: [],
      movedBookmarks: 0,
      updatedBookmarks: 0,
      taggedBookmarks: 0,
      emptyFoldersDeleted: 0,
      imports: 0,
      totalOps: 0,
    };
    const md = buildChangeListMarkdown(summary, index, { 'a.com': { tags: ['work'] }, 'b.com': { tags: ['work', 'dev'] } }, 1);
    expect(md).toContain('标签：2 个');
  });

  it('localizes untitled deleted bookmarks', () => {
    const index = flattenTree(tree);
    const summary = {
      deletedBookmarks: [{ title: '', url: 'https://x.com' }],
      movedBookmarks: 0,
      updatedBookmarks: 0,
      taggedBookmarks: 0,
      emptyFoldersDeleted: 0,
      imports: 0,
      totalOps: 1,
    };
    setLang('en');
    expect(buildChangeListMarkdown(summary, index, {}, 1)).toContain('(untitled)');
    setLang('zh');
    expect(buildChangeListMarkdown(summary, index, {}, 1)).toContain('(无标题)');
  });
});

describe('dormant, pollute, flatten', () => {
  it('finds dormant bookmarks', () => {
    const index = flattenTree(tree);
    const res = findDormant(index, { 100: 2 });
    expect(res.neverVisited.length).toBe(2);
    expect(findStaleBookmarks(index, { 100: Date.UTC(2020, 0, 1) }, Date.UTC(2025, 0, 1)).length).toBe(1);
    const recent = Date.UTC(2024, 11, 20);
    expect(findStaleBookmarks(index, { 100: recent }, Date.UTC(2025, 0, 1), 30).length).toBe(0);
    expect(findStaleBookmarks(index, { 100: recent }, Date.UTC(2025, 0, 1), 7).length).toBe(1);
  });

  it('detects bar pollution', () => {
    const index = flattenTree(tree);
    expect(barTopLevelCount(index)).toBe(2);
    expect(isBarPolluted(index)).toBe(false);
  });

  it('plans flatten for deep folders', () => {
    const deepTree: TreeNode[] = [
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
                  {
                    id: '20',
                    title: '前端',
                    parentId: '10',
                    children: [{ id: '200', title: '深层', url: 'https://deep.example.com', parentId: '20' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];
    const index = flattenTree(deepTree);
    const moves = planFlatten(index);
    expect(moves.length).toBe(1);
    expect(moves[0].bookmark.id).toBe('200');
    expect(moves[0].tag).toBe('前端');
  });
});

describe('change summary', () => {
  it('counts only bookmarks in import ops', () => {
    const summary = summarizeChanges([
      {
        id: 'i1',
        at: 1,
        action: 'import',
        summary: 'import',
        affected: [
          { folderId: 'root', before: null, after: null },
          { bookmarkId: 'b1', before: null, after: null },
          { bookmarkId: 'b2', before: null, after: null },
        ],
      },
    ]);
    expect(summary.imports).toBe(2);
  });
});

describe('reasoning effort', () => {
  it('sends reasoning_effort and retries without it when gateway rejects', async () => {
    const ok = () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 });
    const rejected = () =>
      new Response(JSON.stringify({ error: { message: 'unknown field reasoning_effort' } }), { status: 400 });
    const fetchMock = vi.fn().mockResolvedValueOnce(rejected()).mockResolvedValueOnce(ok());
    vi.stubGlobal('fetch', fetchMock);
    const cfg = { baseUrl: 'https://x/v1', apiKey: 'k', model: 'm', privacy: true, reasoningEffort: 'low' as const };
    await expect(callChat(cfg, 'hi')).resolves.toBe('ok');
    const first = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string) as { reasoning_effort?: string };
    const second = JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string) as { reasoning_effort?: string };
    expect(first.reasoning_effort).toBe('low');
    expect(second.reasoning_effort).toBeUndefined();
  });
});

describe('factory reset storage', () => {
  it('clears only baozi.* keys in local and sync storage', async () => {
    const local: Record<string, unknown> = { 'baozi.settings': { a: 1 }, 'other.app': 1 };
    const sync: Record<string, unknown> = { 'baozi.meta': { x: 1 }, 'other.sync': 2 };
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: async (key: string | null) => (key === null ? { ...local } : { [key]: local[key] }),
          set: async (obj: Record<string, unknown>) => Object.assign(local, obj),
          remove: async (keys: string[]) => keys.forEach((k) => delete local[k]),
        },
        sync: {
          get: async (key: string | null) => (key === null ? { ...sync } : { [key]: sync[key] }),
          set: async (obj: Record<string, unknown>) => Object.assign(sync, obj),
          remove: async (keys: string[]) => keys.forEach((k) => delete sync[k]),
        },
      },
    });
    const { clearAllStored } = await import('./storage');
    await clearAllStored();
    expect(local).toEqual({ 'other.app': 1 });
    expect(sync).toEqual({ 'other.sync': 2 });
  });
});
