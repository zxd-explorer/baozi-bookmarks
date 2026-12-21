/** 记录最近一次主题切换点击的屏幕坐标，供圆形揭示动画使用。 */
let origin: { x: number; y: number } | null = null;

export function setThemeOrigin(x: number, y: number): void {
  origin = { x, y };
}

export function takeThemeOrigin(): { x: number; y: number } | null {
  const o = origin;
  origin = null;
  return o;
}

/** 以点击点（默认右上角）为圆心做圆形揭示；不支持 View Transitions 时返回 false 由调用方退回普通过渡。 */
export function runThemeReveal(apply: () => void, fallbackOrigin?: { x: number; y: number }): boolean {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduce) {
    apply();
    return false;
  }
  const o = takeThemeOrigin() ?? fallbackOrigin ?? { x: window.innerWidth - 40, y: 40 };
  const x = o.x;
  const y = o.y;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const root = document.documentElement;
  root.style.setProperty('--theme-reveal-x', `${x}px`);
  root.style.setProperty('--theme-reveal-y', `${y}px`);
  root.style.setProperty('--theme-reveal-r', `${Math.ceil(r)}px`);
  root.classList.add('theme-reveal');
  const vt = doc.startViewTransition(apply);
  vt.finished.finally(() => {
    root.classList.remove('theme-reveal');
    root.style.removeProperty('--theme-reveal-x');
    root.style.removeProperty('--theme-reveal-y');
    root.style.removeProperty('--theme-reveal-r');
  });
  return true;
}
