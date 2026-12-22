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

export function remapFolderIds(ops: OpRecord[], idMap: Record<string, string>): OpRecord[] {
  if (Object.keys(idMap).length === 0) return ops;
  const mapValue = (value: unknown): unknown => {
    if (!value || typeof value !== 'object') return value;
    const obj = value as Record<string, unknown>;
    if (typeof obj.parentId !== 'string' || !idMap[obj.parentId]) return value;
    return { ...obj, parentId: idMap[obj.parentId] };
  };
  return ops.map((op) => ({
    ...op,
    affected: op.affected.map((item) => ({
      ...item,
      parentId: typeof item.parentId === 'string' && idMap[item.parentId] ? idMap[item.parentId] : item.parentId,
      before: mapValue(item.before),
      after: mapValue(item.after),
    })),
  }));
}
