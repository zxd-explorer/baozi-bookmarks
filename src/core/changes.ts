import { localeTag, t } from './i18n';
import type { OpRecord } from './undo';
import type { BookmarkIndex, MetaMap } from './types';
import { urlKey, isTrackingParam } from './url';
import { parseBookmarksHtml, type ParsedNode } from './importexport';

export interface ChangeSummary {
  deletedBookmarks: { title: string; url: string; folderPath?: string }[];
  movedBookmarks: number;
  updatedBookmarks: number;
  taggedBookmarks: number;
  emptyFoldersDeleted: number;
  imports: number;
  totalOps: number;
}

export function summarizeChanges(ops: OpRecord[]): ChangeSummary {
  const summary: ChangeSummary = {
    deletedBookmarks: [],
    movedBookmarks: 0,
    updatedBookmarks: 0,
    taggedBookmarks: 0,
    emptyFoldersDeleted: 0,
    imports: 0,
    totalOps: ops.length,
  };
  for (const op of ops) {
    if (op.undone) continue;
    if (op.action === 'delete') {
      for (const item of op.affected) {
        const before = item.before as { title?: string; url?: string; isFolder?: boolean; folderPath?: string } | null;
        if (!before) continue;
        if (before.isFolder) summary.emptyFoldersDeleted++;
        else if (before.url) summary.deletedBookmarks.push({ title: before.title ?? '', url: before.url, folderPath: before.folderPath });
      }
    } else if (op.action === 'move') summary.movedBookmarks += op.affected.length;
    else if (op.action === 'update' || op.action === 'rename') summary.updatedBookmarks += op.affected.length;
    else if (op.action === 'tag') summary.taggedBookmarks += op.affected.length;
    else if (op.action === 'import') summary.imports += op.affected.filter((item) => item.bookmarkId).length;
  }
  return summary;
}

export function buildChangeListMarkdown(summary: ChangeSummary, index: BookmarkIndex, meta: MetaMap, now = Date.now()): string {
  const lines: string[] = [
    t('# 包子书签整理 · 变更清单'),
    '',
    t('生成时间：{v0}', { v0: new Date(now).toLocaleString(localeTag()) }),
    t('当前书签：{v0} 条，标签：{v1} 个', {
      v0: index.bookmarks.length,
      v1: new Set(Object.values(meta).flatMap((e) => e.tags ?? [])).size,
    }),
    '',
    t('## 统计'),
    '',
    t('- 删除书签：{v0} 条', { v0: summary.deletedBookmarks.length }),
    t('- 移动书签：{v0} 条', { v0: summary.movedBookmarks }),
    t('- 修改标题/网址：{v0} 条', { v0: summary.updatedBookmarks }),
    t('- 打标签：{v0} 条', { v0: summary.taggedBookmarks }),
    t('- 删除空文件夹：{v0} 个', { v0: summary.emptyFoldersDeleted }),
    t('- 导入书签：{v0} 条', { v0: summary.imports }),
    '',
    t('## 已清理（删除的书签）'),
    '',
  ];
  if (summary.deletedBookmarks.length === 0) lines.push(t('无'));
  for (const d of summary.deletedBookmarks) {
    lines.push(t('- {v0} — {v1}', { v0: d.title || t('(无标题)'), v1: d.url }));
  }
  return lines.join('\n');
}

export interface ExportDiff {
  currentBookmarks: number;
  deleted: number;
  moved: number;
  updated: number;
  tagged: number;
  imports: number;
  dupExtras: number;
  broken: number;
  emptyFolderCount: number;
}

export function buildExportDiff(
  index: BookmarkIndex,
  meta: MetaMap,
  ops: OpRecord[],
  dupExtras: number,
  emptyFolderCount: number,
): ExportDiff {
  const changes = summarizeChanges(ops);
  const broken = index.bookmarks.filter((b) => !meta[b.urlKey]?.ignored && meta[b.urlKey]?.check?.status === 'dead').length;
  return {
    currentBookmarks: index.bookmarks.length,
    deleted: changes.deletedBookmarks.length,
    moved: changes.movedBookmarks,
    updated: changes.updatedBookmarks,
    tagged: changes.taggedBookmarks,
    imports: changes.imports,
    dupExtras,
    broken,
    emptyFolderCount,
  };
}

export interface ImportSourceInfo {
  browser: 'Chrome / Edge' | 'Firefox' | 'Safari' | 'unknown';
  bookmarkCount: number;
  folderCount: number;
  earliest: number | null;
  latest: number | null;
  duplicateCount: number;
}

export function detectImportSource(html: string): ImportSourceInfo {
  let browser: ImportSourceInfo['browser'] = 'unknown';
  if (/BOOKMARKS_MENU|PLACES_ROOT|Bookmarks Menu|书签菜单/i.test(html)) browser = 'Firefox';
  else if (/Reading List|阅读列表|com\.apple\.Safari/i.test(html)) browser = 'Safari';
  else if (/PERSONAL_TOOLBAR_FOLDER|个人收藏夹|书签栏|Bookmarks bar/i.test(html)) browser = 'Chrome / Edge';

  let earliestSec = Infinity;
  let latestSec = -Infinity;
  for (const m of html.matchAll(/ADD_DATE=(?:"(\d+)"|'(\d+)'|(\d+))/g)) {
    const sec = Number(m[1] ?? m[2] ?? m[3]);
    if (sec < earliestSec) earliestSec = sec;
    if (sec > latestSec) latestSec = sec;
  }
  // 与导入预览同一套 HTML 解析（单引号/实体/无引号属性一致）
  let bookmarkCount = 0;
  let folderCount = 0;
  const keys = new Map<string, number>();
  const walk = (list: ParsedNode[]): void => {
    for (const node of list) {
      if (node.children) {
        folderCount++;
        walk(node.children);
      } else if (node.url) {
        bookmarkCount++;
        const k = urlKey(node.url);
        if (k) keys.set(k, (keys.get(k) ?? 0) + 1);
      }
    }
  };
  walk(parseBookmarksHtml(html));
  let duplicateCount = 0;
  for (const n of keys.values()) if (n > 1) duplicateCount += n - 1;

  return {
    browser,
    bookmarkCount,
    folderCount,
    earliest: earliestSec === Infinity ? null : earliestSec * 1000,
    latest: latestSec === -Infinity ? null : latestSec * 1000,
    duplicateCount,
  };
}

export function duplicateExplain(urls: string[]): string[] {
  const reasons: DuplicateReason[] = [];
  const parsed = urls.map((u) => {
    try {
      return new URL(u);
    } catch {
      return null;
    }
  });
  if (parsed.some((p) => p === null)) return reasons;
  const ps = parsed as URL[];
  const protocols = new Set(ps.map((p) => p.protocol));
  if (protocols.size > 1) reasons.push('protocol');
  const hasWww = ps.some((p) => p.hostname.startsWith('www.'));
  const hasNoWww = ps.some((p) => !p.hostname.startsWith('www.'));
  if (hasWww && hasNoWww) reasons.push('www');
  if (ps.some((p) => p.hash)) reasons.push('hash');
  if (ps.some((p) => /\/$/.test(p.pathname) && p.pathname !== '/')) reasons.push('slash');
  if (ps.some((p) => [...p.searchParams.keys()].some(isTrackingParam))) {
    reasons.push('tracking');
  }
  if (ps.some((p) => p.searchParams.toString() !== ps[0].searchParams.toString())) {
    // 只看非跟踪参数：集合相同且顺序不同才算 queryOrder
    const params = ps.map((p) => [...p.searchParams.entries()].filter(([k]) => !isTrackingParam(k)));
    const sig = (list: [string, string][]) =>
      [...list].sort(([ak, av], [bk, bv]) => (ak === bk ? av.localeCompare(bv) : ak.localeCompare(bk))).map(([k, v]) => `${k}=${v}`).join('&');
    const order = (list: [string, string][]) => list.map(([k, v]) => `${k}=${v}`).join('&');
    if (new Set(params.map(sig)).size === 1 && new Set(params.map(order)).size > 1) reasons.push('queryOrder');
  }
  if (reasons.length === 0) reasons.push('same');
  return reasons;
}

export type DuplicateReason = 'protocol' | 'www' | 'hash' | 'slash' | 'tracking' | 'queryOrder' | 'same';

export function duplicateReasonLabel(code: string): string {
  switch (code) {
    case 'protocol':
      return t('协议不同（http 与 https 视为同一个）');
    case 'www':
      return t('有无 www 前缀');
    case 'hash':
      return t('包含 # 锚点');
    case 'slash':
      return t('末尾斜杠不同');
    case 'tracking':
      return t('包含跟踪参数（utm 等）');
    case 'queryOrder':
      return t('查询参数顺序不同');
    default:
      return t('规范化后网址相同');
  }
}

export function keepReason(urls: string[], dates: (number | undefined)[], visits: (number | undefined)[]): string {
  const reasons = duplicateExplain(urls);
  if (reasons.includes('tracking')) return t('地址更简洁（无跟踪参数）');
  if (reasons.includes('www')) return t('主域名（无 www 前缀）');
  if (reasons.includes('protocol')) return t('https 地址更安全');
  if (reasons.includes('slash')) return t('路径更规范（无多余斜杠）');
  if (reasons.includes('hash')) return t('地址更简洁（无锚点）');
  const vs = visits.filter((v): v is number => typeof v === 'number');
  if (vs.some((v) => v > 0)) return t('访问次数最多');
  const ds = dates.filter((d): d is number => typeof d === 'number');
  if (ds.length > 1) {
    const diffDays = Math.round(Math.abs(Math.max(...ds) - Math.min(...ds)) / 86400000);
    return diffDays > 0 ? t('最早添加（早于另一条 {v0} 天）', { v0: diffDays }) : t('最早添加');
  }
  return t('地址更规范');
}
