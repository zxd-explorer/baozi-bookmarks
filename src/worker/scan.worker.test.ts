import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScanMessage } from './scan.worker';

interface WorkerSelf {
  onmessage: ((event: { data: unknown }) => Promise<void> | void) | null;
  postMessage: (msg: ScanMessage) => void;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function loadWorker() {
  const posted: ScanMessage[] = [];
  const selfMock: WorkerSelf = {
    onmessage: null,
    postMessage: (msg) => posted.push(msg),
  };
  vi.stubGlobal('self', selfMock);
  await import('./scan.worker');
  return { selfMock, posted };
}

const baseConfig = { concurrency: 2, timeout: 3000, checkIntranet: false, followRedirects: true };

describe('scan worker', () => {
  it('skips intranet/credential URLs and reports ok, redirected and done messages', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'https://redirect.example.com/start') {
        return new Response(null, { status: 302, headers: { location: 'https://final.example.com/final' } });
      }
      return new Response('ok', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { selfMock, posted } = await loadWorker();
    await selfMock.onmessage!({
      data: {
        type: 'scan',
        ...baseConfig,
        items: [
          { id: 'intranet', url: 'http://192.168.1.2/admin' },
          { id: 'cred', url: 'https://user:pass@example.com/' },
          { id: 'ok', url: 'https://ok.example.com/' },
          { id: 'redir', url: 'https://redirect.example.com/start' },
        ],
      },
    });
    const results = posted.filter((m): m is Extract<ScanMessage, { type: 'result' }> => m.type === 'result');
    expect(results).toHaveLength(4);
    const byId = Object.fromEntries(results.map((r) => [r.id, r.result]));
    expect(byId.intranet).toMatchObject({ status: 'skipped', reasonCode: 'intranet' });
    expect(byId.cred).toMatchObject({ status: 'skipped', reasonCode: 'credentials' });
    expect(byId.ok).toMatchObject({ status: 'ok', code: 200 });
    expect(byId.redir).toMatchObject({
      status: 'redirected',
      code: 200,
      finalUrl: 'https://final.example.com/final',
    });
    expect(posted.some((m) => m.type === 'progress' && m.done === 4 && m.total === 4)).toBe(true);
    expect(posted.at(-1)).toEqual({ type: 'done' });
    // 被跳过/凭据 URL 不发起网络请求
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('skips a redirect whose next hop is an intranet address', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://10.0.0.1/' } }));
    vi.stubGlobal('fetch', fetchMock);
    const { selfMock, posted } = await loadWorker();
    await selfMock.onmessage!({
      data: {
        type: 'scan',
        ...baseConfig,
        items: [{ id: 'a', url: 'https://a.example.com/' }],
      },
    });
    const result = posted.find((m): m is Extract<ScanMessage, { type: 'result' }> => m.type === 'result')!;
    expect(result.result).toMatchObject({ status: 'skipped', reasonCode: 'intranet' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops following after too many redirects', async () => {
    let n = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        n++;
        return new Response(null, { status: 302, headers: { location: `https://loop${n}.example.com/` } });
      }),
    );
    const { selfMock, posted } = await loadWorker();
    await selfMock.onmessage!({
      data: { type: 'scan', ...baseConfig, items: [{ id: 'loop', url: 'https://loop.example.com/' }] },
    });
    const result = posted.find((m): m is Extract<ScanMessage, { type: 'result' }> => m.type === 'result')!;
    expect(result.result).toMatchObject({ status: 'needs-review', reasonCode: 'loop' });
  });
});
