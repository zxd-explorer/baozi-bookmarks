const TRACKING_PATTERNS: RegExp[] = [
  /^utm_/i,
  /^fbclid$/i,
  /^gclid$/i,
  /^msclkid$/i,
  /^yclid$/i,
  /^igshid$/i,
  /^mc_cid$/i,
  /^mc_eid$/i,
  /^_ga$/i,
];

export function isTrackingParam(key: string): boolean {
  return TRACKING_PATTERNS.some((r) => r.test(key));
}

function parseHttpUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  return u;
}

function dropTracking(u: URL): void {
  for (const key of [...u.searchParams.keys()]) {
    if (isTrackingParam(key)) u.searchParams.delete(key);
  }
}

export function stripTracking(raw: string): string {
  const u = parseHttpUrl(raw);
  if (!u) return raw;
  dropTracking(u);
  return u.toString();
}

export function normalizeUrl(raw: string): string | null {
  const u = parseHttpUrl(raw);
  if (!u) return null;
  u.hash = '';
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
  dropTracking(u);
  const path = u.pathname.replace(/\/+$/, '');
  const query = u.search;
  const base = `${u.protocol}//${u.host}${path === '' ? '' : path}`;
  return `${base}${query}`;
}

export function urlKey(raw: string): string | null {
  const u = parseHttpUrl(raw);
  if (!u) return null;
  u.hash = '';
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
  dropTracking(u);
  const path = u.pathname.replace(/\/+$/, '');
  const params = [...u.searchParams.entries()].sort(([ak, av], [bk, bv]) =>
    ak === bk ? av.localeCompare(bv) : ak.localeCompare(bk),
  );
  const query = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `${u.host}${path}${query ? `?${query}` : ''}`;
}

export function hasCredentials(raw: string): boolean {
  const u = parseHttpUrl(raw);
  if (!u) return false;
  return u.username !== '' || u.password !== '';
}

export function isIntranet(raw: string): boolean {
  const u = parseHttpUrl(raw);
  if (!u) return false;
  const rawHost = u.hostname.toLowerCase();
  const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  if (host === 'localhost' || host === '::1') return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan')) return true;
  if (host.includes(':') && (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('::ffff:'))) return true;
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 127) return true;
    return false;
  }
  if (!host.includes('.')) return true;
  return false;
}

export function hostOf(raw: string): string {
  const u = parseHttpUrl(raw);
  return u ? u.hostname.toLowerCase() : '';
}
