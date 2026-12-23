import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { rovingIndex } from '../../core/roving';

/**
 * 统一 tab-strip：维护 roving tabindex（选中的 tab 为唯一 Tab 停留点），
 * 方向键/Home/End 在可用 tab 间移动并激活。
 */
export function TabStrip({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const tabs = (): HTMLButtonElement[] =>
    Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []);

  useEffect(() => {
    const items = tabs();
    const selected = items.findIndex((el) => el.getAttribute('aria-selected') === 'true');
    const stop =
      selected >= 0 && !items[selected].disabled ? selected : items.findIndex((el) => !el.disabled);
    items.forEach((el, i) => {
      el.tabIndex = i === stop ? 0 : -1;
    });
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = tabs();
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = rovingIndex(current < 0 ? 0 : current, items.length, e.key, (i) => items[i].disabled);
    if (next === null) return;
    e.preventDefault();
    items[next].focus();
    items[next].click();
  };

  return (
    <div
      ref={ref}
      className={className ? `tab-strip ${className}` : 'tab-strip'}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  );
}
