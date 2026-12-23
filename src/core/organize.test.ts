import { afterEach, describe, expect, it } from 'vitest';
import { setLang } from './i18n';
import {
  allFolderPaths,
  buildRefinePrompt,
  remapRowsToTaxonomy,
  bookmarkLine,
  buildAssignPrompt,
  buildOrganizePrompt,
  buildTaxonomyPrompt,
  coverageOf,
  countTaxonomy,
  breakdownPromptTokens,
  estimateTokens,
  fillUnassigned,
  mergePlanPath,
  parseAssignments,
  parseTaxonomy,
  planFromAssignments,
  projectPlan,
  movePlanBookmark,
  movePlanBookmarkOrder,
  movePlanRow,
  normalizeRootLimit,
  removePlanPath,
  renamePlanPath,
  reorderPlanBookmark,
  reorderPlanRow,
  sampleForTaxonomy,
  type PlanRow,
} from './organize';
import type { FlatBookmark } from './types';

function bm(id: string, url: string, title = `T${id}`, folderPath = '开发'): FlatBookmark {
  return { id, parentId: '10', title, url, urlKey: id, folderId: '10', folderPath, folderDepth: 1 };
}

const taxRaw = JSON.stringify({
  folders: [
    {
      name: '编程',
      bookmarkIds: ['101'],
      children: [{ name: '前端', bookmarkIds: ['100'], children: [] }],
    },
  ],
});

afterEach(() => setLang('zh'));

describe('organize core', () => {
  it('estimates tokens and builds compact / full bookmark lines', () => {
    expect(estimateTokens('hello')).toBeGreaterThan(0);
    expect(estimateTokens('中文测试')).toBe(4);
    expect(estimateTokens('😀'.repeat(10))).toBe(3);
    const bd = breakdownPromptTokens(buildOrganizePrompt([bm('1', 'https://example.com/a')], true, 2));
    expect(bd.bookmarks).toBe(1);
    expect(bd.total).toBe(bd.instruction + bd.content);
    expect(bd.content).toBeGreaterThan(0);
    expect(bookmarkLine({ id: '1', title: 'T', url: 'https://github.com/a/b?x=1' }, true)).toBe('1 | T | github.com');
    expect(bookmarkLine({ id: '1', title: 'T', url: 'https://github.com/a/b?x=1' }, false)).toBe('1 | T | https://github.com/a/b?x=1');
  });

  it('full prompt is small and respects depth', () => {
    const prompt = buildOrganizePrompt([bm('1', 'https://example.com/a')], true, 2);
    expect(prompt).toContain('最多 2 层');
    expect(prompt).toContain('1 | T1 | example.com');
    expect(buildOrganizePrompt([], true, 9)).toContain('最多 3 层');
  });

  it('honors user-specified top-level category count and caps parsed roots', () => {
    expect(normalizeRootLimit(null)).toBeNull();
    expect(normalizeRootLimit(0)).toBeNull();
    expect(normalizeRootLimit(4)).toBe(4);
    expect(normalizeRootLimit(99)).toBe(10);
    expect(buildOrganizePrompt([bm('1', 'https://example.com/a')], true, 2, 4)).toContain('超过 4 个（用户指定）');
    expect(buildTaxonomyPrompt([bm('1', 'https://example.com/a')], true, 2, 3)).toContain('超过 3 个（用户指定）');
    expect(buildRefinePrompt([], 'x', 2, 5)).toContain('超过 5 个（用户指定）');
    const many = JSON.stringify({
      folders: Array.from({ length: 8 }, (_, i) => ({ name: `C${i}`, children: [] })),
    });
    expect(parseTaxonomy(many, new Set(), 2, 3).length).toBe(3);
    expect(parseTaxonomy(many, new Set(), 2).length).toBe(6);
    expect(parseTaxonomy(many, new Set(), 2, 8).length).toBe(8);
  });

  it('swaps complete category blocks with child rows intact', () => {
    const rows: PlanRow[] = [
      { path: '办公', bookmarkIds: ['1'] },
      { path: '办公/PDF', bookmarkIds: ['2'] },
      { path: '办公/文档', bookmarkIds: ['3'] },
      { path: '系统', bookmarkIds: ['4'] },
      { path: '系统/激活', bookmarkIds: ['5'] },
      { path: '开发', bookmarkIds: ['6'] },
      { path: '开发/前端', bookmarkIds: ['7'] },
    ];
    expect(movePlanRow(rows, '系统', -1).map((r) => r.path)).toEqual([
      '系统',
      '系统/激活',
      '办公',
      '办公/PDF',
      '办公/文档',
      '开发',
      '开发/前端',
    ]);
    expect(movePlanRow(rows, '办公/文档', -1).map((r) => r.path)).toEqual([
      '办公',
      '办公/文档',
      '办公/PDF',
      '系统',
      '系统/激活',
      '开发',
      '开发/前端',
    ]);
  });

  it('samples evenly across folder+host groups', () => {
    const list = [
      bm('1', 'https://a.com/1', 'A1', '开发'),
      bm('2', 'https://a.com/2', 'A2', '开发'),
      bm('3', 'https://b.com/1', 'B1', '设计'),
      bm('4', 'https://b.com/2', 'B2', '设计'),
    ];
    const sample = sampleForTaxonomy(list, 2);
    expect(sample.length).toBe(2);
    expect(new Set(sample.map((b) => b.url)).size).toBe(2);
  });

  it('designs taxonomy and assigns bookmarks in two phases', () => {
    const design = parseTaxonomy(taxRaw, new Set(), 2);
    expect(allFolderPaths(design)).toEqual(['编程', '编程/前端']);
    const sample = [bm('1', 'https://a.com'), bm('2', 'https://b.com')];
    expect(buildTaxonomyPrompt(sample, true, 2)).toContain('抽样书签');
    const paths = ['编程', '编程/前端'];
    const prompt = buildAssignPrompt(sample, paths, true);
    expect(prompt).toContain('编程/前端');
    const assigned = parseAssignments(
      '[{"id":"1","path":"编程/前端"},{"id":"2","path":"不存在"},{"id":"9","path":"编程"}]',
      new Set(['1', '2']),
      new Set(paths),
    );
    expect(assigned).toEqual({ 1: '编程/前端' });
    const rows = planFromAssignments(design, { 1: '编程/前端', 2: '编程' });
    expect(rows).toEqual([
      { path: '编程', bookmarkIds: ['2'] },
      { path: '编程/前端', bookmarkIds: ['1'] },
    ]);
  });

  it('reorders category blocks and preserves subtrees within the same level', () => {
    const rows: PlanRow[] = [
      { path: '办公', bookmarkIds: ['1'] },
      { path: '办公/PDF', bookmarkIds: ['2'] },
      { path: '办公/文档', bookmarkIds: ['3'] },
      { path: '系统', bookmarkIds: ['4'] },
      { path: '系统/激活', bookmarkIds: ['5'] },
      { path: '开发', bookmarkIds: ['6'] },
    ];
    expect(reorderPlanRow(rows, '办公', '开发', 'after').map((r) => r.path)).toEqual([
      '系统',
      '系统/激活',
      '开发',
      '办公',
      '办公/PDF',
      '办公/文档',
    ]);
    expect(reorderPlanRow(rows, '办公/文档', '办公/PDF', 'before').map((r) => r.path)).toEqual([
      '办公',
      '办公/文档',
      '办公/PDF',
      '系统',
      '系统/激活',
      '开发',
    ]);
    expect(reorderPlanRow(rows, '办公', '办公/PDF', 'after')).toBe(rows);
    expect(reorderPlanRow(rows, '办公', '系统', 'before').map((r) => r.path)[0]).toBe('办公');
  });

  it('reorders bookmarks within one category before/after a target', () => {
    const rows: PlanRow[] = [
      { path: '办公', bookmarkIds: ['a', 'b', 'c', 'd'] },
      { path: '系统', bookmarkIds: ['x'] },
    ];
    expect(reorderPlanBookmark(rows, '办公', 'a', 'c', 'before').find((r) => r.path === '办公')?.bookmarkIds).toEqual([
      'b',
      'a',
      'c',
      'd',
    ]);
    expect(reorderPlanBookmark(rows, '办公', 'd', 'b', 'after').find((r) => r.path === '办公')?.bookmarkIds).toEqual([
      'a',
      'b',
      'd',
      'c',
    ]);
    expect(reorderPlanBookmark(rows, '办公', 'a', 'a', 'after')).toBe(rows);
    expect(reorderPlanBookmark(rows, '办公', 'a', 'x', 'after')).toBe(rows);
  });

  it('projects plan to requested depth and merges bookmarks', () => {
    const rows: PlanRow[] = [
      { path: '编程', bookmarkIds: ['1'] },
      { path: '编程/前端', bookmarkIds: ['2'] },
      { path: '编程/前端/框架', bookmarkIds: ['3'] },
    ];
    const depth1 = projectPlan(rows, 1);
    expect(depth1.lifted).toBe(2);
    expect(depth1.rows).toEqual([{ path: '编程', bookmarkIds: ['1', '2', '3'] }]);
    const depth2 = projectPlan(rows, 2);
    expect(depth2.rows).toEqual([
      { path: '编程', bookmarkIds: ['1'] },
      { path: '编程/前端', bookmarkIds: ['2', '3'] },
    ]);
  });

  it('reports coverage and fills missing bookmarks locally', () => {
    const rows: PlanRow[] = [{ path: '开发/前端', bookmarkIds: ['1'] }];
    const all = [bm('1', 'https://a.com'), bm('2', 'https://github.com/x', '前端教程'), bm('3', 'https://unknown.com')];
    expect(coverageOf(rows, all.map((b) => b.id))).toEqual({ classified: 1, unclassified: ['2', '3'] });
    const filled = fillUnassigned(rows, all);
    expect(filled).toEqual([
      { path: '开发/前端', bookmarkIds: ['1', '2'] },
      { path: '其他', bookmarkIds: ['3'] },
    ]);
  });

  it('caps total taxonomy folders at 30 and roots at 6', () => {
    const flatRoots = JSON.stringify({
      folders: Array.from({ length: 8 }, (_, i) => ({ name: `R${i}`, children: [], bookmarkIds: [] })),
    });
    expect(parseTaxonomy(flatRoots, new Set(), 3).length).toBe(6);
    const raw = JSON.stringify({
      folders: Array.from({ length: 8 }, (_, i) => ({
        name: `F${i}`,
        children: Array.from({ length: 6 }, (_, j) => ({ name: `C${i}-${j}`, children: [], bookmarkIds: [] })),
        bookmarkIds: [],
      })),
    });
    const nodes = parseTaxonomy(raw, new Set(), 3);
    expect(countTaxonomy(nodes).folders).toBe(30);
  });

  it('uses the current language for the fallback bucket', () => {
    setLang('en');
    const rows = fillUnassigned([], [bm('1', 'https://unknown.com')]);
    expect(rows).toEqual([{ path: 'Other', bookmarkIds: ['1'] }]);
    expect(rows.some((r) => r.path === 'Other')).toBe(true);
  });

  it('renames, merges and removes plan paths', () => {
    const rows: PlanRow[] = [
      { path: '编程', bookmarkIds: ['1'] },
      { path: '编程/前端', bookmarkIds: ['2'] },
      { path: '工具', bookmarkIds: ['3'] },
    ];
    expect(renamePlanPath(rows, '编程/前端', 'Web')).toEqual([
      { path: '编程', bookmarkIds: ['1'] },
      { path: '编程/Web', bookmarkIds: ['2'] },
      { path: '工具', bookmarkIds: ['3'] },
    ]);
    expect(mergePlanPath(rows, '编程/前端', '工具')).toEqual([
      { path: '编程', bookmarkIds: ['1'] },
      { path: '工具', bookmarkIds: ['2', '3'] },
    ]);
    expect(removePlanPath(rows, '编程')).toEqual([{ path: '工具', bookmarkIds: ['3'] }]);
    expect(movePlanBookmark(rows, '2', '工具')).toEqual([
      { path: '编程', bookmarkIds: ['1'] },
      { path: '工具', bookmarkIds: ['3', '2'] },
    ]);
    expect(movePlanBookmark(rows, '2', '不存在')).toBe(rows);
    expect(movePlanRow([...rows, { path: '设计', bookmarkIds: ['4'] }], '设计', -1)).toEqual([
      { path: '编程', bookmarkIds: ['1'] },
      { path: '编程/前端', bookmarkIds: ['2'] },
      { path: '设计', bookmarkIds: ['4'] },
      { path: '工具', bookmarkIds: ['3'] },
    ]);
    expect(movePlanRow([...rows, { path: '设计', bookmarkIds: ['4'] }], '设计', 1)).toEqual([
      { path: '编程', bookmarkIds: ['1'] },
      { path: '编程/前端', bookmarkIds: ['2'] },
      { path: '工具', bookmarkIds: ['3'] },
      { path: '设计', bookmarkIds: ['4'] },
    ]);
    expect(movePlanRow(rows, '编程', -1)).toEqual(rows);
    const noParents: PlanRow[] = [
      { path: '文档与设计/办公文档', bookmarkIds: ['1'] },
      { path: '文档与设计/绘图与PDF', bookmarkIds: ['2'] },
      { path: '网络与软件/浏览器扩展', bookmarkIds: ['3'] },
      { path: '其他', bookmarkIds: ['4'] },
    ];
    expect(movePlanRow(noParents, '其他', -1).map((r) => r.path)).toEqual([
      '文档与设计/办公文档',
      '文档与设计/绘图与PDF',
      '其他',
      '网络与软件/浏览器扩展',
    ]);
    expect(movePlanRow(noParents, '网络与软件', 1).map((r) => r.path)).toEqual([
      '文档与设计/办公文档',
      '文档与设计/绘图与PDF',
      '其他',
      '网络与软件/浏览器扩展',
    ]);
    const nested: PlanRow[] = [
      { path: '文档', bookmarkIds: [] },
      { path: '文档/办公', bookmarkIds: ['1'] },
      { path: '文档/PDF', bookmarkIds: ['2'] },
      { path: '网络', bookmarkIds: [] },
      { path: '网络/扩展', bookmarkIds: ['3'] },
      { path: '其他', bookmarkIds: ['4'] },
    ];
    expect(movePlanRow(nested, '其他', -1)).toEqual([
      { path: '文档', bookmarkIds: [] },
      { path: '文档/办公', bookmarkIds: ['1'] },
      { path: '文档/PDF', bookmarkIds: ['2'] },
      { path: '其他', bookmarkIds: ['4'] },
      { path: '网络', bookmarkIds: [] },
      { path: '网络/扩展', bookmarkIds: ['3'] },
    ]);
    expect(movePlanRow(nested, '文档/PDF', -1)).toEqual([
      { path: '文档', bookmarkIds: [] },
      { path: '文档/PDF', bookmarkIds: ['2'] },
      { path: '文档/办公', bookmarkIds: ['1'] },
      { path: '网络', bookmarkIds: [] },
      { path: '网络/扩展', bookmarkIds: ['3'] },
      { path: '其他', bookmarkIds: ['4'] },
    ]);
    expect(movePlanBookmarkOrder(rows, '工具', '3', -1)).toEqual(rows);
    expect(
      movePlanBookmarkOrder([
        { path: '工具', bookmarkIds: ['3', '4'] },
      ], '工具', '4', -1),
    ).toEqual([{ path: '工具', bookmarkIds: ['4', '3'] }]);
  });
});

describe('refine prompt safety', () => {
  it('only sends paths and counts, never bookmark ids', () => {
    const prompt = buildRefinePrompt([{ path: '开发/前端', bookmarkIds: ['secret-id-1', 'secret-id-2'] }], '合并设计', 2);
    expect(prompt).not.toContain('secret-id');
    expect(prompt).not.toContain('bookmarkIds');
    expect(prompt).toContain('开发/前端');
    expect(prompt).toContain('"count":2');
  });

  it('remaps existing rows to returned taxonomy paths', () => {
    const nodes = parseTaxonomy(
      JSON.stringify({ folders: [{ name: 'Dev', children: [{ name: '前端', children: [] }] }] }),
      new Set(),
      2,
    );
    const rows = remapRowsToTaxonomy(
      [
        { path: '开发', bookmarkIds: ['1'] },
        { path: '开发/前端', bookmarkIds: ['2', '3'] },
      ],
      nodes,
    );
    expect(rows).toEqual([
      { path: 'Dev', bookmarkIds: ['1'] },
      { path: 'Dev/前端', bookmarkIds: ['2', '3'] },
    ]);
  });
});
