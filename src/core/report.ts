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
  const dups = groupDuplicates(input.index);
  const data = computeOverviewData(input.index, input.meta);
  const dupExtras = data.dup;
  const empty = data.emptyFolders;
  const lines = [
    '# 包子书签整理报告',
    '',
    `生成时间：${new Date(input.generatedAt ?? Date.now()).toLocaleString('zh-CN')}`,
    '',
    `- 书签总数：${data.bookmarkCount}`,
    `- 文件夹总数：${data.folderCount}`,
    `- 整理度：${data.score} / 100`,
    `- 失效链接：${data.broken}`,
    `- 重复书签：${dupExtras}`,
    `- 空文件夹：${empty}`,
    `- 未归类书签：${data.unclassified}`,
    '',
    '## 重复书签分组',
    '',
  ];
  if (dups.length === 0) lines.push('无重复书签。');
  for (const g of dups) {
    lines.push(`### ${g.key}（${g.bookmarks.length} 条）`);
    for (const b of g.bookmarks) lines.push(`- ${b.title} — ${b.url}（${b.folderPath}）`);
    lines.push('');
  }
  return lines.join('\n');
}
