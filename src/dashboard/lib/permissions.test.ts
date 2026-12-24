import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestScanPermissions } from './permissions';

afterEach(() => vi.unstubAllGlobals());

function stubChrome(granted: { host: boolean; webRequest: boolean }) {
  const request = vi.fn(() => {
    // 模拟用户授权：request 调用后 contains 返回已授权状态
    granted.host = true;
    granted.webRequest = true;
    return Promise.resolve(true);
  });
  const contains = vi.fn(async (q: { origins?: string[]; permissions?: string[] }) =>
    q.permissions?.includes('webRequest') ? granted.webRequest : granted.host,
  );
  vi.stubGlobal('chrome', { permissions: { request, contains } });
  return { request, contains };
}

describe('scan permissions', () => {
  it('calls permissions.request synchronously before any await (Firefox user gesture)', async () => {
    const granted = { host: false, webRequest: false };
    const { request } = stubChrome(granted);
    const pending = requestScanPermissions();
    // 关键断言：调用返回 Promise 之前 request 已同步发起
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith({ origins: ['<all_urls>'], permissions: ['webRequest'] });
    expect(await pending).toEqual({ host: true, redirects: true });
  });

  it('falls back to contains state when request rejects or is denied', async () => {
    const contains = vi.fn(async (q: { permissions?: string[] }) =>
      q.permissions?.includes('webRequest') ? false : true,
    );
    const request = vi.fn(() => Promise.reject(new Error('denied')));
    vi.stubGlobal('chrome', { permissions: { request, contains } });
    expect(await requestScanPermissions()).toEqual({ host: true, redirects: false });
  });
});
