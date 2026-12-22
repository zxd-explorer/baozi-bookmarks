import { describe, expect, it } from 'vitest';
import {
  addSnapshot,
  diffSnapshot,
  mergeMetaOnRestore,
  exportSnapshot,
  parseSnapshot,
  renameSnapshot,
  snapshotFromIndex,
} from './snapshots';
import { flattenTree } from './tree';
import type { MetaMap, Snapshot, TreeNode } from './types';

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
              { id: 'a', title: 'A', url: 'https://a.example/', parentId: 'f1' },
              { id: 'b', title: 'B', url: 'https://b.example/', parentId: 'f1' },
            ],
          },
        ],
      },
    ],
  },
];

function snap(): Snapshot {
  const index = flattenTree(tree);
  const meta: MetaMap = { 'a.example': { tags: ['x'] } };
  return snapshotFromIndex(index, meta, tree, '手动创建');
}

describe('snapshot exchange', () => {
  it('exports and parses roundtrip with format/version', () => {
    const s = snap();
    const text = exportSnapshot(s);
    const raw = JSON.parse(text);
    expect(raw.format).toBe('baozi-snapshot');
    expect(raw.version).toBe(1);
    expect(parseSnapshot(text)).toEqual(s);
  });

  it('rejects broken JSON or wrong format/version/structure', () => {
    expect(() => parseSnapshot('{oops')).toThrow();
    expect(() => parseSnapshot(JSON.stringify({ format: 'x', version: 1, snapshot: snap() }))).toThrow();
    expect(() => parseSnapshot(JSON.stringify({ format: 'baozi-snapshot', version: 2, snapshot: snap() }))).toThrow();
    const bad = JSON.parse(exportSnapshot(snap()));
    bad.snapshot.tree = 'no';
    expect(() => parseSnapshot(JSON.stringify(bad))).toThrow();
    bad.snapshot.tree = [];
    bad.snapshot.id = '';
    expect(() => parseSnapshot(JSON.stringify(bad))).toThrow();
  });

  it('renames snapshot summary by id', () => {
    const a = snap();
    const b = { ...snap(), id: 'other' };
    const list = renameSnapshot([a, b], a.id, '新名字');
    expect(list[0].summary).toBe('新名字');
    expect(list[1].summary).toBe(b.summary);
  });

  it('addSnapshot truncates to 10', () => {
    let list: Snapshot[] = [];
    for (let i = 0; i < 12; i++) list = addSnapshot(list, { ...snap(), id: `s${i}`, createdAt: i });
    expect(list).toHaveLength(10);
    expect(list[0].id).toBe('s11');
  });
});

describe('diffSnapshot', () => {
  it('counts added, removed, changed and meta changes', () => {
    const s = snap();
    const nextTree: TreeNode[] = [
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
                  { id: 'a', title: 'A renamed', url: 'https://a.example/', parentId: 'f1' },
                  { id: 'c', title: 'C', url: 'https://c.example/', parentId: 'f1' },
                ],
              },
            ],
          },
        ],
      },
    ];
    const index = flattenTree(nextTree);
    const meta: MetaMap = { 'a.example': { tags: ['x'] }, 'c.example': { tags: ['y'] } };
    const d = diffSnapshot(s, index, meta);
    expect(d.added).toBe(1); // b missing now -> restore adds
    expect(d.removed).toBe(1); // c not in snapshot -> restore removes
    expect(d.changed).toBe(1); // a title differs
    expect(d.metaChanged).toBe(1); // c.example extra
  });

  it('counts a parent folder move as changed', () => {
    const s = snap();
    const movedTree: TreeNode[] = JSON.parse(JSON.stringify(tree));
    const barChildren = movedTree[0].children![0].children!;
    const folderNode = barChildren[0];
    const moved = folderNode.children!.shift()!;
    barChildren.push({ id: 'f2', title: '归档', parentId: '1', children: [moved] });
    const d = diffSnapshot(s, flattenTree(movedTree), s.meta);
    expect(d.changed).toBe(1);
  });
});

describe('mergeMetaOnRestore', () => {
  it('keeps newer check result and unions tags', () => {
    const current = {
      'a.example': {
        tags: ['local'],
        check: { status: 'ok' as const, checkedAt: 20 },
        ignored: true,
        visits: 9,
      },
    };
    const snapshot = {
      'a.example': {
        tags: ['snap'],
        check: { status: 'dead' as const, checkedAt: 10 },
        note: 'old',
      },
    };
    const merged = mergeMetaOnRestore(current, snapshot);
    expect(merged['a.example']?.tags?.sort()).toEqual(['local', 'snap']);
    expect(merged['a.example']?.check?.status).toBe('ok');
    expect(merged['a.example']?.ignored).toBe(true);
    expect(merged['a.example']?.visits).toBe(9);
    expect(merged['a.example']?.note).toBe('old');
  });

  it('uses snapshot check when snapshot is newer and keeps current when snapshot lacks check', () => {
    const current = { 'b.example': { check: { status: 'ok' as const, checkedAt: 10 } } };
    const snapshot = { 'b.example': { check: { status: 'dead' as const, checkedAt: 30 } }, 'c.example': { tags: ['x'] } };
    const merged = mergeMetaOnRestore(current, snapshot);
    expect(merged['b.example']?.check?.status).toBe('dead');
    const keep = mergeMetaOnRestore(current, { 'b.example': { tags: ['t'] } });
    expect(keep['b.example']?.check?.status).toBe('ok');
  });
});
