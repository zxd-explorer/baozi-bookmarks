import { t } from '../../core/i18n';

export interface RunBatchOptions<T, R> {
  concurrency?: number;
  worker: (item: T, index: number) => Promise<R>;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
  throttleMs?: number;
}

export interface RunBatchResult<R> {
  results: (R | undefined)[];
  /** 成功完成的数量（与 processed 不同：失败项计入 failed 不计入 processed）。 */
  processed: number;
  cancelled: boolean;
  failed: number;
  errors: unknown[];
}

/**
 * 并发批处理：可取消、进度节流（默认 100ms）、结果按输入顺序收集。
 * 取消后正在执行的任务允许完成并返回结果，不再领取新任务（已处理部分不丢）。
 * 单个 worker 抛错不会中断整批：继续处理其余项，失败数量与错误记录在返回值中。
 */
export async function runBatch<T, R>(items: T[], opts: RunBatchOptions<T, R>): Promise<RunBatchResult<R>> {
  const total = items.length;
  const results = new Array<R | undefined>(total);
  if (total === 0) {
    opts.onProgress?.(0, 0);
    return { results, processed: 0, cancelled: false, failed: 0, errors: [] };
  }
  const concurrency = Math.max(1, Math.min(opts.concurrency ?? 4, total));
  const throttle = opts.throttleMs ?? 100;
  let next = 0;
  let finished = 0;
  let processed = 0;
  let failed = 0;
  let cancelled = false;
  const errors: unknown[] = [];
  let lastReport = 0;

  const report = (force = false): void => {
    if (!opts.onProgress) return;
    const now = Date.now();
    if (force || now - lastReport >= throttle) {
      lastReport = now;
      opts.onProgress(finished, total);
    }
  };
  report(true);

  const runOne = async (): Promise<void> => {
    while (true) {
      if (opts.signal?.aborted) {
        cancelled = true;
        return;
      }
      const index = next++;
      if (index >= total) return;
      try {
        const value = await opts.worker(items[index], index);
        results[index] = value;
        processed++;
      } catch (err) {
        failed++;
        errors.push(err);
      }
      finished++;
      report();
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => runOne()));
  if (opts.signal?.aborted) cancelled = true;
  report(true);
  return { results, processed, cancelled, failed, errors };
}


/** 批处理出现失败项时提示；没有失败不打扰。 */
export function reportBatchFailures(failed: number, processed: number, pushToast: (text: string) => void): void {
  if (failed > 0) pushToast(t('有 {v0} 条处理失败，已完成 {v1} 条', { v0: failed, v1: processed }));
}
