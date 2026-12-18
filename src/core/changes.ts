import type { OpRecord } from './undo';
import type { BookmarkIndex, MetaMap } from './types';
import { urlKey, isTrackingParam } from './url';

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
    else if (op.action === 'import') summary.imports += op.affected.length;
  }
  return summary;
}

export function buildChangeListMarkdown(summary: ChangeSummary, index: BookmarkIndex, meta: MetaMap, now = Date.now()): string {
  const lines: string[] = [
    '# 包子书签整理 · 变更清单',
    '',
    `生成时间：${new Date(now).toLocaleString('zh-CN')}`,
    `当前书签：${index.bookmarks.length} 条，标签：${Object.values(meta).reduce((n, e) => n + (e.tags?.length ?? 0), 0)} 个`,
    '',
    '## 统计',
    '',
    `- 删除书签：${summary.deletedBookmarks.length} 条`,
    `- 移动书签：${summary.movedBookmarks} 条`,
    `- 修改标题/网址：${summary.updatedBookmarks} 条`,
    `- 打标签：${summary.taggedBookmarks} 条`,
    `- 删除空文件夹：${summary.emptyFoldersDeleted} 个`,
    `- 导入书签：${summary.imports} 条`,
    '',
    '## 已清理（删除的书签）',
    '',
  ];
  if (summary.deletedBookmarks.length === 0) lines.push('无');
  for (const d of summary.deletedBookmarks) {
    lines.push(`- ${d.title || '(无标题)'} — ${d.url}`);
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
  browser: 'Chrome / Edge' | 'Firefox' | 'Safari' | '未知';
  bookmarkCount: number;
  folderCount: number;
  earliest: number | null;
  latest: number | null;
  duplicateCount: number;
}

export function detectImportSource(html: string): ImportSourceInfo {
  let browser: ImportSourceInfo['browser'] = '未知';
  if (/BOOKMARKS_MENU|PLACES_ROOT|Bookmarks Menu|书签菜单/i.test(html)) browser = 'Firefox';
  else if (/Reading List|阅读列表|com\.apple\.Safari/i.test(html)) browser = 'Safari';
  else if (/PERSONAL_TOOLBAR_FOLDER|个人收藏夹|书签栏|Bookmarks bar/i.test(html)) browser = 'Chrome / Edge';

  const folderCount = (html.match(/<H3\b/gi) ?? []).length;
  const addDates = [...html.matchAll(/ADD_DATE="(\d+)"/g)].map((m) => Number(m[1]));
  const earliest = addDates.length > 0 ? Math.min(...addDates) * 1000 : null;
  const latest = addDates.length > 0 ? Math.max(...addDates) * 1000 : null;

  const hrefs = [...html.matchAll(/<A\s[^>]*HREF="([^"]+)"/gi)].map((m) => m[1]);
  const keys = new Map<string, number>();
  for (const href of hrefs) {
    const k = urlKey(href.replace(/&amp;/g, '&'));
    if (k) keys.set(k, (keys.get(k) ?? 0) + 1);
  }
  const duplicateCount = [...keys.values()].filter((n) => n > 1).reduce((sum, n) => sum + n - 1, 0);

  return {
    browser,
    bookmarkCount: hrefs.length,
    folderCount,
    earliest,
    latest,
    duplicateCount,
  };
}

export function duplicateExplain(urls: string[]): string[] {
  const reasons: string[] = [];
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
  if (protocols.size > 1) reasons.push('协议不同（http 与 https 视为同一个）');
  const hasWww = ps.some((p) => p.hostname.startsWith('www.'));
  const hasNoWww = ps.some((p) => !p.hostname.startsWith('www.'));
  if (hasWww && hasNoWww) reasons.push('有无 www 前缀');
  if (ps.some((p) => p.hash)) reasons.push('包含 # 锚点');
  if (ps.some((p) => /\/$/.test(p.pathname) && p.pathname !== '/')) reasons.push('末尾斜杠不同');
  if (ps.some((p) => [...p.searchParams.keys()].some(isTrackingParam))) {
    reasons.push('包含跟踪参数（utm 等）');
  }
  if (ps.some((p) => p.searchParams.toString() !== ps[0].searchParams.toString())) {
    const sorted = ps.map((p) => [...p.searchParams.entries()].sort().join('&'));
    if (new Set(sorted).size === 1) reasons.push('查询参数顺序不同');
  }
  if (reasons.length === 0) reasons.push('规范化后网址相同');
  return reasons;
}

export function keepReason(urls: string[], dates: (number | undefined)[], visits: (number | undefined)[]): string {
  const reasons = duplicateExplain(urls);
  if (reasons.some((r) => r.includes('跟踪参数'))) return '地址更简洁（无跟踪参数）';
  if (reasons.some((r) => r.includes('www'))) return '主域名（无 www 前缀）';
  if (reasons.some((r) => r.includes('协议'))) return 'https 地址更安全';
  if (reasons.some((r) => r.includes('末尾斜杠'))) return '路径更规范（无多余斜杠）';
  if (reasons.some((r) => r.includes('锚点'))) return '地址更简洁（无锚点）';
  const vs = visits.filter((v): v is number => typeof v === 'number');
  if (vs.some((v) => v > 0)) return '访问次数最多';
  const ds = dates.filter((d): d is number => typeof d === 'number');
  if (ds.length > 1) {
    const diffDays = Math.round(Math.abs(Math.max(...ds) - Math.min(...ds)) / 86400000);
    return diffDays > 0 ? `最早添加（早于另一条 ${diffDays} 天）` : '最早添加';
  }
  return '地址更规范';
}
