import type { Route } from '../store/ui';

export interface KeepAliveState {
  mounted: Route[];
  hadTask: Partial<Record<Route, boolean>>;
  keepUntilVisit: Set<Route>;
  /** 本次同步因超上限被淘汰的已完成隐藏页。 */
  evicted?: Route[];
}

/** 隐藏期间完成待回访的保活页上限，超限丢弃最早一个。 */
export const MAX_KEEP_UNTIL_VISIT = 6;

/**
 * 路由保活：当前页始终保留；有任务的路由隐藏时也保留（任务继续跑）。
 * 任务在隐藏期间结束则保留到用户回来查看一次，看过后离开且无任务才卸载。
 */
export function syncKeepAlive(
  state: KeepAliveState,
  route: Route,
  tasks: Partial<Record<Route, unknown>>,
): KeepAliveState {
  const mounted = state.mounted.includes(route) ? state.mounted : [...state.mounted, route];
  const keepUntilVisit = new Set(state.keepUntilVisit);
  keepUntilVisit.delete(route);
  const hadTask: Partial<Record<Route, boolean>> = {};
  const evicted: Route[] = [];
  for (const r of mounted) {
    const active = !!tasks[r];
    hadTask[r] = active;
    if (active) {
      keepUntilVisit.delete(r);
      continue;
    }
    if (state.hadTask[r] && r !== route) {
      keepUntilVisit.add(r);
      while (keepUntilVisit.size > MAX_KEEP_UNTIL_VISIT) {
        const oldest = keepUntilVisit.values().next().value;
        if (oldest === undefined) break;
        keepUntilVisit.delete(oldest);
        evicted.push(oldest);
      }
    }
  }
  const nextMounted = mounted.filter((r) => r === route || !!tasks[r] || keepUntilVisit.has(r));
  return { mounted: nextMounted, hadTask, keepUntilVisit, ...(evicted.length > 0 ? { evicted } : {}) };
}
