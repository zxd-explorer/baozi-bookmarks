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
