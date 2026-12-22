import { describe, expect, it, vi, beforeEach } from 'vitest';

const state = vi.hoisted(() => ({
  undo: vi.fn(),
  pushToast: vi.fn(),
}));

vi.mock('../store/app', () => ({ useAppStore: { getState: () => ({ undo: state.undo }) } }));
vi.mock('../store/ui', () => ({ useUiStore: { getState: () => ({ pushToast: state.pushToast }) } }));

import { undoAll } from './undo-many';

beforeEach(() => {
  state.undo.mockReset();
  state.pushToast.mockReset();
});

describe('undoAll', () => {
  it('undoes in reverse order', async () => {
    state.undo.mockResolvedValue(undefined);
    const res = await undoAll(['a', 'b', 'c']);
    expect(state.undo.mock.calls.map((c) => c[0])).toEqual(['c', 'b', 'a']);
    expect(res).toEqual({ undone: 3, failed: 0 });
    expect(state.pushToast).not.toHaveBeenCalled();
  });

  it('keeps going after a failure and reports the count', async () => {
    state.undo.mockRejectedValueOnce(new Error('x')).mockResolvedValue(undefined);
    const res = await undoAll(['a', 'b']);
    expect(state.undo.mock.calls.map((c) => c[0])).toEqual(['b', 'a']);
    expect(res).toEqual({ undone: 1, failed: 1 });
    expect(state.pushToast).toHaveBeenCalledTimes(1);
  });
});
