import { useEffect } from 'react';
import { useUiStore, type NavProgress, type Route } from '../store/ui';

/** 把页面当前任务的进度登记到左侧导航；进度变化时更新，任务结束或离开页面时清除。 */
export function useNavProgress(route: Route, progress: NavProgress | null | undefined): void {
  const setNavProgress = useUiStore((s) => s.setNavProgress);
  const key = progress === 'busy' ? 'busy' : progress ? `${progress.done}/${progress.total}` : '';
  const task = progress ?? null;
  useEffect(() => {
    setNavProgress(route, task);
  }, [route, key, setNavProgress]);
  useEffect(() => () => setNavProgress(route, null), [route, setNavProgress]);
}
