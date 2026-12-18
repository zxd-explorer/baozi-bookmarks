import type { TrendPoint } from './types';

export const MAX_TREND = 90;

export function addTrendPoint(points: TrendPoint[], point: TrendPoint): TrendPoint[] {
  const day = new Date(point.at).toISOString().slice(0, 10);
  const filtered = points.filter((p) => new Date(p.at).toISOString().slice(0, 10) !== day);
  return [...filtered, point].sort((a, b) => a.at - b.at).slice(-MAX_TREND);
}
