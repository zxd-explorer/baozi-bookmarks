export interface EditedField {
  before: string;
  after: string;
}

export interface EditedChanges {
  title?: EditedField;
  url?: EditedField;
  tags?: EditedField;
  note?: EditedField;
  alias?: EditedField;
}

export interface EditedValues {
  title?: string;
  url?: string;
  tags?: string[];
  note?: string;
  alias?: string;
}

const EDITED_FIELDS = ['title', 'url', 'tags', 'note', 'alias'] as const;

function fieldText(field: (typeof EDITED_FIELDS)[number], value: unknown): string {
  if (field === 'tags') return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').join('，') : '';
  return typeof value === 'string' ? value : '';
}

/** 合并本次编辑与历史编辑记录：只记录实际发生变化的字段。 */
export function nextEditedChanges(
  previous: EditedChanges | undefined,
  before: EditedValues,
  changes: EditedValues,
): EditedChanges {
  const out: EditedChanges = { ...(previous ?? {}) };
  for (const field of EDITED_FIELDS) {
    const change = changes[field];
    if (change === undefined) continue;
    const beforeText = fieldText(field, before[field]);
    const afterText = fieldText(field, change);
    if (afterText === beforeText) continue;
    if (out[field]?.after !== afterText) {
      out[field] = { before: out[field]?.before ?? beforeText, after: afterText };
    }
  }
  return out;
}

/** 过滤为当前书签仍显示为「改动后」的字段（撤销或后来再改则不再展示旧内容）。 */
export function visibleEditedChanges(
  changes: EditedChanges | undefined,
  current: EditedValues,
): EditedChanges | undefined {
  if (!changes) return undefined;
  const out: EditedChanges = {};
  for (const field of EDITED_FIELDS) {
    const change = changes[field];
    if (!change || change.after === change.before) continue;
    if (change.after === fieldText(field, current[field])) out[field] = change;
  }
  return EDITED_FIELDS.some((field) => out[field]) ? out : undefined;
}
