import type { Settings } from '../../core/types';
import { isAiConfigured } from '../../core/ai/providers';

export function isAiReady(settings: Settings): boolean {
  return isAiConfigured(settings.ai);
}

export async function ensureAiReady(settings: Settings, notify?: (message: string) => void): Promise<boolean> {
  if (!isAiReady(settings)) {
    notify?.('先去「AI 助手」页填好接口地址、密钥和模型名');
    return false;
  }
  const ok = await requestHostPermission();
  if (!ok) {
    notify?.('没有拿到访问网站的权限，AI 功能用不了');
    return false;
  }
  return true;
}

export async function hasHostPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions) return false;
  return chrome.permissions.contains({ origins: ['<all_urls>'] });
}

export async function requestHostPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions) return true;
  return chrome.permissions.request({ origins: ['<all_urls>'] });
}

export async function hasHistoryPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions) return false;
  return chrome.permissions.contains({ permissions: ['history'] });
}

export async function requestHistoryPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions) return true;
  return chrome.permissions.request({ permissions: ['history'] });
}
