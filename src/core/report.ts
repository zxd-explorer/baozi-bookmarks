import { localeTag, t } from './i18n';
import type { MetaMap } from './types';
import { groupDuplicates } from './dedupe';
import type { BookmarkIndex } from './types';
import { computeOverviewData } from './overview';

export interface ReportInput {
  index: BookmarkIndex;
  meta: MetaMap;
  broken?: number;
  generatedAt?: number;
}

export function buildMarkdownReport(input: ReportInput): string {
  const dups = groupDuplicates(input.index, input.meta);
  const data = computeOverviewData(input.index, input.meta);
  const dupExtras = data.dup;
  const empty = data.emptyFolders;
  const lines = [
    t('# 包子书签整理报告'),
    '',
    t('生成时间：{v0}', { v0: new Date(input.generatedAt ?? Date.now()).toLocaleString(localeTag()) }),
    '',
    t('- 书签总数：{v0}', { v0: data.bookmarkCount }),
    t('- 文件夹总数：{v0}', { v0: data.folderCount }),
    t('- 整理度：{v0} / 100', { v0: data.score }),
    t('- 失效链接：{v0}', { v0: data.broken }),
    t('- 重复书签：{v0}', { v0: dupExtras }),
    t('- 空文件夹：{v0}', { v0: empty }),
    t('- 未归类书签：{v0}', { v0: data.unclassified }),
    '',
    t('## 重复书签分组'),
    '',
  ];
  if (dups.length === 0) lines.push(t('无重复书签。'));
  for (const g of dups) {
    lines.push(t('### {v0}（{v1} 条）', { v0: g.key, v1: g.bookmarks.length }));
    for (const b of g.bookmarks) lines.push(t('- {v0} — {v1}（{v2}）', { v0: b.title, v1: b.url, v2: b.folderPath }));
    lines.push('');
  }
  return lines.join('\n');
}
