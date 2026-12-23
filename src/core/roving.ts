/**
 * roving tabindex 导航：给定当前索引、tab 数量和按键，返回下一个可用索引。
 * 方向键循环跳转，Home/End 到首尾；跳过 disabled 项；无可用项返回 null。
 */
export function rovingIndex(
  current: number,
  count: number,
  key: string,
  isDisabled: (index: number) => boolean = () => false,
): number | null {
  if (count <= 0) return null;
  const forward = key === 'ArrowRight' || key === 'ArrowDown';
  const backward = key === 'ArrowLeft' || key === 'ArrowUp';
  const home = key === 'Home';
  const end = key === 'End';
  if (!forward && !backward && !home && !end) return null;
  const start = Math.min(Math.max(current, 0), count - 1);
  if (home || end) {
    const order = end
      ? Array.from({ length: count }, (_, i) => count - 1 - i)
      : Array.from({ length: count }, (_, i) => i);
    for (const i of order) if (!isDisabled(i)) return i;
    return null;
  }
  const step = forward ? 1 : -1;
  for (let n = 1; n <= count; n++) {
    const i = (start + step * n + count) % count;
    if (!isDisabled(i)) return i;
  }
  return null;
}
