const VISIT_CONCURRENCY = 6;

export async function collectVisits(
  urls: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ visits: Record<string, number>; lastVisit: Record<string, number> }> {
  const visits: Record<string, number> = {};
  const lastVisit: Record<string, number> = {};
  if (typeof chrome === 'undefined' || !chrome.history) return { visits, lastVisit };
  const unique = [...new Set(urls)].filter(Boolean);
  const total = unique.length;
  if (total === 0) return { visits, lastVisit };
  let cursor = 0;
  let done = 0;
  let lastReport = 0;
  const report = (force = false) => {
    if (!onProgress) return;
    const now = Date.now();
    if (!force && now - lastReport < 100) return;
    lastReport = now;
    onProgress(done, total);
  };
  const runner = async () => {
    while (cursor < total) {
      const url = unique[cursor++];
      try {
        const items = await chrome.history.getVisits({ url });
        if (items.length > 0) {
          visits[url] = items.length;
          let last = 0;
          for (const v of items) {
            const t = v.visitTime ?? 0;
            if (t > last) last = t;
          }
          lastVisit[url] = last;
        }
      } catch {
        // ignore individual failures
      }
      done++;
      report();
    }
  };
  await Promise.all(Array.from({ length: Math.min(VISIT_CONCURRENCY, total) }, () => runner()));
  report(true);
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
