import { describe, expect, it } from 'vitest';
import { flattenTree } from './tree';
import { pickNextStep } from './next-step';
import { buildCleanupSteps } from './tasks';
import type { MetaMap, TreeNode } from './types';

function tree(children: TreeNode[]): TreeNode[] {
  return [{ id: '0', title: '', children: [{ id: '1', title: '书签栏', parentId: '0', children }] }];
}
function folder(id: string, title: string, parentId: string, children: TreeNode[]): TreeNode {
  return { id, title, parentId, children };
}
function bm(id: string, url: string, parentId: string): TreeNode {
  return { id, title: id, url, parentId };
}
function metaFor(
  index: ReturnType<typeof flattenTree>,
  status: 'ok' | 'dead' | 'redirected' | 'needs-review',
  tags: string[] = ['t'],
): MetaMap {
  const meta: MetaMap = {};
  for (const b of index.bookmarks) meta[b.urlKey] = { check: { status, checkedAt: 1 }, tags };
  return meta;
}

describe('pickNextStep', () => {
  it('1. unscanned first', () => {
    const index = flattenTree(tree([folder('f1', '开发', '1', [bm('a', 'https://a.example/', 'f1')])]));
    const step = pickNextStep(index, {});
    expect(step?.id).toBe('scan');
    expect(step?.action).toBe('scan');
    expect(step?.count).toBe(1);
  });

  it('2. broken', () => {
    const index = flattenTree(tree([folder('f1', '开发', '1', [bm('a', 'https://a.example/', 'f1')])]));
    const step = pickNextStep(index, metaFor(index, 'dead'));
    expect(step?.id).toBe('broken');
    expect(step?.focus).toEqual({ kind: 'scan-group', group: 'dead' });
  });

  it('3. redirected', () => {
    const index = flattenTree(tree([folder('f1', '开发', '1', [bm('a', 'https://a.example/', 'f1')])]));
    const step = pickNextStep(index, metaFor(index, 'redirected'));
    expect(step?.id).toBe('redirected');
    expect(step?.focus).toEqual({ kind: 'scan-group', group: 'redirected' });
  });

  it('4. duplicates', () => {
    const index = flattenTree(
      tree([folder('f1', '开发', '1', [bm('a', 'https://a.example/', 'f1'), bm('b', 'https://a.example/', 'f1')])]),
    );
    const step = pickNextStep(index, metaFor(index, 'ok'));
    expect(step?.id).toBe('duplicates');
    expect(step?.route).toBe('duplicates');
  });

  it('5. empty or single folders', () => {
    const index = flattenTree(
      tree([folder('f1', '开发', '1', [bm('a', 'https://a.example/', 'f1')]), folder('f2', '空', '1', [])]),
    );
    const step = pickNextStep(index, metaFor(index, 'ok'));
    expect(step?.id).toBe('folders');
    expect(step?.count).toBeGreaterThan(0);
  });

  it('6. bar top level over limit', () => {
    const children: TreeNode[] = [];
    for (let i = 0; i < 51; i++) children.push(bm(`b${i}`, `https://x${i}.example/`, '1'));
    const index = flattenTree(tree(children));
    const step = pickNextStep(index, metaFor(index, 'ok'));
    expect(step?.id).toBe('bar');
    expect(step?.action).toBe('archive-bar');
    expect(step?.focus).toEqual({ kind: 'folder', id: '__bar__' });
  });

  it('7. deep bookmarks', () => {
    const t = tree([
      folder('f1', '开发', '1', [
        bm('a', 'https://a.example/', 'f1'),
        bm('b', 'https://b.example/', 'f1'),
        folder('f2', '前端', 'f1', [bm('c', 'https://c.example/', 'f2'), bm('d', 'https://d.example/', 'f2')]),
      ]),
    ]);
    const idx = flattenTree(t);
    const step = pickNextStep(idx, metaFor(idx, 'ok'));
    expect(step?.id).toBe('deep');
    expect(step?.route).toBe('folders');
  });

  it('8. unclassified', () => {
    const index = flattenTree(tree([bm('a', 'https://a.example/', '1'), bm('b', 'https://b.example/', '1')]));
    const step = pickNextStep(index, metaFor(index, 'ok', []));
    expect(step?.id).toBe('unclassified');
    expect(step?.route).toBe('tags');
  });

  it('9. needs review', () => {
    const index = flattenTree(
      tree([folder('f1', '开发', '1', [bm('a', 'https://a.example/', 'f1'), bm('b', 'https://b.example/', 'f1')])]),
    );
    const step = pickNextStep(index, metaFor(index, 'needs-review'));
    expect(step?.id).toBe('needs-review');
    expect(step?.focus).toEqual({ kind: 'scan-group', group: 'needs-review' });
  });

  it('10. all clean returns null', () => {
    const index = flattenTree(
      tree([folder('f1', '开发', '1', [bm('a', 'https://a.example/', 'f1'), bm('b', 'https://b.example/', 'f1')])]),
    );
    expect(pickNextStep(index, metaFor(index, 'ok'))).toBeNull();
  });
});

describe('buildCleanupSteps', () => {
  it('returns six steps in fixed order with inline flags', () => {
    const index = flattenTree(
      tree([
        folder('f1', '开发', '1', [
          bm('a', 'https://a.example/', 'f1'),
          bm('b', 'https://a.example/', 'f1'),
        ]),
        folder('f2', '空', '1', []),
      ]),
    );
    const steps = buildCleanupSteps(index, metaFor(index, 'ok', []));
    expect(steps.map((s) => s.id)).toEqual(['scan', 'duplicates', 'folders', 'bar', 'deep', 'tags']);
    expect(steps.map((s) => s.canRunInline)).toEqual([false, true, true, true, false, false]);
    const byId = Object.fromEntries(steps.map((s) => [s.id, s]));
    expect(byId.duplicates.count).toBe(1);
    expect(byId.folders.count).toBe(1);
    expect(byId.duplicates.done).toBe(false);
    expect(byId.bar.done).toBe(true);
    expect(byId.scan.done).toBe(true);
    expect(byId.scan.reason).toContain('已处理完');
    expect(byId.duplicates.reason).toContain('不清理');
  });

  it('marks every step done when clean', () => {
    const index = flattenTree(
      tree([folder('f1', '开发', '1', [bm('a', 'https://a.example/', 'f1'), bm('b', 'https://b.example/', 'f1')])]),
    );
    const meta = metaFor(index, 'ok', ['t']);
    const steps = buildCleanupSteps(index, meta);
    expect(steps.every((s) => s.done)).toBe(true);
    expect(steps.every((s) => s.count === 0)).toBe(true);
  });
});
