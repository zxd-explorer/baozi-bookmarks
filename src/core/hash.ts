export interface ParsedHash {
  route: string;
  params: Record<string, string>;
}

/** 构建 `#/route?k=v&...`；空值省略。 */
export function buildHash(route: string, params: Record<string, string | null | undefined> = {}): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, v);
  }
  const query = qs.toString();
  return `#/${route}${query ? `?${query}` : ''}`;
}

/** 解析 hash 里的路由与查询参数（不校验路由是否存在）。 */
export function parseHash(hash: string): ParsedHash {
  const body = hash.replace(/^#\/?/, '');
  const [routePart, queryPart = ''] = body.split('?');
  const params: Record<string, string> = {};
  const qs = new URLSearchParams(queryPart);
  qs.forEach((value, key) => {
    params[key] = value;
  });
  return { route: routePart, params };
}

export function parseHashParams(hash: string): Record<string, string> {
  return parseHash(hash).params;
}
