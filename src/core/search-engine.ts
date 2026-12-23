export type SearchEngine = 'bing' | 'google' | 'baidu' | 'duckduckgo';

export const SEARCH_ENGINES: SearchEngine[] = ['bing', 'google', 'baidu', 'duckduckgo'];

export const DEFAULT_SEARCH_ENGINE: SearchEngine = 'bing';

const SEARCH_URLS: Record<SearchEngine, string> = {
  bing: 'https://www.bing.com/search?q=',
  google: 'https://www.google.com/search?q=',
  baidu: 'https://www.baidu.com/s?wd=',
  duckduckgo: 'https://duckduckgo.com/?q=',
};

/** 规范化设置值，缺失或未知值回退 Bing。 */
export function normalizeSearchEngine(engine: unknown): SearchEngine {
  return typeof engine === 'string' && (SEARCH_ENGINES as string[]).includes(engine)
    ? (engine as SearchEngine)
    : DEFAULT_SEARCH_ENGINE;
}

export function searchEngineUrl(engine: SearchEngine | undefined, query: string): string {
  const id = normalizeSearchEngine(engine);
  return `${SEARCH_URLS[id]}${encodeURIComponent(query.trim() || query)}`;
}

/** 搜索问题书签：优先书签名称，名称为空时退回 URL；没有可搜内容返回 null。 */
export function bookmarkSearchUrl(
  engine: SearchEngine | undefined,
  title: string,
  url: string,
): string | null {
  const query = title.trim() || url.trim();
  if (!query) return null;
  return searchEngineUrl(engine, query);
}
