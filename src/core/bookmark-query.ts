import { buildHash, parseHash } from './hash';

export const BOOKMARK_STATUS_FILTERS = ['all', 'ok', 'dead', 'review', 'unscanned', 'dup', 'untagged'] as const;
export type BookmarkQueryStatus = (typeof BOOKMARK_STATUS_FILTERS)[number];

export interface BookmarkQueryState {
  folderId: string | null;
  search: string;
  domain: string;
  tag: string;
  status: BookmarkQueryStatus;
  focus: string | null;
}

export const DEFAULT_BOOKMARK_QUERY: BookmarkQueryState = {
  folderId: null,
  search: '',
  domain: '',
  tag: '',
  status: 'all',
  focus: null,
};

function validStatus(value: string | undefined): BookmarkQueryStatus {
  return value && (BOOKMARK_STATUS_FILTERS as readonly string[]).includes(value)
    ? (value as BookmarkQueryStatus)
    : 'all';
}

/** 从当前 hash 解析全部书签页的筛选状态；非 bookmarks 路由返回默认值。 */
export function parseBookmarkQuery(hash: string): BookmarkQueryState {
  const { route, params } = parseHash(hash);
  if (route !== 'bookmarks') return { ...DEFAULT_BOOKMARK_QUERY };
  return {
    folderId: params.folder || null,
    search: params.q ?? '',
    domain: params.domain ?? '',
    tag: params.tag ?? '',
    status: validStatus(params.status),
    focus: params.focus || null,
  };
}

/** 把筛选状态序列化回 `#/bookmarks?...`；默认值不写入。 */
export function buildBookmarkHash(state: Partial<BookmarkQueryState>): string {
  const status = validStatus(state.status);
  return buildHash('bookmarks', {
    folder: state.folderId ?? '',
    q: state.search ?? '',
    domain: state.domain ?? '',
    tag: state.tag ?? '',
    status: status === 'all' ? '' : status,
    focus: state.focus ?? '',
  });
}
