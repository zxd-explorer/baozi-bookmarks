export function tagColorIndex(name: string): number {
  let h = 5381;
  for (let i = 0; i < name.length; i++) h = ((h << 5) + h + name.charCodeAt(i)) >>> 0;
  return h % 8;
}

export function tagColorClass(name: string): string {
  return `tag-c${tagColorIndex(name)}`;
}
