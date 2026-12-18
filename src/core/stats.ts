export interface ScoreInput {
  bookmarkCount: number;
  broken: number;
  dup: number;
  emptyFolders: number;
  unclassified: number;
}

export function computeScore(input: ScoreInput): number {
  const broken = input.broken ?? 0;
  const dup = input.dup ?? 0;
  const emptyFolders = input.emptyFolders ?? 0;
  const unclassified = input.unclassified ?? 0;
  const raw = 100 - 3 * broken - 2 * dup - 1 * emptyFolders - 1 * unclassified;
  if (!Number.isFinite(raw)) return 100;
  return Math.max(0, raw);
}
