import { t } from '../../core/i18n';
export function BaoziLogo({ size = 40 }: { size?: number }) {
  const fontSize = Math.max(10, Math.round(size * 0.32));
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center font-bold leading-none"
      style={{
        width: size,
        height: size,
        fontSize,
        letterSpacing: 0.5,
        whiteSpace: 'nowrap',
        borderRadius: Math.max(6, Math.round(size * 0.24)),
        border: `1.5px solid var(--accent)`,
        background: 'transparent',
        color: 'var(--accent-ink)',
      }}
    >
      {t('包子')}</span>
  );
}
