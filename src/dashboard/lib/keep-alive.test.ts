import { describe, expect, it } from 'vitest';
import { syncKeepAlive, type KeepAliveState } from './keep-alive';

function initial(route: KeepAliveState['mounted'][number]): KeepAliveState {
  return { mounted: [route], hadTask: {}, keepUntilVisit: new Set() };
}

describe('syncKeepAlive', () => {
  it('unmounts taskless hidden pages immediately', () => {
    let s = initial('tags');
    s = syncKeepAlive(s, 'organize', {});
    expect(s.mounted).toEqual(['organize']);
  });

  it('keeps a hidden page mounted while its task runs and after it finishes until visited', () => {
    let s = initial('organize');
    // 启动任务后跳到别的页面
    s = syncKeepAlive(s, 'overview', { organize: { done: 1, total: 10 } });
    expect(s.mounted).toEqual(['organize', 'overview']);
    // 任务在隐藏期间完成
    s = syncKeepAlive(s, 'overview', {});
    expect(s.mounted).toEqual(['organize', 'overview']);
    // 回来查看后保留；再离开时无任务则卸载
    s = syncKeepAlive(s, 'organize', {});
    expect(s.mounted).toEqual(['organize']);
    s = syncKeepAlive(s, 'overview', {});
    expect(s.mounted).toEqual(['overview']);
  });

  it('caps completed hidden pages kept until revisited', () => {
    let s = initial('overview');
    const routes = ['tags', 'organize', 'rules', 'timeline', 'transfer', 'share', 'ai', 'duplicates'] as const;
    let evicted = 0;
    for (const r of routes) {
      s = syncKeepAlive(s, r, { [r]: true });
      s = syncKeepAlive(s, 'overview', { [r]: true });
      s = syncKeepAlive(s, 'overview', {});
      evicted += s.evicted?.length ?? 0;
    }
    expect(s.keepUntilVisit.size).toBe(6);
    expect(s.mounted.length).toBe(7);
    expect(evicted).toBe(2);
  });

  it('does not count a revived hidden task toward the kept-until-visit cap', () => {
    let s: KeepAliveState = {
      mounted: ['tags', 'overview'],
      hadTask: { tags: false, overview: false },
      keepUntilVisit: new Set(['tags']),
    };
    s = syncKeepAlive(s, 'overview', { tags: { done: 1, total: 2 } });
    expect(s.keepUntilVisit.has('tags')).toBe(false);
    expect(s.mounted).toEqual(['tags', 'overview']);
    expect(s.evicted).toBeUndefined();
  });

  it('drops a completed background page after the visit leaves it', () => {
    let s: KeepAliveState = {
      mounted: ['tags', 'overview'],
      hadTask: { tags: true, overview: false },
      keepUntilVisit: new Set(),
    };
    s = syncKeepAlive(s, 'overview', {});
    expect(s.mounted).toEqual(['tags', 'overview']);
    s = syncKeepAlive(s, 'tags', {});
    expect(s.mounted).toEqual(['tags']);
    s = syncKeepAlive(s, 'overview', {});
    expect(s.mounted).toEqual(['overview']);
  });
});
