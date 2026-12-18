import type { CheckStatus } from '../types';

export function classifyHttp(status: number): CheckStatus {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 404 || status === 410) return 'dead';
  return 'needs-review';
}

export function classifyError(err: { name?: string; message?: string }): CheckStatus {
  if (err.name === 'AbortError' || err.name === 'TimeoutError') return 'needs-review';
  return 'dead';
}

export function statusLabel(status: CheckStatus): string {
  switch (status) {
    case 'ok':
      return '能正常打开';
    case 'redirected':
      return '网址已搬家';
    case 'dead':
      return '打不开';
    case 'needs-review':
      return '待确认';
    case 'pending':
      return '未检查';
    case 'skipped':
      return '已跳过';
  }
}

export function shouldSkipScan(url: string, isIntranet: (u: string) => boolean, hasCreds: (u: string) => boolean): boolean {
  return isIntranet(url) || hasCreds(url);
}
