import { t } from '../../core/i18n';
export interface BarDatum {
  label: string;
  value: number;
  sub?: string;
}

export function BarChart({
  data,
  height = 170,
  unit = '',
  color = 'var(--accent)',
}: {
  data: BarDatum[];
  height?: number;
  unit?: string;
  color?: string;
}) {
  if (data.length === 0) return null;
  const width = 480;
  const padL = 34;
  const padR = 12;
  const padT = 18;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const max = Math.max(1, ...data.map((d) => d.value));
  const niceMax = max <= 5 ? 5 : Math.ceil(max / 5) * 5;
  const step = innerW / data.length;
  const barW = Math.min(30, Math.max(6, step * 0.56));
  const ticks = [0, 0.5, 1];
  const labelEvery = data.length > 12 ? Math.ceil(data.length / 12) : 1;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label={t('柱状图')}>
      {ticks.map((t) => {
        const y = padT + innerH * (1 - t);
        return (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="var(--border)" strokeWidth="1" strokeDasharray={t === 0 ? undefined : '3 3'} />
            <text x={padL - 6} y={y + 3.5} textAnchor="end" fontSize="10" fill="var(--text-3)">
              {Math.round(niceMax * t)}
            </text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const h = (d.value / niceMax) * innerH;
        const x = padL + step * i + (step - barW) / 2;
        const y = padT + innerH - h;
        return (
          <g key={`${d.label}-${i}`}>
            <rect x={x} y={y} width={barW} height={Math.max(1, h)} rx="3" fill={color}>
              <title>{`${d.label}：${d.value}${unit}${d.sub ? `（${d.sub}）` : ''}`}</title>
            </rect>
            {d.value > 0 && (
              <text x={x + barW / 2} y={y - 4} textAnchor="middle" fontSize="10" fill="var(--text-3)">
                {d.value}
              </text>
            )}
            {i % labelEvery === 0 && (
              <text x={x + barW / 2} y={height - 8} textAnchor="middle" fontSize="10" fill="var(--text-3)">
                {d.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
