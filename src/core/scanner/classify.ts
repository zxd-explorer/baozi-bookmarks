import type { CheckStatus } from '../types';

export type ReasonCode =
  | 'not_found'
  | 'gone'
  | 'dns'
  | 'cert'
  | 'timeout'
  | 'refused'
  | 'vpn'
  | 'homepage'
  | 'loop'
  | 'login'
  | 'rate_limit'
  | 'server_error'
  | 'forbidden'
  | 'site_down'
  | 'insecure'
  | 'intranet'
  | 'credentials'
  | 'unknown';

export const REASON_LABELS: Record<ReasonCode, string> = {
  not_found: '页面不存在',
  gone: '页面已删除',
  dns: '域名无法解析',
  cert: '证书错误',
  timeout: '超时',
  refused: '连接失败',
  vpn: '可能需要 VPN',
  homepage: '跳到了首页',
  loop: '无限跳转',
  login: '需要登录',
  rate_limit: '被限流',
  server_error: '网站暂时故障',
  forbidden: '请求被拒绝',
  site_down: '整个网站当前无法访问',
  insecure: '跳到了不安全的 http',
  intranet: '内网地址',
  credentials: '带登录凭据',
  unknown: '其他原因',
};

export function reasonLabel(code?: string): string {
  if (code && code in REASON_LABELS) return REASON_LABELS[code as ReasonCode];
  return REASON_LABELS.unknown;
}

export function classifyHttp(status: number): CheckStatus {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 404 || status === 410) return 'dead';
  return 'needs-review';
}

export function reasonForHttp(status: number): ReasonCode {
  if (status === 404) return 'not_found';
  if (status === 410) return 'gone';
  if (status === 401) return 'login';
  if (status === 403) return 'forbidden';
  if (status === 429) return 'rate_limit';
  if (status >= 500) return 'server_error';
  return 'unknown';
}

export function classifyError(err: { name?: string; message?: string }): CheckStatus {
  if (err.name === 'AbortError' || err.name === 'TimeoutError') return 'needs-review';
  return 'dead';
}

export function reasonForError(err: { name?: string; message?: string }): ReasonCode {
  if (err.name === 'AbortError' || err.name === 'TimeoutError') return 'timeout';
  const msg = (err.message ?? '').toLowerCase();
  if (msg.includes('cert') || msg.includes('ssl') || msg.includes('tls')) return 'cert';
  if (msg.includes('name_not_resolved') || msg.includes('err_name')) return 'dns';
  if (msg.includes('redirect')) return 'loop';
  return 'refused';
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

export function reasonHint(code?: string): string {
  switch (code) {
    case 'not_found':
    case 'gone':
      return '页面可能已删除，可删除或留档';
    case 'login':
      return '可能需要登录，确认可用请点「其实能用」';
    case 'forbidden':
      return '网站拒绝访问，确认可用请点「其实能用」';
    case 'rate_limit':
      return '被网站限流，建议稍后重试';
    case 'timeout':
      return '网络慢或服务器无响应，可稍后重新检测';
    case 'refused':
    case 'dns':
      return '连不上网站，可能是网络或 VPN 问题';
    case 'server_error':
      return '网站暂时故障，可稍后重试';
    case 'homepage':
      return '跳到了首页，原页面可能已删除';
    case 'loop':
      return '网址反复跳转，可能配置错误';
    case 'insecure':
      return '跳到了不安全的 http 页面';
    case 'cert':
      return '证书有问题，可能不安全';
    case 'intranet':
      return '内网地址，已跳过';
    case 'credentials':
      return '带登录凭据的链接，已跳过';
    default:
      return '';
  }
}
