/// <reference lib="webworker" />
import { classifyError, classifyHttp } from '../core/scanner/classify';
import { hasCredentials, isIntranet, normalizeUrl } from '../core/url';
import type { CheckResult } from '../core/types';

export interface ScanRequest {
  type: 'scan';
  items: { id: string; url: string }[];
  concurrency: number;
  timeout: number;
}

export type ScanMessage =
  | { type: 'result'; id: string; result: CheckResult }
  | { type: 'progress'; done: number; total: number }
  | { type: 'done' };

async function checkOne(url: string, timeout: number): Promise<CheckResult> {
  const now = Date.now();
  if (isIntranet(url) || hasCredentials(url)) {
    return { status: 'skipped', checkedAt: now, reason: isIntranet(url) ? 'intranet' : 'credentials' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      redirect: 'follow',
      signal: controller.signal,
      cache: 'no-store',
    });
    res.body?.cancel().catch(() => {});
    const status = classifyHttp(res.status);
    const finalUrl = res.url ? normalizeUrl(res.url) ?? res.url : undefined;
    const original = normalizeUrl(url) ?? url;
    if (status === 'ok' && finalUrl && finalUrl !== original) {
      return { status: 'redirected', code: res.status, finalUrl, checkedAt: Date.now() };
    }
    return { status, code: res.status, finalUrl, checkedAt: Date.now() };
  } catch (err) {
    const e = err as { name?: string; message?: string };
    return { status: classifyError(e), checkedAt: Date.now(), reason: e.message ?? e.name ?? 'error' };
  } finally {
    clearTimeout(timer);
  }
}

self.onmessage = async (event: MessageEvent<ScanRequest>) => {
  const msg = event.data;
  if (msg.type !== 'scan') return;
  const total = msg.items.length;
  let done = 0;
  let cursor = 0;
  const post = (m: ScanMessage) => (self as unknown as Worker).postMessage(m);
  const worker = async () => {
    while (cursor < msg.items.length) {
      const item = msg.items[cursor++];
      const result = await checkOne(item.url, msg.timeout);
      done++;
      post({ type: 'result', id: item.id, result });
      post({ type: 'progress', done, total });
    }
  };
  const runners = Array.from({ length: Math.max(1, Math.min(msg.concurrency, 16)) }, () => worker());
  await Promise.all(runners);
  post({ type: 'done' });
};
