import type { CheckStatus } from './types';

export interface ScanDiff {
  newDead: number;
  newRedirected: number;
  newNeedsReview: number;
  recovered: number;
  unchanged: number;
}

/** 对比扫描前后状态：新增的问题、之前有问题现在正常的（recovered）、未变化。 */
export function summarizeScanDiff(
  before: Record<string, CheckStatus | undefined>,
  results: Record<string, { status: CheckStatus }>,
): ScanDiff {
  let newDead = 0;
  let newRedirected = 0;
  let newNeedsReview = 0;
  let recovered = 0;
  let unchanged = 0;
  for (const [id, res] of Object.entries(results)) {
    const prev = before[id];
    const wasProblem = prev === 'dead' || prev === 'redirected' || prev === 'needs-review';
    if (res.status === 'dead' && prev !== 'dead') newDead++;
    else if (res.status === 'redirected' && prev !== 'redirected') newRedirected++;
    else if (res.status === 'needs-review' && prev !== 'needs-review') newNeedsReview++;
    if (wasProblem && res.status === 'ok') recovered++;
    if ((prev ?? 'ok') === res.status) unchanged++;
  }
  return { newDead, newRedirected, newNeedsReview, recovered, unchanged };
}
