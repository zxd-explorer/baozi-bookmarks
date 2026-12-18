export function waybackUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return `https://web.archive.org/web/2024/${u.toString()}`;
  } catch {
    return null;
  }
}
