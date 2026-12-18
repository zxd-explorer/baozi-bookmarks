export function BaoziLogo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden>
      <path d="M14 12c-2 2-2 4 0 6M24 9c-2 2-2 4 0 6M34 12c-2 2-2 4 0 6" stroke="var(--muted)" strokeWidth="2" strokeLinecap="round" />
      <path d="M24 18c9 0 16 7 16 13 0 5-4 8-9 8H17c-5 0-9-3-9-8 0-6 7-13 16-13Z" fill="var(--card)" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M24 18c-3 3-4 6-4 9M24 18c3 3 4 6 4 9M24 18v10" stroke="var(--line)" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="19" cy="30" r="1.4" fill="var(--ink)" />
      <circle cx="29" cy="30" r="1.4" fill="var(--ink)" />
      <path d="M21 34c2 1.5 4 1.5 6 0" stroke="var(--seal)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
