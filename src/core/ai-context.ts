import { localeTag, t } from './i18n';
import type { BookmarkIndex, MetaMap } from './types';
import { hasCredentials, isIntranet, parseHttpUrl, stripTracking } from './url';
import { computeOverviewData, type OverviewData } from './overview';

export interface AiContextItem {
  title: string;
  url: string;
  folder: string;
  tags: string[];
  note?: string;
  alias?: string;
}

export interface AiContextPack {
  generatedAt: number;
  overview: OverviewData;
  totalBookmarks: number;
  items: AiContextItem[];
  skippedIgnored: number;
  skippedPrivate: number;
  collapsedDuplicates: number;
  topTags: { name: string; count: number }[];
}

/** 收集给 AI 的上下文：去重合并、去跟踪参数、跳过内网/含凭据/已忽略书签。 */
export function collectAiContext(index: BookmarkIndex, meta: MetaMap, generatedAt = Date.now()): AiContextPack {
  const items: AiContextItem[] = [];
  const byKey = new Map<string, AiContextItem>();
  let skippedIgnored = 0;
  let skippedPrivate = 0;
  let collapsedDuplicates = 0;

  for (const b of index.bookmarks) {
    const entry = meta[b.urlKey];
    if (entry?.ignored) {
      skippedIgnored++;
      continue;
    }
    if (!parseHttpUrl(b.url) || isIntranet(b.url) || hasCredentials(b.url)) {
      skippedPrivate++;
      continue;
    }
    const key = b.urlKey || stripTracking(b.url);
    const existing = byKey.get(key);
    const tags = [...new Set(entry?.tags ?? [])];
    const note = entry?.note?.replace(/\s+/g, ' ').trim() || undefined;
    const alias = entry?.alias?.trim() || undefined;
    const title = b.title || b.url;
    if (existing) {
      collapsedDuplicates++;
      if (title.length > existing.title.length) existing.title = title;
      existing.tags = [...new Set([...existing.tags, ...tags])];
      if (!existing.note && note) existing.note = note;
      if (!existing.alias && alias) existing.alias = alias;
      continue;
    }
    const item: AiContextItem = {
      title,
      url: key.startsWith('http') && !b.urlKey ? key : stripTracking(b.url),
      folder: b.folderPath,
      tags,
      ...(note ? { note } : {}),
      ...(alias ? { alias } : {}),
    };
    byKey.set(key, item);
    items.push(item);
  }

  const tagCount = new Map<string, number>();
  for (const it of items) for (const tag of it.tags) tagCount.set(tag, (tagCount.get(tag) ?? 0) + 1);
  const topTags = [...tagCount.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([name, count]) => ({ name, count }));

  return {
    generatedAt,
    overview: computeOverviewData(index, meta),
    totalBookmarks: index.bookmarks.length,
    items,
    skippedIgnored,
    skippedPrivate,
    collapsedDuplicates,
    topTags,
  };
}

export function buildAiContextMarkdown(index: BookmarkIndex, meta: MetaMap, generatedAt = Date.now()): string {
  const pack = collectAiContext(index, meta, generatedAt);
  const ov = pack.overview;
  const lines: string[] = [
    t('# 包子书签整理 · AI 上下文包'),
    '',
    t('生成时间：{v0}', { v0: new Date(pack.generatedAt).toLocaleString(localeTag()) }),
    t('说明：本文件在本地生成，可粘贴给 AI 助手作为上下文。已去重并去掉跟踪参数，跳过内网地址、带登录凭据链接与已忽略书签。'),
    '',
    t('## 摘要'),
    '',
    t('- 书签总数：{v0}', { v0: pack.totalBookmarks }),
    t('- 输出条目：{v0}（合并重复 {v1} 条，跳过隐私/忽略 {v2} 条）', {
      v0: pack.items.length,
      v1: pack.collapsedDuplicates,
      v2: pack.skippedPrivate + pack.skippedIgnored,
    }),
    t('- 文件夹：{v0}；未归类：{v1}；失效链接：{v2}；重复书签：{v3}', {
      v0: ov.folderCount,
      v1: ov.unclassified,
      v2: ov.broken,
      v3: ov.dup,
    }),
    pack.topTags.length > 0
      ? t('- 常用标签：{v0}', { v0: pack.topTags.map((x) => `${x.name}（${x.count}）`).join(t('、')) })
      : t('- 常用标签：无'),
    '',
    t('## 书签（按目录）'),
    '',
  ];

  const groups = new Map<string, AiContextItem[]>();
  for (const it of pack.items) {
    const key = it.folder || t('根目录');
    const list = groups.get(key);
    if (list) list.push(it);
    else groups.set(key, [it]);
  }
  if (groups.size === 0) lines.push(t('没有可导出的书签。'));
  for (const [folder, list] of groups) {
    lines.push(`### ${folder}`);
    for (const it of list) {
      const parts = [`- ${it.alias ? `${it.alias} / ` : ''}${it.title} — ${it.url}`];
      if (it.tags.length > 0) parts.push(`${t('标签：')}${it.tags.join(t('、'))}`);
      if (it.note) parts.push(`${t('备注：')}${it.note}`);
      lines.push(parts.join(` ${t('·')} `));
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function buildAiContextJson(index: BookmarkIndex, meta: MetaMap, generatedAt = Date.now()): string {
  const pack = collectAiContext(index, meta, generatedAt);
  return JSON.stringify(
    {
      format: 'baozi-ai-context',
      version: 1,
      generatedAt: new Date(pack.generatedAt).toISOString(),
      summary: {
        totalBookmarks: pack.totalBookmarks,
        exportedBookmarks: pack.items.length,
        collapsedDuplicates: pack.collapsedDuplicates,
        skippedIgnored: pack.skippedIgnored,
        skippedPrivate: pack.skippedPrivate,
        folderCount: pack.overview.folderCount,
        unclassified: pack.overview.unclassified,
        broken: pack.overview.broken,
        duplicates: pack.overview.dup,
        topTags: pack.topTags,
      },
      bookmarks: pack.items,
    },
    null,
    2,
  );
}
