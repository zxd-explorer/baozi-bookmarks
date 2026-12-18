import type { BookmarkIndex, FlatFolder } from './types';

const SYNONYMS: Record<string, string> = {
  开发: '开发',
  dev: '开发',
  development: '开发',
  编程: '开发',
  programming: '开发',
  code: '开发',
  前端: '前端',
  frontend: '前端',
  后端: '后端',
  backend: '后端',
  设计: '设计',
  design: '设计',
  阅读: '阅读',
  read: '阅读',
  reading: '阅读',
  工具: '工具',
  tools: '工具',
  tool: '工具',
  学习: '学习',
  study: '学习',
  learn: '学习',
  待看: '待看',
  todo: '待看',
  later: '待看',
  工作: '工作',
  work: '工作',
  生活: '生活',
  life: '生活',
};

export function canonicalFolderName(name: string): string {
  const key = name.trim().toLowerCase();
  return SYNONYMS[key] ?? name.trim();
}

export interface FolderMergeGroup {
  parentId: string;
  canonical: string;
  folders: FlatFolder[];
  keepId: string;
}

export function planFolderMerges(index: BookmarkIndex): FolderMergeGroup[] {
  const groups = new Map<string, FlatFolder[]>();
  for (const f of index.folders) {
    if (f.depth < 0) continue;
    const canonical = canonicalFolderName(f.title);
    const key = `${f.parentId}|${canonical}`;
    const list = groups.get(key) ?? [];
    list.push(f);
    groups.set(key, list);
  }
  const out: FolderMergeGroup[] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const keep = list[0];
    out.push({ parentId: keep.parentId, canonical: canonicalFolderName(keep.title), folders: list, keepId: keep.id });
  }
  return out;
}
