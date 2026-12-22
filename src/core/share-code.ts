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
const MAX_SHARE_CODE_LENGTH = 2_000_000;
const MAX_DECODED_BYTES = 16 * 1024 * 1024;
const MAX_TITLE_LENGTH = 500;
const MAX_URL_LENGTH = 4096;
const MAX_TAGS = 32;
const MAX_TAG_LENGTH = 100;

export type ShareScope = { type: 'all' } | { type: 'folder'; folderId: string } | { type: 'tag'; tag: string };

function inScope(index: BookmarkIndex, meta: MetaMap, b: BookmarkIndex['bookmarks'][number], scope: ShareScope): boolean {
  if (scope.type === 'all') return true;
  if (scope.type === 'tag') return (meta[b.urlKey]?.tags ?? []).includes(scope.tag);
  const folder = index.foldersById.get(scope.folderId);
  if (!folder) return false;
  return b.folderId === folder.id || b.folderPath === folder.path || b.folderPath.startsWith(folder.path + '/');
}

/** 收集可分享条目：按范围过滤（全部/文件夹含子文件夹/标签），跳过内网/含凭据/已忽略书签，去跟踪参数，按 urlKey 合并重复并合并标签。 */
export function collectShareItems(index: BookmarkIndex, meta: MetaMap, scope: ShareScope = { type: 'all' }): ShareCollectResult {
  const items: ShareItem[] = [];
  const byKey = new Map<string, ShareItem>();
  let skippedPrivate = 0;
  let skippedIgnored = 0;
  let collapsedDuplicates = 0;
  for (const b of index.bookmarks) {
    if (!inScope(index, meta, b, scope)) continue;
    const entry = meta[b.urlKey];
    if (entry?.ignored) {
      skippedIgnored++;
      continue;
    }
    if (!parseHttpUrl(b.url) || isIntranet(b.url) || hasCredentials(b.url)) {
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

async function readStreamLimited(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.length === 0) continue;
      total += value.length;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        throw new Error('share code too large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function decompressLimited(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const written = writer.write(bytes as unknown as BufferSource).then(() => writer.close()).catch(() => {});
  try {
    return await readStreamLimited(stream.readable, MAX_DECODED_BYTES);
  } finally {
    await written;
  }
}

function trimUrlTail(raw: string): string {
  let url = raw.replace(/[.,;:!?]+$/, '');
  const pairs: [string, string][] = [
    ['(', ')'],
    ['[', ']'],
  ];
  for (const [open, close] of pairs) {
    for (;;) {
      if (!url.endsWith(close)) break;
      const opens = url.split(open).length - 1;
      const closes = url.split(close).length - 1;
      if (closes <= opens) break;
      url = url.slice(0, -1).replace(/[.,;:!?]+$/, '');
    }
  }
  return url;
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

/** 纯文本清单：每条一行「标题 网址」。 */
export function buildShareText(items: ShareItem[]): string {
  return items.map((it) => (it.title ? `${it.title} ${it.url}` : it.url)).join('\n');
}

/** 解析纯文本清单（每行一个 http(s) 网址，网址前的内容当作标题）；没有有效网址抛 Error。 */
export function parseShareText(text: string): ShareItem[] {
  const items: ShareItem[] = [];
  const seen = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = line.match(/https?:\/\/[^\s<>"']+/i);
    if (!m) continue;
    const url = trimUrlTail(m[0]);
    if (!parseHttpUrl(url)) continue;
    const key = urlKey(url) ?? url;
    if (seen.has(key)) continue;
    seen.add(key);
    const title = line.slice(0, m.index ?? 0).replace(/^[-*•\d.、)\s]+/, '').trim();
    items.push({ title: title || url, url, tags: [] });
  }
  if (items.length === 0) throw new Error('invalid share text');
  if (items.length > MAX_ITEMS) throw new Error('invalid share text');
  return items;
}

/** 解析导入框内容：BZ1- 分享码或纯文本清单。 */
export async function decodeShareInput(input: string): Promise<ShareItem[]> {
  const trimmed = input.trim();
  if (trimmed.startsWith(PREFIX)) return decodeShareCode(trimmed);
  return parseShareText(trimmed);
}

/** 解码分享码；格式错误抛 Error，条目里的非 http(s) 地址会被丢弃。 */
export async function decodeShareCode(code: string): Promise<ShareItem[]> {
  const trimmed = code.trim();
  if (trimmed.length > MAX_SHARE_CODE_LENGTH) throw new Error('share code too large');
  if (!trimmed.startsWith(PREFIX)) throw new Error('invalid share code');
  const mode = trimmed[PREFIX.length];
  const body = trimmed.slice(PREFIX.length + 1);
  if (mode !== 'z' && mode !== 'r') throw new Error('invalid share code');
  let bytes = fromBase64Url(body);
  if (mode === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error('decompression unavailable');
    bytes = await decompressLimited(bytes);
  }
  if (bytes.length > MAX_DECODED_BYTES) throw new Error('share code too large');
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
    if (title.length > MAX_TITLE_LENGTH || url.length > MAX_URL_LENGTH) throw new Error('invalid share code');
    if (tags !== undefined && (!Array.isArray(tags) || tags.length > MAX_TAGS || tags.some((tag) => typeof tag !== 'string' || tag.length > MAX_TAG_LENGTH))) {
      throw new Error('invalid share code');
    }
    if (!parseHttpUrl(url)) continue;
    items.push({ title, url, tags: tags ? [...(tags as string[])] : [] });
  }
  return items;
}
