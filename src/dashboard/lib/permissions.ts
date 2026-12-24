import { t } from '../../core/i18n';
import type { Settings } from '../../core/types';
import { isAiConfigured } from '../../core/ai/providers';
import { hasWebRequestPermission } from './redirect-chain';

export function isAiReady(settings: Settings): boolean {
  return isAiConfigured(settings.ai);
}

export async function ensureAiReady(settings: Settings, notify?: (message: string) => void): Promise<boolean> {
  if (!isAiReady(settings)) {
    notify?.(t('先去「AI 助手」页填好接口地址、密钥和模型名'));
    return false;
  }
  const ok = await requestHostPermission();
  if (!ok) {
    notify?.(t('没有拿到访问网站的权限，AI 功能用不了'));
    return false;
  }
  return true;
}

export async function hasHostPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.contains) return false;
  try {
    return await chrome.permissions.contains({ origins: ['<all_urls>'] });
  } catch {
    return false;
  }
}

/** 扫描权限：host（必须）+ optional webRequest（用于捕获真实跳转链，拒绝不影响扫描）。 */
export async function requestScanPermissions(): Promise<{ host: boolean; redirects: boolean }> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) return { host: true, redirects: false };
  // Firefox 要求 permissions.request 在用户手势回调内同步发起：之前不能有任何 await
  let pending: Promise<boolean>;
  try {
    pending = Promise.resolve(chrome.permissions.request({ origins: ['<all_urls>'], permissions: ['webRequest'] }));
  } catch {
    pending = Promise.resolve(false);
  }
  try {
    await pending;
  } catch {
    // 用户拒绝或环境不支持：以 contains 的最终状态为准
  }
  const host = await hasHostPermission();
  const redirects = host ? await hasWebRequestPermission() : false;
  return { host, redirects };
}

export async function requestHostPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) return true;
  try {
    return await chrome.permissions.request({ origins: ['<all_urls>'] });
  } catch {
    return false;
  }
}

export async function requestHistoryPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) return true;
  try {
    return await chrome.permissions.request({ permissions: ['history'] });
  } catch {
    return false;
  }
}
