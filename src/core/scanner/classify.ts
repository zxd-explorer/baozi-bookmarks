import { t } from '../i18n';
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

function rawReasonLabel(code: ReasonCode): string {
  switch (code) {
    case 'not_found':
      return t('页面不存在');
    case 'gone':
      return t('页面已删除');
    case 'dns':
      return t('域名无法解析');
    case 'cert':
      return t('证书错误');
    case 'timeout':
      return t('超时');
    case 'refused':
      return t('连接失败');
    case 'vpn':
      return t('可能需要 VPN');
    case 'homepage':
      return t('跳到了首页');
    case 'loop':
      return t('无限跳转');
    case 'login':
      return t('需要登录');
    case 'rate_limit':
      return t('被限流');
    case 'server_error':
      return t('网站暂时故障');
    case 'forbidden':
      return t('请求被拒绝');
    case 'site_down':
      return t('整个网站当前无法访问');
    case 'insecure':
      return t('跳到了不安全的 http');
    case 'intranet':
      return t('内网地址');
    case 'credentials':
      return t('带登录凭据');
    default:
      return t('其他原因');
  }
}

/** 原因代码 → 当前语言文案（按需取，切换语言后立即生效）。 */
export function reasonLabel(code?: string): string {
  return rawReasonLabel(code && REASON_CODES.has(code as ReasonCode) ? (code as ReasonCode) : 'unknown');
}

const REASON_CODES = new Set<ReasonCode>([
  'not_found',
  'gone',
  'dns',
  'cert',
  'timeout',
  'refused',
  'vpn',
  'homepage',
  'loop',
  'login',
  'rate_limit',
  'server_error',
  'forbidden',
  'site_down',
  'insecure',
  'intranet',
  'credentials',
  'unknown',
]);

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
      return t('能正常打开');
    case 'redirected':
      return t('网址已搬家');
    case 'dead':
      return t('打不开');
    case 'needs-review':
      return t('待确认');
    case 'pending':
      return t('未检查');
    case 'skipped':
      return t('已跳过');
  }
}

export function shouldSkipScan(url: string, isIntranet: (u: string) => boolean, hasCreds: (u: string) => boolean): boolean {
  return isIntranet(url) || hasCreds(url);
}

export function reasonHint(code?: string): string {
  switch (code) {
    case 'not_found':
    case 'gone':
      return t('页面可能已删除，可删除或留档');
    case 'login':
      return t('可能需要登录，确认可用请点「其实能用」');
    case 'forbidden':
      return t('网站拒绝访问，确认可用请点「其实能用」');
    case 'rate_limit':
      return t('被网站限流，建议稍后重试');
    case 'timeout':
      return t('网络慢或服务器无响应，可稍后重新检测');
    case 'refused':
    case 'dns':
      return t('连不上网站，可能是网络或 VPN 问题');
    case 'server_error':
      return t('网站暂时故障，可稍后重试');
    case 'homepage':
      return t('跳到了首页，原页面可能已删除');
    case 'loop':
      return t('网址反复跳转，可能配置错误');
    case 'insecure':
      return t('跳到了不安全的 http 页面');
    case 'cert':
      return t('证书有问题，可能不安全');
    case 'intranet':
      return t('内网地址，已跳过');
    case 'credentials':
      return t('带登录凭据的链接，已跳过');
    default:
      return '';
  }
}
