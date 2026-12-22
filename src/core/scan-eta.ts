import { t } from './i18n';

/** 根据已完成数量与已耗时估算剩余时间；无进度/已完成返回 null。 */
export function formatEta(done: number, total: number, elapsedMs: number): string | null {
  if (done <= 0 || total <= 0 || done >= total || elapsedMs <= 0) return null;
  const remainingMs = (elapsedMs / done) * (total - done);
  const seconds = Math.max(1, Math.ceil(remainingMs / 1000));
  if (seconds < 60) return t('{v0}秒', { v0: seconds });
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (rest === 0) return t('{v0}分钟', { v0: minutes });
  return t('{v0}分{v1}秒', { v0: minutes, v1: rest });
}
