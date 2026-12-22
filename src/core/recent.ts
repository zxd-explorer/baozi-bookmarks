/** 最近使用列表：去重并把最新项放最前，超过上限截断。 */
export function pushRecent(list: string[], value: string, max: number): string[] {
  const v = value.trim();
  if (!v || max <= 0) return [...list];
  return [v, ...list.filter((x) => x !== v)].slice(0, max);
}
