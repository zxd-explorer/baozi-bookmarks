import type { BookmarkIndex, MetaMap } from './types';
import { hasCredentials, isIntranet, parseHttpUrl, stripTracking, urlKey } from './url';

export interface ShareItem {
  title: string;
  url: string;
  tags: string[];
}

export interface ShareCollectResult {
  items: ShareItem[];
  skippedPrivate: number;
  skippedIgnored: number;
  collapsedDuplicates: number;
}

const PREFIX = 'BZ1-';
const MAX_ITEMS = 50_000;

/** 收集可分享条目：跳过内网/含凭据/已忽略书签，去跟踪参数，按 urlKey 合并重复并合并标签。 */
export function collectShareItems(index: BookmarkIndex, meta: MetaMap): ShareCollectResult {
  const items: ShareItem[] = [];
  const byKey = new Map<string, ShareItem>();
  let skippedPrivate = 0;
  let skippedIgnored = 0;
  let collapsedDuplicates = 0;
  for (const b of index.bookmarks) {
    const entry = meta[b.urlKey];
    if (entry?.ignored) {
      skippedIgnored++;
      continue;
    }
    if (isIntranet(b.url) || hasCredentials(b.url)) {
      skippedPrivate++;
      continue;
    }
    const url = stripTracking(b.url);
    const key = urlKey(url) ?? url;
    const tags = [...new Set(entry?.tags ?? [])];
    const title = b.title || url;
    const existing = byKey.get(key);
    if (existing) {
      collapsedDuplicates++;
      if (title.length > existing.title.length) existing.title = title;
      existing.tags = [...new Set([...existing.tags, ...tags])];
      continue;
    }
    const item: ShareItem = { title, url, tags };
    byKey.set(key, item);
    items.push(item);
  }
  return { items, skippedPrivate, skippedIgnored, collapsedDuplicates };
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('invalid share code');
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function transformBytes(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const [buf] = await Promise.all([
    new Response(stream.readable).arrayBuffer(),
    (async () => {
      const writer = stream.writable.getWriter();
      await writer.write(bytes as unknown as BufferSource);
      await writer.close();
    })(),
  ]);
  return new Uint8Array(buf);
}

/** 编码为 `BZ1-z<base64url>`（无 CompressionStream 时退化为 `BZ1-r<base64url>`）。 */
export async function encodeShareCode(items: ShareItem[]): Promise<string> {
  const payload = {
    v: 1,
    t: items.map((it) => (it.tags.length > 0 ? [it.title, it.url, it.tags] : [it.title, it.url])),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream === 'undefined') return PREFIX + 'r' + toBase64Url(bytes);
  const packed = await transformBytes(bytes, new CompressionStream('deflate-raw'));
  return PREFIX + 'z' + toBase64Url(packed);
}

/** 解码分享码；格式错误抛 Error，条目里的非 http(s) 地址会被丢弃。 */
export async function decodeShareCode(code: string): Promise<ShareItem[]> {
  const trimmed = code.trim();
  if (!trimmed.startsWith(PREFIX)) throw new Error('invalid share code');
  const mode = trimmed[PREFIX.length];
  const body = trimmed.slice(PREFIX.length + 1);
  if (mode !== 'z' && mode !== 'r') throw new Error('invalid share code');
  let bytes = fromBase64Url(body);
  if (mode === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error('decompression unavailable');
    bytes = await transformBytes(bytes, new DecompressionStream('deflate-raw'));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error('invalid share code');
  }
  const payload = parsed as { v?: unknown; t?: unknown };
  if (payload.v !== 1 || !Array.isArray(payload.t) || payload.t.length > MAX_ITEMS) throw new Error('invalid share code');
  const items: ShareItem[] = [];
  for (const raw of payload.t) {
    if (!Array.isArray(raw)) throw new Error('invalid share code');
    const [title, url, tags] = raw as [unknown, unknown, unknown];
    if (typeof title !== 'string' || typeof url !== 'string') throw new Error('invalid share code');
    if (tags !== undefined && (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string'))) {
      throw new Error('invalid share code');
    }
    if (!parseHttpUrl(url)) continue;
    items.push({ title, url, tags: tags ? [...(tags as string[])] : [] });
  }
  return items;
}
