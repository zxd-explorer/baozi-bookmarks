const TRACKING_EXACT = new Set(['fbclid', 'gclid', 'msclkid', 'yclid', 'igshid', 'mc_cid', 'mc_eid', '_ga']);

export function isTrackingParam(key: string): boolean {
  const k = key.toLowerCase();
  return k.startsWith('utm_') || TRACKING_EXACT.has(k);
}

export function parseHttpUrl(raw: string): URL | null {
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
  for (const key of new Set(u.searchParams.keys())) {
    if (isTrackingParam(key)) u.searchParams.delete(key);
  }
}

function prepareUrl(raw: string): URL | null {
  const u = parseHttpUrl(raw);
  if (!u) return null;
  u.hash = '';
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, '').replace(/\.+$/, '');
  dropTracking(u);
  return u;
}

function trimPath(u: URL): string {
  return u.pathname.replace(/\/+$/, '');
}

export function stripTracking(raw: string): string {
  const u = parseHttpUrl(raw);
  if (!u) return raw;
  dropTracking(u);
  return u.toString();
}

export function normalizeUrl(raw: string): string | null {
  const u = prepareUrl(raw);
  if (!u) return null;
  return `${u.protocol}//${u.host}${trimPath(u)}${u.search}`;
}

export function urlKey(raw: string): string | null {
  const u = prepareUrl(raw);
  if (!u) return null;
  const params = [...u.searchParams.entries()].sort(([ak, av], [bk, bv]) =>
    ak === bk ? av.localeCompare(bv) : ak.localeCompare(bk),
  );
  const query = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `${u.host}${trimPath(u)}${query ? `?${query}` : ''}`;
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
  const stripped = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  const host = stripped.replace(/\.+$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.lan') ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }
  if (host === '::' || host === '::1') return true;
  if (host.includes(':')) {
    return (
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('ff') ||
      host.startsWith('::ffff:')
    );
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    return false;
  }
  if (!host.includes('.')) return true;
  return false;
}

export function hostOf(raw: string): string {
  const u = parseHttpUrl(raw);
  return u ? u.hostname.toLowerCase().replace(/\.+$/, '') : '';
}
