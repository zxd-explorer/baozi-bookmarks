import { describe, expect, it } from 'vitest';
import { flattenTree } from './tree';
import { isHostname, isHttpPrefix, planUrlReplace, replaceUrl } from './url-replace';
import type { TreeNode } from './types';

describe('replaceUrl', () => {
  it('replaces a prefix and keeps the rest', () => {
    const rule = { mode: 'prefix' as const, from: 'https://old.example.com/docs/', to: 'https://new.example.com/docs/' };
    expect(replaceUrl('https://old.example.com/docs/a?x=1#h', rule)).toBe('https://new.example.com/docs/a?x=1#h');
    expect(replaceUrl('https://other.example.com/docs/a', rule)).toBeNull();
    expect(replaceUrl('https://old.example.com/docs/', rule)).toBe('https://new.example.com/docs/');
  });

  it('replaces host exactly or including subdomains, keeping path/query/hash', () => {
    const exact = { mode: 'host' as const, from: 'old.example.com', to: 'new.example.com', includeSubdomains: false };
    expect(replaceUrl('https://old.example.com/p?a=1#h', exact)).toBe('https://new.example.com/p?a=1#h');
    expect(replaceUrl('https://sub.old.example.com/p', exact)).toBeNull();
    const sub = { ...exact, includeSubdomains: true };
    expect(replaceUrl('https://sub.old.example.com/p', sub)).toBe('https://sub.new.example.com/p');
    expect(replaceUrl('https://new.example.com/p', exact)).toBeNull();
  });

  it('rejects invalid input', () => {
    expect(replaceUrl('ftp://old.example.com/x', { mode: 'host', from: 'old.example.com', to: 'new.example.com', includeSubdomains: false })).toBeNull();
    expect(replaceUrl('https://old.example.com/x', { mode: 'prefix', from: 'not-a-url', to: 'https://new.example.com/' })).toBeNull();
  });

  it('validates helpers', () => {
    expect(isHttpPrefix('https://a.example/')).toBe(true);
    expect(isHttpPrefix('a.example')).toBe(false);
    expect(isHostname('old.example.com')).toBe(true);
    expect(isHostname('https://old.example.com')).toBe(false);
    expect(isHostname('localhost')).toBe(false);
  });
});

describe('planUrlReplace', () => {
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
            { id: 'a', title: 'A', url: 'https://old.example.com/1', parentId: '1' },
            { id: 'b', title: 'B', url: 'https://old.example.com/2?q=1', parentId: '1' },
            { id: 'c', title: 'C', url: 'https://keep.example.com/', parentId: '1' },
            { id: 'd', title: 'D', url: 'https://old.example.com/ignored', parentId: '1' },
          ],
        },
      ],
    },
  ];
  const index = flattenTree(tree);

  it('plans changes and skips ignored / unchanged', () => {
    const meta = { 'old.example.com/ignored': { ignored: true } };
    const plan = planUrlReplace(index, meta, { mode: 'host', from: 'old.example.com', to: 'new.example.com', includeSubdomains: false });
    expect(plan.changes.map((c) => c.id)).toEqual(['a', 'b']);
    expect(plan.changes[1].after).toBe('https://new.example.com/2?q=1');
    expect(plan.skippedIgnored).toBe(1);
  });

  it('counts matched but unchanged results as skipped', () => {
    const plan = planUrlReplace(index, {}, { mode: 'prefix', from: 'https://old.example.com/', to: 'https://old.example.com/' });
    expect(plan.changes).toHaveLength(0);
    expect(plan.skippedInvalid).toBe(3);
  });
});
