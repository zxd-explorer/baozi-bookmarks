export function BaoziLogo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden>
      <defs>
        <linearGradient id="bz-bg" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fb923c" />
          <stop offset="1" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#bz-bg)" />
      <path d="M21 11h22a4 4 0 0 1 4 4v37L32 42.5 17 52V15a4 4 0 0 1 4-4Z" fill="#fff7ed" />
      <path
        d="M32 13v16.5M25.6 16c-1.7 3.4-2.8 7.2-3.2 11.5M38.4 16c1.7 3.4 2.8 7.2 3.2 11.5"
        stroke="#f97316"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
