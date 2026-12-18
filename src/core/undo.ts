export type OpAction = 'delete' | 'move' | 'update' | 'import' | 'restore' | 'flatten' | 'tag' | 'rename';

export interface AffectedItem {
  bookmarkId?: string;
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
