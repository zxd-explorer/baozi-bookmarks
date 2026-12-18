export async function collectVisits(
  urls: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ visits: Record<string, number>; lastVisit: Record<string, number> }> {
  const visits: Record<string, number> = {};
  const lastVisit: Record<string, number> = {};
  if (typeof chrome === 'undefined' || !chrome.history) return { visits, lastVisit };
  const unique = [...new Set(urls)].filter(Boolean);
  let done = 0;
  for (const url of unique) {
    try {
      const items = await chrome.history.getVisits({ url });
      if (items.length > 0) {
        visits[url] = items.length;
        lastVisit[url] = Math.max(...items.map((v) => v.visitTime ?? 0));
      }
    } catch {
      // ignore individual failures
    }
    done++;
    onProgress?.(done, unique.length);
  }
  return { visits, lastVisit };
}

export function mapVisitsToBookmarks(
  bookmarks: { id: string; url: string }[],
  visitsByUrl: Record<string, number>,
  lastVisitByUrl: Record<string, number>,
): { visits: Record<string, number>; lastVisit: Record<string, number> } {
  const visits: Record<string, number> = {};
  const lastVisit: Record<string, number> = {};
  for (const b of bookmarks) {
    if (visitsByUrl[b.url] !== undefined) visits[b.id] = visitsByUrl[b.url];
    if (lastVisitByUrl[b.url] !== undefined) lastVisit[b.id] = lastVisitByUrl[b.url];
  }
  return { visits, lastVisit };
}
