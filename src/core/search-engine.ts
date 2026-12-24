export type SearchEngine = 'bing' | 'google' | 'baidu' | 'duckduckgo' | 'custom';

export const SEARCH_ENGINES: SearchEngine[] = ['bing', 'google', 'baidu', 'duckduckgo', 'custom'];

export const DEFAULT_SEARCH_ENGINE: SearchEngine = 'bing';

/** 自定义搜索地址实时校验：空→empty，非 http(s)→invalid，合法→null。 */
export function validateCustomSearchUrl(raw: string): 'empty' | 'invalid' | null {
  const value = raw.trim();
  if (!value) return 'empty';
  return /^https?:\/\//i.test(value) ? null : 'invalid';
}

const SEARCH_URLS: Record<Exclude<SearchEngine, 'custom'>, string> = {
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

/**
 * 自定义搜索模板支持 `{query}` 或 `%s` 占位符；缺占位符时按 `?q=`/`&q=` 追加。
 * 模板不是 http(s) 地址时回退 Bing，避免把无效地址拼成搜索页。
 */
export function searchEngineUrl(
  engine: SearchEngine | undefined,
  query: string,
  customUrl?: string,
): string {
  const id = normalizeSearchEngine(engine);
  const q = query.trim() || query;
  if (id === 'custom') {
    const template = (customUrl ?? '').trim();
    if (/^https?:\/\//i.test(template)) {
      const encoded = encodeURIComponent(q);
      if (template.includes('{query}')) return template.replaceAll('{query}', encoded);
      if (template.includes('%s')) return template.replaceAll('%s', encoded);
      return `${template}${template.includes('?') ? '&' : '?'}q=${encoded}`;
    }
  }
  const base = SEARCH_URLS[id === 'custom' ? 'bing' : id];
  return `${base}${encodeURIComponent(q)}`;
}

/** 启动器回车搜网页：Chromium 用原生默认引擎，Firefox 无 chrome.search 时回退到设置中的搜索引擎。 */
export function launcherSearchTarget(
  hasNativeSearch: boolean,
  engine: SearchEngine | undefined,
  query: string,
  customUrl?: string,
): { kind: 'native' } | { kind: 'url'; url: string } {
  if (hasNativeSearch) return { kind: 'native' };
  return { kind: 'url', url: searchEngineUrl(engine, query, customUrl) };
}

/** 搜索问题书签：优先书签名称，名称为空时退回 URL；没有可搜内容返回 null。 */
export function bookmarkSearchUrl(
  engine: SearchEngine | undefined,
  title: string,
  url: string,
  customUrl?: string,
): string | null {
  const query = title.trim() || url.trim();
  if (!query) return null;
  return searchEngineUrl(engine, query, customUrl);
}
