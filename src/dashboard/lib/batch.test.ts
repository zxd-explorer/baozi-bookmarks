import { describe, expect, it } from 'vitest';
import { runBatch } from './batch';

describe('runBatch', () => {
  it('collects results in input order with concurrency', async () => {
    const started: number[] = [];
    const res = await runBatch([30, 10, 20, 0], {
      concurrency: 2,
      throttleMs: 0,
      worker: async (ms, i) => {
        started.push(i);
        await new Promise((r) => setTimeout(r, ms));
        return i;
      },
    });
    expect(res.results).toEqual([0, 1, 2, 3]);
    expect(res.processed).toBe(4);
    expect(res.cancelled).toBe(false);
    expect(started.slice(0, 2).sort()).toEqual([0, 1]);
  });

  it('reports monotonic progress ending at total', async () => {
    const progress: number[] = [];
    await runBatch([1, 2, 3], {
      concurrency: 2,
      throttleMs: 0,
      worker: async (n) => n,
      onProgress: (done) => progress.push(done),
    });
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(3);
    for (let i = 1; i < progress.length; i++) expect(progress[i]).toBeGreaterThanOrEqual(progress[i - 1]);
  });

  it('stops scheduling after cancel and keeps processed results', async () => {
    const controller = new AbortController();
    const ran: number[] = [];
    const res = await runBatch([1, 2, 3, 4], {
      concurrency: 1,
      signal: controller.signal,
      throttleMs: 0,
      worker: async (n) => {
        ran.push(n);
        if (n === 1) controller.abort();
        return n * 10;
      },
    });
    expect(ran).toEqual([1]);
    expect(res.processed).toBe(1);
    expect(res.cancelled).toBe(true);
    expect(res.results).toEqual([10, undefined, undefined, undefined]);
    expect(res.failed).toBe(0);
  });

  it('isolates worker failures and continues remaining items', async () => {
    const res = await runBatch([1, 2, 3], {
      concurrency: 2,
      throttleMs: 0,
      worker: async (n) => {
        if (n === 2) throw new Error('boom');
        return n * 10;
      },
    });
    expect(res.processed).toBe(2);
    expect(res.failed).toBe(1);
    expect(res.errors).toHaveLength(1);
    expect(res.results).toEqual([10, undefined, 30]);
    expect(res.cancelled).toBe(false);
  });
});
