export interface EditedField {
  before: string;
  after: string;
}

export interface EditedChanges {
  title?: EditedField;
  url?: EditedField;
}

/** 合并本次编辑与历史编辑记录：只记录实际发生变化且与上次结果不同的字段。 */
export function nextEditedChanges(
  previous: EditedChanges | undefined,
  before: { title: string; url: string },
  changes: { title?: string; url?: string },
): EditedChanges {
  const out: EditedChanges = { ...(previous ?? {}) };
  if (changes.title !== undefined && changes.title !== before.title) {
    if (out.title?.after !== changes.title) {
      out.title = { before: out.title?.before ?? before.title, after: changes.title };
    }
  }
  if (changes.url !== undefined && changes.url !== before.url) {
    if (out.url?.after !== changes.url) {
      out.url = { before: out.url?.before ?? before.url, after: changes.url };
    }
  }
  return out;
}

/** 过滤为当前书签仍显示为「改动后」的字段（撤销或后来再改则不再展示旧内容）。 */
export function visibleEditedChanges(
  changes: EditedChanges | undefined,
  current: { title: string; url: string },
): EditedChanges | undefined {
  if (!changes) return undefined;
  const out: EditedChanges = {};
  if (changes.title && changes.title.after !== changes.title.before && changes.title.after === current.title) {
    out.title = changes.title;
  }
  if (changes.url && changes.url.after !== changes.url.before && changes.url.after === current.url) {
    out.url = changes.url;
  }
  return out.title || out.url ? out : undefined;
}
