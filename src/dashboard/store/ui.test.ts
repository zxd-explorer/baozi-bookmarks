import { describe, expect, it } from 'vitest';
import { appendToast, parseRoute, toHash, toastDuration, useUiStore } from './ui';

describe('route', () => {
  it('parses known routes', () => {
    expect(parseRoute('#/search')).toBe('overview');
    expect(parseRoute('#/scan')).toBe('scan');
    expect(parseRoute('#/settings')).toBe('settings');
  });

  it('falls back to overview', () => {
    expect(parseRoute('')).toBe('overview');
    expect(parseRoute('#/nope')).toBe('overview');
  });

  it('serializes hash', () => {
    expect(toHash('settings')).toBe('#/settings');
  });
});

describe('toasts', () => {
  it('keeps at most 5 toasts and replaces same text', () => {
    let list = [] as { id: number; text: string }[];
    for (let i = 0; i < 7; i++) list = appendToast(list, { id: i, text: `t${i}` });
    expect(list.map((t) => t.id)).toEqual([2, 3, 4, 5, 6]);
    list = appendToast(list, { id: 9, text: 't4' });
    expect(list.length).toBe(5);
    expect(list.filter((t) => t.text === 't4').length).toBe(1);
    expect(list.at(-1)?.id).toBe(9);
  });
});

describe('merged restore route', () => {
  it('maps legacy #/safety to transfer', () => {
    expect(parseRoute('#/safety')).toBe('transfer');
    expect(parseRoute('#/transfer')).toBe('transfer');
  });
});

describe('toast duration and focus', () => {
  it('action toasts last longer', () => {
    expect(toastDuration({ label: '撤销', run: () => {} })).toBe(8000);
    expect(toastDuration(undefined)).toBe(3200);
  });

  it('pushToast stores duration and hint without scheduling dismissal', () => {
    useUiStore.getState().pushToast('done', { label: '撤销', run: () => {} }, '已自动创建恢复点');
    const toast = useUiStore.getState().toasts.at(-1);
    expect(toast?.duration).toBe(8000);
    expect(toast?.hint).toBe('已自动创建恢复点');
    useUiStore.getState().dismissToast(toast!.id);
    expect(useUiStore.getState().toasts.some((x) => x.id === toast!.id)).toBe(false);
  });

  it('stores and clears focus target', () => {
    useUiStore.getState().setFocus({ kind: 'scan-group', group: 'dead', nonce: 1 });
    expect(useUiStore.getState().focus).toEqual({ kind: 'scan-group', group: 'dead', nonce: 1 });
    useUiStore.getState().setFocus(null);
    expect(useUiStore.getState().focus).toBeNull();
  });

  it('tracks per-route task progress and clears it', () => {
    const s = useUiStore.getState();
    s.setNavProgress('tags', { done: 1, total: 4 });
    expect(useUiStore.getState().navProgress.tags).toEqual({ done: 1, total: 4 });
    s.setNavProgress('tags', 'busy');
    expect(useUiStore.getState().navProgress.tags).toBe('busy');
    s.setNavProgress('tags', null);
    expect(useUiStore.getState().navProgress.tags).toBeUndefined();
  });
});

describe('confirm options', () => {
  it('stores bullets, sample and select callback', () => {
    let picked = '';
    useUiStore.getState().askConfirm('ok?', () => {}, true, {
      bullets: ['a', 'b'],
      sample: ['s1'],
      select: { label: 'target', value: 'x', options: [{ value: 'x', label: 'X' }], onChange: (v) => { picked = v; } },
    });
    const c = useUiStore.getState().confirm;
    expect(c?.danger).toBe(true);
    expect(c?.bullets).toEqual(['a', 'b']);
    expect(c?.sample).toEqual(['s1']);
    c?.select?.onChange('y');
    expect(picked).toBe('y');
    useUiStore.getState().closeConfirm();
    expect(useUiStore.getState().confirm).toBeNull();
  });

  it('stores last run summary', () => {
    useUiStore.getState().setLastRun({ deleted: 1, updated: 2, folders: 3, scoreBefore: 50, scoreAfter: 60 });
    expect(useUiStore.getState().lastRun?.scoreAfter).toBe(60);
    useUiStore.getState().setLastRun(null);
    expect(useUiStore.getState().lastRun).toBeNull();
  });
});
