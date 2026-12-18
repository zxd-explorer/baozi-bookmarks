export function BaoziLogo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden>
      <defs>
        <linearGradient id="bz-bun" x1="32" y1="20" x2="32" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff7ed" />
          <stop offset="1" stopColor="#fed7aa" />
        </linearGradient>
      </defs>
      <path
        d="M21 12c-2.2 2.4-2.2 5.6 0 8M32 8c-2.2 2.4-2.2 5.6 0 8M43 12c-2.2 2.4-2.2 5.6 0 8"
        stroke="#fb923c"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M32 22c11.5 0 21 8.2 21 16.4C53 46 46.4 52 39.2 52H24.8C17.6 52 11 46 11 38.4 11 30.2 20.5 22 32 22Z"
        fill="url(#bz-bun)"
        stroke="#ea580c"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M32 22c-4.2 4-6.2 8.4-6.2 13.4M32 22c4.2 4 6.2 8.4 6.2 13.4M32 22v13.4"
        stroke="#fdba74"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="24.6" cy="38.4" r="2" fill="#ea580c" opacity="0.9" />
      <circle cx="39.4" cy="38.4" r="2" fill="#ea580c" opacity="0.9" />
      <path d="M28.2 43.6c2.4 2 5.2 2 7.6 0" stroke="#ea580c" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
