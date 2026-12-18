export interface AuditEntry {
  at: number;
  action: string;
  count: number;
  summary: string;
}

export const MAX_AUDIT = 500;

export function appendAudit(entries: AuditEntry[], entry: AuditEntry): AuditEntry[] {
  return [entry, ...entries].slice(0, MAX_AUDIT);
}
