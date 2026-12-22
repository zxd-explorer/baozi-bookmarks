export type OpAction = 'delete' | 'move' | 'update' | 'create' | 'import' | 'restore' | 'flatten' | 'tag' | 'rename' | 'meta';

export interface AffectedItem {
  bookmarkId?: string;
  folderId?: string;
  parentId?: string;
  index?: number;
  before: unknown;
  after: unknown;
}

export interface OpRecord {
  id: string;
  at: number;
  action: OpAction;
  summary: string;
  affected: AffectedItem[];
  undone?: boolean;
  /** 标签改名/删除/合并时涉及的 customTags 变更，用于撤销恢复。 */
  customTagsBefore?: string[];
  customTagsAfter?: string[];
}

export const MAX_OPS = 200;

export function recordOp(ops: OpRecord[], rec: OpRecord): OpRecord[] {
  return [rec, ...ops].slice(0, MAX_OPS);
}

export function markUndone(ops: OpRecord[], id: string): OpRecord[] {
  return ops.map((o) => (o.id === id ? { ...o, undone: true } : o));
}

export function canUndo(rec: OpRecord): boolean {
  return !rec.undone;
}

export function newOpId(): string {
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function restoreCustomTags(current: string[] | undefined, rec: OpRecord): string[] | undefined {
  if (rec.customTagsBefore === undefined) return undefined;
  if (JSON.stringify(current ?? []) !== JSON.stringify(rec.customTagsAfter ?? [])) return undefined;
  return rec.customTagsBefore;
}

export function remapFolderIds(
  ops: OpRecord[],
  folderIdMap: Record<string, string>,
  bookmarkIdMap: Record<string, string> = {},
): OpRecord[] {
  if (Object.keys(folderIdMap).length === 0 && Object.keys(bookmarkIdMap).length === 0) return ops;
  const mapBookmark = (id: string | undefined): string | undefined =>
    id ? (bookmarkIdMap[id] ?? folderIdMap[id] ?? id) : id;
  const mapFolder = (id: string | undefined): string | undefined =>
    id ? (folderIdMap[id] ?? id) : id;
  const mapValue = (value: unknown): unknown => {
    if (!value || typeof value !== 'object') return value;
    const obj = value as Record<string, unknown>;
    let out = obj;
    if (typeof obj.parentId === 'string' && folderIdMap[obj.parentId]) {
      out = { ...out, parentId: folderIdMap[obj.parentId] };
    }
    if (typeof obj.folderId === 'string' && folderIdMap[obj.folderId]) {
      out = { ...out, folderId: folderIdMap[obj.folderId] };
    }
    if (typeof obj.bookmarkId === 'string' && bookmarkIdMap[obj.bookmarkId]) {
      out = { ...out, bookmarkId: bookmarkIdMap[obj.bookmarkId] };
    }
    return out;
  };
  return ops.map((op) => ({
    ...op,
    affected: op.affected.map((item) => ({
      ...item,
      ...(item.bookmarkId !== undefined
        ? { bookmarkId: mapBookmark(item.bookmarkId) }
        : {}),
      ...(item.folderId !== undefined ? { folderId: mapFolder(item.folderId) } : {}),
      ...(item.parentId !== undefined ? { parentId: mapFolder(item.parentId) } : {}),
      before: mapValue(item.before),
      after: mapValue(item.after),
    })),
  }));
}
