import { describe, expect, it } from 'vitest';
import { flattenTree } from './tree';
import {
  countExcludedHosts,
  deselectId,
  isHostExcluded,
  isManualUsableCheck,
  parseExcludedHosts,
  selectStaleBookmarks,
} from './scan-select';
import type { MetaMap, TreeNode } from './types';

function makeIndex() {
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
            { id: 'a', title: 'A', url: 'https://a.example.com/1', parentId: '1', dateAdded: 1 },
            { id: 'b', title: 'B', url: 'https://sub.b.example.com/2', parentId: '1', dateAdded: 2 },
            { id: 'c', title: 'C', url: 'https://c.example.com/3', parentId: '1', dateAdded: 3 },
            { id: 'd', title: 'D', url: 'https://d.example.com/4', parentId: '1', dateAdded: 4 },
          ],
        },
      ],
    },
  ];
  return flattenTree(tree);
}

describe('isManualUsableCheck', () => {
  it('distinguishes manual usable (ok without HTTP code) from scanned ok', () => {
    expect(isManualUsableCheck({ status: 'ok', checkedAt: 1 })).toBe(true);
    expect(isManualUsableCheck({ status: 'ok', code: 200, checkedAt: 1 })).toBe(false);
    expect(isManualUsableCheck({ status: 'needs-review', checkedAt: 1 })).toBe(false);
    expect(isManualUsableCheck(undefined)).toBe(false);
  });
});

describe('parseExcludedHosts / isHostExcluded', () => {
  it('normalizes lines, commas, case and dedupes', () => {
    expect(parseExcludedHosts('Example.com\nhttps://sub.test/x, EXAMPLE.com; foo.bar')).toEqual([
      'example.com',
      'sub.test',
      'foo.bar',
    ]);
  });

  it('matches exact host and subdomains only', () => {
    expect(isHostExcluded('example.com', ['example.com'])).toBe(true);
    expect(isHostExcluded('a.example.com', ['example.com'])).toBe(true);
    expect(isHostExcluded('notexample.com', ['example.com'])).toBe(false);
  });
});

describe('selectStaleBookmarks', () => {
  const index = makeIndex();
  const meta: MetaMap = {
    'a.example.com/1': { check: { status: 'ok', checkedAt: 300 } },
    'sub.b.example.com/2': { check: { status: 'ok', checkedAt: 100 } },
    'c.example.com/3': { ignored: true, check: { status: 'ok', checkedAt: 1 } },
    // d has no check -> treated as never checked, first
  };

  it('prioritizes never checked and sorts by checkedAt ascending', () => {
    const list = selectStaleBookmarks(index, meta, 10);
    expect(list.map((b) => b.id)).toEqual(['d', 'b', 'a']);
  });

  it('skips ignored and excluded hosts (including subdomains)', () => {
    const list = selectStaleBookmarks(index, meta, 10, ['b.example.com']);
    expect(list.map((b) => b.id)).toEqual(['d', 'a']);
    const skipped = selectStaleBookmarks(index, meta, 10, ['example.com']);
    expect(skipped).toEqual([]);
  });

  it('honors limit', () => {
    expect(selectStaleBookmarks(index, meta, 1).map((b) => b.id)).toEqual(['d']);
    expect(selectStaleBookmarks(index, meta, 0)).toEqual([]);
  });

  it('counts distinct skipped hosts', () => {
    expect(countExcludedHosts(index, meta, ['example.com'])).toBe(3);
    expect(countExcludedHosts(index, meta, ['b.example.com'])).toBe(1);
  });
});

describe('deselectId', () => {
  it('removes only the given id and keeps the original set when absent', () => {
    const selected = new Set(['a', 'b']);
    const next = deselectId(selected, 'a');
    expect([...next]).toEqual(['b']);
    expect([...selected]).toEqual(['a', 'b']);
    expect(deselectId(selected, 'x')).toBe(selected);
  });
});
