/// <reference lib="webworker" />
import { classifyError, classifyHttp, reasonForError, reasonForHttp } from '../core/scanner/classify';
import { hasCredentials, isIntranet, normalizeUrl } from '../core/url';
import type { CheckResult } from '../core/types';

export interface ScanConfig {
  concurrency: number;
  timeout: number;
  checkIntranet: boolean;
  followRedirects: boolean;
}

export interface ScanRequest extends ScanConfig {
  type: 'scan';
  items: { id: string; url: string }[];
}

export type ScanMessage =
  | { type: 'result'; id: string; result: CheckResult }
  | { type: 'progress'; done: number; total: number; url: string }
  | { type: 'done' };

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return '/';
  }
}

async function checkOne(url: string, cfg: ScanConfig): Promise<CheckResult> {
  const now = Date.now();
  if (!cfg.checkIntranet && isIntranet(url)) return { status: 'skipped', checkedAt: now, reasonCode: 'intranet' };
  if (hasCredentials(url)) return { status: 'skipped', checkedAt: now, reasonCode: 'credentials' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeout);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      redirect: cfg.followRedirects ? 'follow' : 'manual',
      signal: controller.signal,
      cache: 'no-store',
    });
    res.body?.cancel().catch(() => {});
    const status = classifyHttp(res.status);
    const original = normalizeUrl(url) ?? url;

    if (!cfg.followRedirects && res.type === 'opaqueredirect') {
      return { status: 'redirected', checkedAt: Date.now(), reasonCode: 'unknown' };
    }
    const finalUrl = res.url ? normalizeUrl(res.url) ?? res.url : undefined;
    if (status === 'ok' && finalUrl && finalUrl !== original) {
      if (pathOf(original) !== '/' && pathOf(finalUrl) === '/') {
        return { status: 'needs-review', code: res.status, finalUrl, checkedAt: Date.now(), reasonCode: 'homepage' };
      }
      if (url.startsWith('https://') && finalUrl.startsWith('http://')) {
        return { status: 'needs-review', code: res.status, finalUrl, checkedAt: Date.now(), reasonCode: 'insecure' };
      }
      return { status: 'redirected', code: res.status, finalUrl, checkedAt: Date.now(), reasonCode: 'unknown' };
    }
    return { status, code: res.status, finalUrl, checkedAt: Date.now(), reasonCode: reasonForHttp(res.status) };
  } catch (err) {
    const e = err as { name?: string; message?: string };
    return {
      status: classifyError(e),
      checkedAt: Date.now(),
      reason: e.message ?? e.name ?? 'error',
      reasonCode: reasonForError(e),
    };
  } finally {
    clearTimeout(timer);
  }
}

self.onmessage = async (event: MessageEvent<ScanRequest>) => {
  const raw = event.data;
  if (raw.type !== 'scan') return;
  const total = raw.items.length;
  let done = 0;
  let cursor = 0;
  const post = (m: ScanMessage) => self.postMessage(m);
  const runner = async () => {
    while (cursor < raw.items.length) {
      const item = raw.items[cursor++];
      const result = await checkOne(item.url, raw);
      done++;
      post({ type: 'result', id: item.id, result });
      post({ type: 'progress', done, total, url: item.url });
    }
  };
  const workers = Math.max(1, Math.min(raw.concurrency || 4, 16));
  await Promise.all(Array.from({ length: workers }, () => runner()));
  post({ type: 'done' });
};
