import { normalizeUrl } from './url';

/** 规范化跳转链：去重连续相同项，尽量按 normalizeUrl 归一（去 hash/跟踪参数/凭据）。 */
export function normalizeRedirectChain(chain: string[]): string[] {
  const out: string[] = [];
  for (const raw of chain) {
    if (!raw) continue;
    const norm = normalizeUrl(raw) ?? raw.trim();
    if (!norm) continue;
    if (out[out.length - 1] !== norm) out.push(norm);
  }
  return out;
}
