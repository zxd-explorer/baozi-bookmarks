export function ProgressBar({ percent }: { percent: number }) {
  const value = Math.max(0, Math.min(100, percent));
  return (
    <div className="progress">
      <span style={{ width: `${value}%` }} />
    </div>
  );
}
