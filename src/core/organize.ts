import { t } from './i18n';
import { aiEligible, aiSafeUrl, extractJson } from './ai/providers';
import type { FlatBookmark } from './types';

export interface TaxonomyNode {
  name: string;
  children: TaxonomyNode[];
  bookmarkIds: string[];
}

export interface PlanRow {
  path: string;
  bookmarkIds: string[];
}

export const ORGANIZE_TOKEN_BUDGET = 30_000;
export const ORGANIZE_BATCH_SIZE = 200;
export const ORGANIZE_SAMPLE_SIZE = 100;
const MAX_DEPTH = 3;
const MAX_TAXONOMY_ROOTS = 6;
export const MAX_ROOT_LIMIT = 10;
const MAX_TAXONOMY_FOLDERS = 30;

function clampDepth(depth: number): number {
  return Math.min(MAX_DEPTH, Math.max(1, Math.trunc(depth) || 1));
}

/** 用户指定的一级分类数上限；空/非法/非正数视为自动（null，由系统决定）。 */
export function normalizeRootLimit(limit?: number | null): number | null {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return null;
  const n = Math.trunc(limit);
  if (n < 1) return null;
  return Math.min(MAX_ROOT_LIMIT, n);
}

/** 粗略估算 token：中文约 1 字 1 token，其余约 4 字符 1 token。 */
export function estimateTokens(text: string): number {
  let n = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    n += (c >= 0x3400 && c <= 0x9fff) || (c >= 0xf900 && c <= 0xfaff) ? 1 : 0.28;
  }
  return Math.max(1, Math.ceil(n));
}

/** 书签行：隐私开时只发标题和域名（不含路径/参数）；关时发完整网址。 */
export function bookmarkLine(b: { id: string; title: string; url: string }, privacy = true): string {
  const safe = aiSafeUrl(b.url, privacy);
  if (!safe) return '';
  if (!privacy) return `${b.id} | ${b.title} | ${safe}`;
  let host = safe;
  try {
    host = new URL(safe).host;
  } catch {
    // 非法网址保留原样
  }
  return `${b.id} | ${b.title} | ${host}`;
}

export function buildOrganizePrompt(bookmarks: FlatBookmark[], privacy = true, depth = 3, rootLimit: number | null = null): string {
  const maxDepth = clampDepth(depth);
  const maxRoots = normalizeRootLimit(rootLimit);
  const lines = bookmarks
    .map((b) => bookmarkLine(b, privacy))
    .filter(Boolean)
    .join('\n');
  return [
    t('你是一个书签整理助手。请把下面的书签按主题重新整理成清晰的分类体系。'),
    maxRoots === null
      ? t('要求：一级分类最多 6 个，最多 {v0} 层，总分类数不超过 30 个；每个书签最多分到一个分类；分类名用中文或通用英文术语，不要写整句话。', { v0: maxDepth })
      : t('要求：一级分类不超过 {v0} 个（用户指定），最多 {v1} 层，总分类数不超过 30 个；每个书签最多分到一个分类；分类名用中文或通用英文术语，不要写整句话。', { v0: maxRoots, v1: maxDepth }),
    t('只输出 JSON：{"folders":[{"name":"编程","children":[{"name":"前端","children":[],"bookmarkIds":["id1"]}],"bookmarkIds":[]}]}，不要输出任何其他内容。'),
    t('书签格式：id | 标题 | 网址'),
    '',
    lines,
  ].join('\n');
}

/** 两阶段第一步：抽样书签只设计分类树，不分配书签。 */
export function sampleForTaxonomy(bookmarks: FlatBookmark[], max = ORGANIZE_SAMPLE_SIZE): FlatBookmark[] {
  const eligible = aiEligible(bookmarks);
  if (eligible.length <= max) return eligible;
  const groups = new Map<string, FlatBookmark[]>();
  for (const b of eligible) {
    let key = b.folderPath || '';
    try {
      key = `${key}|${new URL(b.url).host}`;
    } catch {
      // 非法网址按目录分组
    }
    const list = groups.get(key) ?? [];
    list.push(b);
    groups.set(key, list);
  }
  const out: FlatBookmark[] = [];
  const lists = [...groups.values()];
  let i = 0;
  while (out.length < max) {
    let added = false;
    for (const list of lists) {
      const item = list[i];
      if (item) {
        out.push(item);
        added = true;
        if (out.length >= max) break;
      }
    }
    if (!added) break;
    i++;
  }
  return out;
}

export function buildTaxonomyPrompt(sample: FlatBookmark[], privacy = true, depth = 3, rootLimit: number | null = null): string {
  const maxDepth = clampDepth(depth);
  const maxRoots = normalizeRootLimit(rootLimit);
  const lines = sample
    .map((b) => bookmarkLine(b, privacy))
    .filter(Boolean)
    .join('\n');
  return [
    t('你是一个书签整理助手。请根据下面的抽样书签设计一套主题分类树（先不分配书签）。'),
    maxRoots === null
      ? t('要求：一级分类最多 6 个，最多 {v0} 层，总分类数不超过 30 个；分类名用中文或通用英文术语，不要写整句话。', { v0: maxDepth })
      : t('要求：一级分类不超过 {v0} 个（用户指定），最多 {v1} 层，总分类数不超过 30 个；分类名用中文或通用英文术语，不要写整句话。', { v0: maxRoots, v1: maxDepth }),
    t('只输出 JSON：{"folders":[{"name":"编程","children":[{"name":"前端","children":[]}]}]}，不要输出任何其他内容。'),
    t('抽样书签格式：id | 标题 | 网址'),
    '',
    lines,
  ].join('\n');
}

/** 两阶段第二步：把一批书签分配到已有分类路径。 */
export function buildAssignPrompt(items: FlatBookmark[], paths: string[], privacy = true): string {
  const lines = items
    .map((b) => bookmarkLine(b, privacy))
    .filter(Boolean)
    .join('\n');
  return [
    t('把下面的书签分配到已有分类路径中，每条书签选一个最合适的路径；不确定就留空，不要发明新路径。'),
    t('可选路径：{v0}', { v0: paths.join('；') }),
    t('只输出 JSON 数组：[{"id":"id1","path":"编程/前端"}]，不要输出任何其他内容。'),
    t('书签格式：id | 标题 | 网址'),
    '',
    lines,
  ].join('\n');
}

export function parseAssignments(text: string, allowedIds: Set<string>, paths: Set<string>): Record<string, string> {
  const raw = extractJson(text, '[', ']');
  if (!raw) return {};
  try {
    const arr = JSON.parse(raw) as { id?: unknown; path?: unknown }[];
    if (!Array.isArray(arr)) return {};
    const out: Record<string, string> = {};
    for (const it of arr) {
      if (typeof it.id !== 'string' || typeof it.path !== 'string') continue;
      if (!allowedIds.has(it.id)) continue;
      const path = it.path.trim();
      if (!paths.has(path)) continue;
      if (!Object.prototype.hasOwnProperty.call(out, it.id)) out[it.id] = path;
    }
    return out;
  } catch {
    return {};
  }
}

export function buildRefinePrompt(rows: PlanRow[], requirement: string, depth: number, rootLimit: number | null = null): string {
  const structure = JSON.stringify(rows.map((r) => ({ path: r.path, count: r.bookmarkIds.length })));
  const maxRoots = normalizeRootLimit(rootLimit);
  return [
    t('当前分类方案（只含路径与数量，不含书签清单）：'),
    structure,
    t('分类路径：{v0}', { v0: rows.map((r) => r.path).join('；') }),
    ...(maxRoots === null ? [] : [t('一级分类不超过 {v0} 个（用户指定）', { v0: maxRoots })]),
    t('请按用户要求调整（只调整分类结构，最多 {v0} 层，不要新增书签 id）：{v1}', { v0: depth, v1: requirement }),
    t('只输出 JSON：{"folders":[{"name":"分类","children":[]}]}，不要输出任何其他内容。'),
  ].join('\n');
}

/** 把本地已分配的书签按路径映射到 AI 返回的新分类结构，不改动未涉及的原始分配。 */
export function remapRowsToTaxonomy(rows: PlanRow[], nodes: TaxonomyNode[]): PlanRow[] {
  const paths = allFolderPaths(nodes);
  if (paths.length === 0) return rows;
  const assigned = new Map<string, string[]>();
  const used = new Set<string>();
  for (const path of paths) {
    const old = rows.find((r) => r.path === path && !used.has(r.path));
    if (old) {
      assigned.set(path, [...old.bookmarkIds]);
      used.add(old.path);
    }
  }
  for (const path of paths) {
    if (assigned.has(path)) continue;
    const leaf = path.split('/').pop();
    const old = rows.find((r) => !used.has(r.path) && r.path.split('/').pop() === leaf);
    if (old) {
      assigned.set(path, [...old.bookmarkIds]);
      used.add(old.path);
    }
  }
  for (const old of rows) {
    if (used.has(old.path) || old.bookmarkIds.length === 0) continue;
    const oldParts = old.path.split('/');
    let best = paths[0];
    let bestScore = -1;
    for (const path of paths) {
      const parts = path.split('/');
      let score = 0;
      while (score < oldParts.length && score < parts.length && oldParts[score] === parts[score]) score++;
      if (score > bestScore) {
        bestScore = score;
        best = path;
      }
    }
    assigned.set(best, [...new Set([...(assigned.get(best) ?? []), ...old.bookmarkIds])]);
    used.add(old.path);
  }
  return paths
    .map((path) => ({ path, bookmarkIds: assigned.get(path) ?? [] }))
    .filter((r) => r.bookmarkIds.length > 0);
}

export function allFolderPaths(nodes: TaxonomyNode[], parent = ''): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    const path = parent ? `${parent}/${n.name}` : n.name;
    out.push(path);
    out.push(...allFolderPaths(n.children, path));
  }
  return out;
}

export function planFromAssignments(nodes: TaxonomyNode[], assignments: Record<string, string>): PlanRow[] {
  const paths = allFolderPaths(nodes);
  const pathSet = new Set(paths);
  const byPath = new Map<string, string[]>();
  for (const [id, path] of Object.entries(assignments)) {
    if (!pathSet.has(path)) continue;
    const list = byPath.get(path) ?? [];
    if (!list.includes(id)) list.push(id);
    byPath.set(path, list);
  }
  return paths
    .map((path) => ({ path, bookmarkIds: byPath.get(path) ?? [] }))
    .filter((r) => r.bookmarkIds.length > 0);
}

function normalizeName(name: string): string {
  return name.trim().slice(0, 30);
}

export function parseTaxonomy(text: string, allowedIds: Set<string>, maxDepth = MAX_DEPTH, maxRoots?: number | null): TaxonomyNode[] {
  const depthLimit = clampDepth(maxDepth);
  const rootCap = normalizeRootLimit(maxRoots) ?? MAX_TAXONOMY_ROOTS;
  const raw = extractJson(text, '{', '}');
  if (!raw) return [];
  try {
    const obj = JSON.parse(raw) as {
      folders?: { name?: unknown; children?: unknown; bookmarkIds?: unknown }[];
    };
    if (!Array.isArray(obj.folders)) return [];
    const seen = new Set<string>();
    let folderCount = 0;
    const parseNode = (node: { name?: unknown; children?: unknown; bookmarkIds?: unknown }, depth: number): TaxonomyNode | null => {
      if (typeof node.name !== 'string') return null;
      const name = normalizeName(node.name);
      if (!name || depth > depthLimit || folderCount >= MAX_TAXONOMY_FOLDERS) return null;
      folderCount++;
      const ids = Array.isArray(node.bookmarkIds)
        ? node.bookmarkIds.filter((id): id is string => typeof id === 'string' && allowedIds.has(id) && !seen.has(id))
        : [];
      for (const id of ids) seen.add(id);
      const children = Array.isArray(node.children)
        ? node.children
            .map((c) => parseNode(c as { name?: unknown; children?: unknown; bookmarkIds?: unknown }, depth + 1))
            .filter((c): c is TaxonomyNode => c !== null)
        : [];
      return { name, children, bookmarkIds: ids };
    };
    const roots: TaxonomyNode[] = [];
    for (const folder of obj.folders) {
      if (roots.length >= rootCap) break;
      const parsed = parseNode(folder, 1);
      if (parsed) roots.push(parsed);
    }
    return roots;
  } catch {
    return [];
  }
}

export function countTaxonomy(nodes: TaxonomyNode[]): { folders: number; bookmarks: number } {
  let folders = 0;
  let bookmarks = 0;
  const walk = (list: TaxonomyNode[]): void => {
    for (const n of list) {
      folders++;
      bookmarks += n.bookmarkIds.length;
      walk(n.children);
    }
  };
  walk(nodes);
  return { folders, bookmarks };
}

export function flattenTaxonomyPaths(nodes: TaxonomyNode[], parent = ''): { path: string; bookmarkIds: string[] }[] {
  const out: { path: string; bookmarkIds: string[] }[] = [];
  for (const n of nodes) {
    const path = parent ? `${parent}/${n.name}` : n.name;
    if (n.bookmarkIds.length > 0) out.push({ path, bookmarkIds: n.bookmarkIds });
    out.push(...flattenTaxonomyPaths(n.children, path));
  }
  return out;
}

function mergeRows(rows: PlanRow[]): PlanRow[] {
  const map = new Map<string, string[]>();
  for (const r of rows) {
    const list = map.get(r.path) ?? [];
    for (const id of r.bookmarkIds) if (!list.includes(id)) list.push(id);
    map.set(r.path, list);
  }
  return [...map.entries()]
    .map(([path, bookmarkIds]) => ({ path, bookmarkIds }))
    .filter((r) => r.bookmarkIds.length > 0);
}

/** 把方案压到指定层数：超层路径截到前 depth 段并合并书签。 */
export function projectPlan(rows: PlanRow[], depth: number): { rows: PlanRow[]; lifted: number } {
  const d = clampDepth(depth);
  let lifted = 0;
  const out: PlanRow[] = [];
  for (const r of rows) {
    const parts = r.path.split('/').filter(Boolean);
    const short = parts.length > d;
    const path = parts.slice(0, d).join('/') || r.path;
    if (short) lifted += r.bookmarkIds.length;
    out.push({ path, bookmarkIds: r.bookmarkIds });
  }
  return { rows: mergeRows(out), lifted };
}

export function coverageOf(rows: PlanRow[], allIds: string[]): { classified: number; unclassified: string[] } {
  const covered = new Set<string>();
  for (const r of rows) for (const id of r.bookmarkIds) covered.add(id);
  const unclassified = allIds.filter((id) => !covered.has(id));
  return { classified: allIds.length - unclassified.length, unclassified };
}

/** 本地兜底：未归类的按标题/网址匹配已有分类名，匹配不到放进「其他」。 */
export function fillUnassigned(
  rows: PlanRow[],
  bookmarks: { id: string; title: string; url: string }[],
): PlanRow[] {
  const covered = new Set<string>();
  for (const r of rows) for (const id of r.bookmarkIds) covered.add(id);
  const missing = bookmarks.filter((b) => !covered.has(b.id));
  if (missing.length === 0) return rows;
  const out = rows.map((r) => ({ path: r.path, bookmarkIds: [...r.bookmarkIds] }));
  const rowByPath = new Map(out.map((r) => [r.path, r]));
  const names = out
    .map((r) => ({ path: r.path, name: r.path.split('/').pop() ?? '' }))
    .filter((n) => n.name.length >= 2)
    .map((n) => ({ path: n.path, name: n.name.toLowerCase() }));
  const others: string[] = [];
  const otherSet = new Set<string>();
  for (const b of missing) {
    let hay = `${b.title} ${b.url}`.toLowerCase();
    try {
      const u = new URL(b.url);
      hay = `${b.title} ${u.host} ${u.pathname}`.toLowerCase();
    } catch {
      // 保留原始文本
    }
    const hit = names.find((n) => hay.includes(n.name));
    if (hit) {
      const target = rowByPath.get(hit.path)!;
      if (!target.bookmarkIds.includes(b.id)) target.bookmarkIds.push(b.id);
    } else if (!otherSet.has(b.id)) {
      otherSet.add(b.id);
      others.push(b.id);
    }
  }
  if (others.length > 0) {
    let row = rowByPath.get(t('其他'));
    if (!row) {
      row = { path: t('其他'), bookmarkIds: [] };
      out.push(row);
      rowByPath.set(t('其他'), row);
    }
    for (const id of others) if (!row.bookmarkIds.includes(id)) row.bookmarkIds.push(id);
  }
  return out.filter((r) => r.bookmarkIds.length > 0);
}

function replacePrefix(rows: PlanRow[], from: string, to: string): PlanRow[] {
  const out: PlanRow[] = [];
  for (const r of rows) {
    if (r.path === from) out.push({ path: to, bookmarkIds: r.bookmarkIds });
    else if (r.path.startsWith(`${from}/`)) out.push({ path: `${to}${r.path.slice(from.length)}`, bookmarkIds: r.bookmarkIds });
    else out.push(r);
  }
  return out;
}

export function renamePlanPath(rows: PlanRow[], path: string, newName: string): PlanRow[] {
  const name = normalizeName(newName);
  if (!name || name.includes('/')) return rows;
  const parts = path.split('/');
  parts[parts.length - 1] = name;
  const newPath = parts.join('/');
  if (newPath === path) return rows;
  return mergeRows(replacePrefix(rows, path, newPath));
}

export function mergePlanPath(rows: PlanRow[], from: string, into: string): PlanRow[] {
  if (!from || !into || from === into) return rows;
  if (from.startsWith(`${into}/`) || into.startsWith(`${from}/`)) return rows;
  if (!rows.some((r) => r.path === into)) return rows;
  return mergeRows(replacePrefix(rows, from, into));
}

export function removePlanPath(rows: PlanRow[], path: string): PlanRow[] {
  return rows.filter((r) => r.path !== path && !r.path.startsWith(`${path}/`));
}

/** 把一条书签移到另一个分类路径（目标必须已存在于方案里）。 */
export function movePlanBookmark(rows: PlanRow[], bookmarkId: string, toPath: string): PlanRow[] {
  if (!rows.some((r) => r.path === toPath)) return rows;
  const out: PlanRow[] = [];
  let moved = false;
  for (const r of rows) {
    const ids = r.bookmarkIds.filter((id) => !(id === bookmarkId && r.path !== toPath));
    if (r.path === toPath && !ids.includes(bookmarkId)) {
      ids.push(bookmarkId);
      moved = true;
    } else if (ids.length !== r.bookmarkIds.length) {
      moved = true;
    }
    out.push({ path: r.path, bookmarkIds: ids });
  }
  if (!moved) return rows;
  return out.filter((r) => r.bookmarkIds.length > 0 || r.path === toPath);
}

/** 上移/下移一个分类块：path 可为大类名或完整子路径；同级块整体交换（含子树），不丢子行。 */
export function movePlanRow(rows: PlanRow[], path: string, dir: -1 | 1): PlanRow[] {
  const targetParts = path.split('/');
  const parent = targetParts.slice(0, -1).join('/');
  const depth = targetParts.length;
  const inLevel = (r: PlanRow): boolean => {
    const p = r.path.split('/');
    if (parent === '') return p.length >= 1;
    return p.length >= depth && p.slice(0, depth - 1).join('/') === parent;
  };
  const blockKey = (r: PlanRow): string => {
    const p = r.path.split('/');
    return parent === '' ? p[0] : p.slice(0, depth).join('/');
  };
  const key = blockKey({ path, bookmarkIds: [] });
  const isMine = (r: PlanRow): boolean => inLevel(r) && blockKey(r) === key;
  const blocks: string[] = [];
  for (const r of rows) {
    if (!inLevel(r)) continue;
    const k = blockKey(r);
    if (!blocks.includes(k)) blocks.push(k);
  }
  const pos = blocks.indexOf(key);
  const otherPos = pos + dir;
  if (pos < 0 || otherPos < 0 || otherPos >= blocks.length) return rows;
  const otherKey = blocks[otherPos];
  const isOther = (r: PlanRow): boolean => inLevel(r) && blockKey(r) === otherKey;
  const mineRows = rows.filter(isMine);
  const otherRows = rows.filter(isOther);
  if (mineRows.length === 0 || otherRows.length === 0) return rows;
  const indices: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (isMine(rows[i]) || isOther(rows[i])) indices.push(i);
  }
  const ordered = dir === -1 ? [...mineRows, ...otherRows] : [...otherRows, ...mineRows];
  const out = [...rows];
  indices.forEach((idx, i) => {
    out[idx] = ordered[i];
  });
  return out;
}

/** 在某分类内上移/下移一条书签。 */
export function movePlanBookmarkOrder(rows: PlanRow[], path: string, bookmarkId: string, dir: -1 | 1): PlanRow[] {
  const row = rows.find((r) => r.path === path);
  if (!row) return rows;
  const idx = row.bookmarkIds.indexOf(bookmarkId);
  if (idx < 0) return rows;
  const next = idx + dir;
  if (next < 0 || next >= row.bookmarkIds.length) return rows;
  const ids = [...row.bookmarkIds];
  [ids[idx], ids[next]] = [ids[next], ids[idx]];
  return rows.map((r) => (r.path === path ? { path: r.path, bookmarkIds: ids } : r));
}

export type DropPosition = 'before' | 'after';

/** 拖动分类到同级目标块前/后（大类连同子树整体移动）；不同层级或父级不处理。 */
export function reorderPlanRow(
  rows: PlanRow[],
  fromPath: string,
  toPath: string,
  position: DropPosition,
): PlanRow[] {
  if (fromPath === toPath) return rows;
  const fromParts = fromPath.split('/');
  const toParts = toPath.split('/');
  const parent = fromParts.slice(0, -1).join('/');
  if (parent !== toParts.slice(0, -1).join('/')) return rows;
  const depth = fromParts.length;
  const blockKey = (path: string): string | null => {
    const parts = path.split('/');
    if (parent ? parts.length < depth || parts.slice(0, depth - 1).join('/') !== parent : false) return null;
    return parent ? parts.slice(0, depth).join('/') : parts[0];
  };
  const fromKey = blockKey(fromPath);
  const toKey = blockKey(toPath);
  if (!fromKey || !toKey || fromKey === toKey) return rows;
  const order: string[] = [];
  for (const r of rows) {
    const key = blockKey(r.path);
    if (key && !order.includes(key)) order.push(key);
  }
  const fromIdx = order.indexOf(fromKey);
  const toIdx = order.indexOf(toKey);
  if (fromIdx < 0 || toIdx < 0) return rows;
  const desired = order.filter((k) => k !== fromKey);
  const insertAt = desired.indexOf(toKey) + (position === 'after' ? 1 : 0);
  let out = rows;
  let cur = fromIdx;
  while (cur > insertAt) {
    out = movePlanRow(out, fromPath, -1);
    cur--;
  }
  while (cur < insertAt) {
    out = movePlanRow(out, fromPath, 1);
    cur++;
  }
  return out;
}

/** 拖动某分类内的一条书签到目标书签前/后。 */
export function reorderPlanBookmark(
  rows: PlanRow[],
  path: string,
  bookmarkId: string,
  targetId: string,
  position: DropPosition,
): PlanRow[] {
  if (bookmarkId === targetId) return rows;
  const row = rows.find((r) => r.path === path);
  if (!row) return rows;
  if (!row.bookmarkIds.includes(bookmarkId) || !row.bookmarkIds.includes(targetId)) return rows;
  const ids = row.bookmarkIds.filter((id) => id !== bookmarkId);
  const at = ids.indexOf(targetId) + (position === 'after' ? 1 : 0);
  ids.splice(at, 0, bookmarkId);
  if (ids.every((id, i) => id === row.bookmarkIds[i])) return rows;
  return rows.map((r) => (r.path === path ? { path: r.path, bookmarkIds: ids } : r));
}

export interface PromptTokenBreakdown {
  instruction: number;
  content: number;
  total: number;
  bookmarks: number;
}

/** 拆分 prompt 的 token：指令（前 4 行）与书签内容（其余）分别估算。 */
export function breakdownPromptTokens(prompt: string): PromptTokenBreakdown {
  let pos = -1;
  for (let i = 0; i < 4; i++) {
    pos = prompt.indexOf('\n', pos + 1);
    if (pos === -1) break;
  }
  const header = pos === -1 ? prompt : prompt.slice(0, pos);
  const body = (pos === -1 ? '' : prompt.slice(pos + 1)).trim();
  const instruction = estimateTokens(header);
  const content = body ? estimateTokens(body) : 0;
  let bookmarks = 0;
  if (body) for (const line of body.split('\n')) if (line) bookmarks++;
  return { instruction, content, total: instruction + content, bookmarks };
}
