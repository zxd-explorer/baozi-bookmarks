import { describe, expect, it } from 'vitest';
import { flattenTree } from '../src/core/tree';
import { computeStats } from '../src/core/tree';
import { computeTaskCounts } from '../src/core/tasks';
import { computeOverviewData, deriveOverview } from '../src/core/overview';
import { filterBookmarks, parseQuery } from '../src/core/search';
import { groupDuplicates, countDuplicateExtras } from '../src/core/dedupe';
import { findEmptyFolders, findSingleBookmarkFolders } from '../src/core/folder';
import { planFlatten } from '../src/core/flatten';
import { countUrlCleanup, planUrlCleanup } from '../src/core/url-clean';
import { groupTimeline } from '../src/core/timeline';
import { computeHabits } from '../src/core/habits';
import { findDormant, findStaleBookmarks } from '../src/core/dormant';
import { barTopLevelCount } from '../src/core/pollute';
import { buildMarkdownReport } from '../src/core/report';
import type { MetaMap, TreeNode } from '../src/core/types';

function makeDataset(n: number): { tree: TreeNode[]; meta: MetaMap } {
  const barChildren: TreeNode[] = [];
  const otherChildren: TreeNode[] = [];
  const folderIds: string[] = [];
  const deepFolderIds: string[] = [];

  for (let i = 0; i < 40; i++) {
    const subs: TreeNode[] = [];
    for (let j = 0; j < 10; j++) {
      const id = `f-${i}-${j}`;
      folderIds.push(id);
      const kids: TreeNode[] = [];
      if (j === 0) {
        const deepId = `deep-${i}`;
        deepFolderIds.push(deepId);
        kids.push({
          id: deepId,
          title: '深层',
          parentId: id,
          children: [
            { id: `${deepId}-a`, title: '第三层', parentId: deepId, children: [] },
          ],
        });
      }
      subs.push({ id, title: `分类 ${i}-${j}`, parentId: `top-${i}`, children: kids });
    }
    barChildren.push({ id: `top-${i}`, title: `目录 ${i}`, parentId: '1', children: subs });
  }
  // some empty folders
  for (let i = 0; i < 10; i++) {
    barChildren.push({ id: `empty-${i}`, title: `空文件夹 ${i}`, parentId: '1', children: [] });
  }

  let assigned = 0;
  let leaf = 0;
  while (assigned < n) {
    const fid = folderIds[leaf % folderIds.length];
    const parent = barChildren.find((f) => f.children?.some((s) => s.id === fid))?.children?.find((s) => s.id === fid);
    if (!parent) {
      leaf++;
      continue;
    }
    const idx = fidsMap.get(fid) ?? 0;
    fidsMap.set(fid, idx + 1);
    const dup = assigned % 5 === 0;
    const url = dup
      ? `https://dup${assigned % 400}.example.com/page?utm_source=news&id=${assigned % 50}`
      : `https://site${assigned % 800}.example.com/page/${assigned}?utm_source=test&id=${assigned % 97}`;
    if (!parent.children) parent.children = [];
    parent.children.push({
      id: `b-${assigned}`,
      title: `书签 ${assigned} ${assigned % 3 === 0 ? '教程' : '文章'}`,
      url,
      parentId: fid,
      dateAdded: Date.UTC(2020, assigned % 12, (assigned % 27) + 1),
    });
    assigned++;
  }
  // a few root-level loose bookmarks
  for (let i = 0; i < 10; i++) {
    barChildren.push({ id: `loose-${i}`, title: `散落 ${i}`, url: `https://loose${i}.example.org/`, parentId: '1' });
  }
  otherChildren.push({ id: 'other-1', title: '待看', parentId: '2', children: [] });

  const tree: TreeNode[] = [
    {
      id: '0',
      title: '',
      children: [
        { id: '1', title: '书签栏', parentId: '0', children: barChildren },
        { id: '2', title: '其他书签', parentId: '0', children: otherChildren },
      ],
    },
  ];

  const index = flattenTree(tree);
  const meta: MetaMap = {};
  for (const b of index.bookmarks) {
    if (!b.urlKey) continue;
    const i = Number(b.id.replace('b-', '')) || 0;
    const entry: MetaMap[string] = {};
    if (i % 2 === 0) entry.tags = ['开发', '工具'];
    if (i % 3 === 0) entry.tags = [...(entry.tags ?? []), '学习'];
    if (i % 7 === 0) entry.note = '备注内容';
    if (i % 10 === 0) entry.check = { status: 'dead', code: 404, checkedAt: 1, reasonCode: 'not_found' };
    else if (i % 20 === 0) entry.check = { status: 'redirected', finalUrl: `https://site${i}.example.com/new`, checkedAt: 1, reasonCode: 'unknown' };
    else if (i % 25 === 0) entry.check = { status: 'needs-review', code: 401, checkedAt: 1, reasonCode: 'login' };
    else if (i % 3 === 0) entry.check = { status: 'ok', code: 200, checkedAt: 1, reasonCode: 'unknown' };
    if (i % 101 === 0) entry.ignored = true;
    meta[b.urlKey] = entry;
  }
  return { tree, meta };
}
const fidsMap = new Map<string, number>();

function median(fn: () => void, runs = 3): number {
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    fn();
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)];
}

const SIZES = [1000, 5000, 10000, 20000, 50000];

describe('core performance benchmark', () => {
  it('measures core operations across bookmark scales', () => {
    const rows: Record<string, number>[] = [];
    for (const n of SIZES) {
      const { tree, meta } = makeDataset(n);
      let index = flattenTree(tree);
      const visits: Record<string, number> = {};
      for (let i = 0; i < n; i += 4) visits[`b-${i}`] = i % 17;
      const lastVisit: Record<string, number> = {};
      for (let i = 0; i < n; i += 9) lastVisit[`b-${i}`] = Date.UTC(2023, 0, 1);
      const qText = parseQuery('教程');
      const qDead = parseQuery('is:dead');
      const qSite = parseQuery('site:site1.example.com');

      const row: Record<string, number> = { n };
      row.flattenTree = median(() => {
        index = flattenTree(tree);
      });
      row.computeStats = median(() => computeStats(index, meta));
      row.computeTaskCounts = median(() => computeTaskCounts(index, meta));
      row.computeOverviewData = median(() => computeOverviewData(index, meta));
      row.deriveOverview = median(() => deriveOverview(index, meta));
      row.searchText = median(() => filterBookmarks(index, qText, meta));
      row.searchDead = median(() => filterBookmarks(index, qDead, meta));
      row.searchSite = median(() => filterBookmarks(index, qSite, meta));
      row.groupDuplicates = median(() => groupDuplicates(index));
      row.countDuplicateExtras = median(() => countDuplicateExtras(index));
      row.findEmptyFolders = median(() => findEmptyFolders(index));
      row.findSingleFolders = median(() => findSingleBookmarkFolders(index));
      row.planFlatten = median(() => planFlatten(index));
      row.planUrlCleanup = median(() => planUrlCleanup(index));
      row.countUrlCleanup = median(() => countUrlCleanup(index, meta));
      row.groupTimeline = median(() => groupTimeline(index));
      row.computeHabits = median(() => computeHabits(index, visits));
      row.findDormant = median(() => findDormant(index, visits));
      row.findStale = median(() => findStaleBookmarks(index, lastVisit));
      row.barTopLevelCount = median(() => barTopLevelCount(index));
      row.buildReport = median(() => buildMarkdownReport({ index, meta }));
      rows.push(row);
    }

    const metrics = Object.keys(rows[0]).filter((k) => k !== 'n');
    console.log('\n=== Core benchmark (median ms, lower is better) ===');
    console.log(['size', ...metrics].join('\t'));
    for (const row of rows) {
      console.log([row.n, ...metrics.map((m) => row[m].toFixed(2))].join('\t'));
    }

    // regression guards calibrated to ~10x the current median on this dev machine
    const at10k = rows.find((r) => r.n === 10000)!;
    const at50k = rows.find((r) => r.n === 50000)!;
    expect(at10k.flattenTree).toBeLessThan(300);
    expect(at10k.computeTaskCounts).toBeLessThan(100);
    expect(at10k.searchText).toBeLessThan(100);
    expect(at10k.planUrlCleanup).toBeLessThan(300);
    expect(at50k.flattenTree).toBeLessThan(1200);
    expect(at50k.buildReport).toBeLessThan(300);
    // 本 bench 数据集所有 URL 都带 utm_source（最坏情况）：countUrlCleanup ~17ms vs planUrlCleanup ~77ms
    expect(at50k.countUrlCleanup).toBeLessThan(40);
    expect(at50k.searchSite).toBeLessThan(5);
  });
});
