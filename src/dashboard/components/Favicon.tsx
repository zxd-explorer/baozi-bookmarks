import { useState } from 'react';

function hashHue(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

export function Favicon({ url, size = 20 }: { url: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const manifest =
    typeof chrome !== 'undefined'
      ? (chrome.runtime?.getManifest?.() as { browser_specific_settings?: unknown } | undefined)
      : undefined;
  // `_favicon/` 仅 Chromium 支持；Firefox 用字母头像兜底
  const canUseChrome = typeof chrome !== 'undefined' && !!chrome.runtime?.getURL && !manifest?.browser_specific_settings;
  const src = !failed && canUseChrome ? chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`) : '';
  if (src) {
    return (
      <img
        src={src}
        width={size}
        height={size}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="shrink-0 rounded"
        style={{ width: size, height: size }}
      />
    );
  }
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    host = '';
  }
  const hue = hashHue(host || url);
  const letter = (host[0] || '?').toUpperCase();
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded font-bold"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(9, Math.round(size * 0.5)),
        background: `hsl(${hue} 70% 88%)`,
        color: `hsl(${hue} 55% 30%)`,
      }}
    >
      {letter}
    </span>
  );
}
