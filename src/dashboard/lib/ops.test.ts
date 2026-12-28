import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearCheckForUrlChange, tagBookmarksWithRecord, undoRecord, updateBookmarkUrlWithRecord } from './ops';
import type { OpRecord } from '../../core/undo';

afterEach(() => {
  vi.unstubAllGlobals();
});

function metaOp(affected: OpRecord['affected']): OpRecord {
  return { id: 'op-meta', at: 1, action: 'meta', summary: 'meta', affected };
}

describe('undo meta ops', () => {
  it('restores ignored flag and keeps other meta fields', async () => {
    const op = metaOp([
      { before: { urlKey: 'example.com', ignored: false }, after: { urlKey: 'example.com', ignored: true } },
    ]);
    const { meta } = await undoRecord(op, { 'example.com': { ignored: true, tags: ['a'] } });
    expect(meta['example.com']).toEqual({ tags: ['a'] });
  });

  it('skips restoring ignored when the value changed after the op', async () => {
    const op = metaOp([
      { before: { urlKey: 'example.com', ignored: false }, after: { urlKey: 'example.com', ignored: true } },
    ]);
    const { meta } = await undoRecord(op, { 'example.com': { ignored: false } });
    expect(meta['example.com']).toEqual({ ignored: false });
  });

  it('restores check while leaving ignored untouched', async () => {
    const prev = { status: 'needs-review' as const, checkedAt: 1 };
    const next = { status: 'ok' as const, checkedAt: 2 };
    const op = metaOp([
      { before: { urlKey: 'example.com', check: prev }, after: { urlKey: 'example.com', check: next } },
    ]);
    const { meta } = await undoRecord(op, { 'example.com': { check: next, ignored: true } });
    expect(meta['example.com']).toEqual({ check: prev, ignored: true });
  });
});

describe('undo import ops', () => {
  it('removes imported bookmarks and newly created folders in reverse creation order', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    const removeTree = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('chrome', { bookmarks: { remove, removeTree } });
    const op: OpRecord = {
      id: 'op-import',
      at: 1,
      action: 'import',
      summary: 'import',
      affected: [
        { folderId: 'root', before: { parentId: 'bar', title: '导入的书签', isFolder: true }, after: null },
        { folderId: 'child', before: { parentId: 'root', title: 'A', isFolder: true }, after: null },
        { bookmarkId: 'b1', before: null, after: { url: 'https://a.com', title: 'A' } },
      ],
    };
    await undoRecord(op, {});
    expect(remove).toHaveBeenCalledWith('b1');
    expect(removeTree.mock.calls.map((c) => c[0])).toEqual(['child', 'root']);
  });
});

describe('tag cap', () => {
  it('caps tags at 12 via mergeTags and skips no-op writes', async () => {
    const b = { id: 'b1', parentId: 'p', title: 'A', url: 'https://a.com', urlKey: 'a.com', folderId: 'f', folderPath: 'p', folderDepth: 1 };
    const full = Array.from({ length: 12 }, (_, i) => `t${i}`);
    const res = await tagBookmarksWithRecord([b], { 'a.com': { tags: full } }, 'overflow');
    expect(res.meta['a.com'].tags).toEqual(full);
    expect(res.record.affected).toHaveLength(0);
    const res2 = await tagBookmarksWithRecord([b], { 'a.com': { tags: full.slice(0, 11) } }, 't11');
    expect(res2.meta['a.com'].tags).toHaveLength(12);
    expect(res2.record.affected).toHaveLength(1);
  });
});

describe('url update clears stale check', () => {
  it('clears old key and marks new key ok when verified', async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('chrome', { bookmarks: { update } });
    const b = { id: 'b1', parentId: 'p', title: 'A', url: 'https://old.example.com/x', urlKey: 'old.example.com/x', folderId: 'f', folderPath: 'p', folderDepth: 1 };
    const meta = { 'old.example.com/x': { check: { status: 'dead' as const, checkedAt: 1 } } };
    const res = await updateBookmarkUrlWithRecord(b, 'https://new.example.com/x', { meta, verifiedOk: true });
    expect(update).toHaveBeenCalledWith('b1', { url: 'https://new.example.com/x' });
    expect(res.metaRec).not.toBeNull();
    expect(res.meta['old.example.com/x']).toBeUndefined();
    expect(res.meta['new.example.com/x']?.check?.status).toBe('ok');
  });

  it('same urlKey clears check for manual edits and can be undone via meta op', async () => {
    const meta = { 'example.com/x': { check: { status: 'dead' as const, checkedAt: 1 } } };
    const res = clearCheckForUrlChange(meta, 'example.com/x', 'https://example.com/x', false);
    expect(res.record).not.toBeNull();
    expect(res.meta['example.com/x']).toBeUndefined();
    const undone = await undoRecord(res.record!, res.meta);
    expect(undone.meta['example.com/x']?.check?.status).toBe('dead');
  });
});

describe('tag undo ordering', () => {
  it('replays duplicate urlKey affected entries in reverse to original state', async () => {
    const op: OpRecord = {
      id: 'op-tag',
      at: 1,
      action: 'tag',
      summary: 'tag',
      affected: [
        { before: { urlKey: 'a.example', tags: [] }, after: { urlKey: 'a.example', tags: ['A'] } },
        { before: { urlKey: 'a.example', tags: ['A'] }, after: { urlKey: 'a.example', tags: ['A', 'B'] } },
      ],
    };
    const res = await undoRecord(op, { 'a.example': { tags: ['A', 'B'] } });
    expect(res.meta['a.example']?.tags).toEqual([]);
  });

  it('restores note and alias when present in before', async () => {
    const op: OpRecord = {
      id: 'op-note',
      at: 1,
      action: 'tag',
      summary: 'note',
      affected: [
        {
          before: { urlKey: 'a.example', note: 'old', alias: null },
          after: { urlKey: 'a.example', note: 'new', alias: 'Alias' },
        },
      ],
    };
    const res = await undoRecord(op, { 'a.example': { note: 'new', alias: 'Alias', tags: ['x'] } });
    expect(res.meta['a.example']).toEqual({ note: 'old', tags: ['x'] });
  });
});
