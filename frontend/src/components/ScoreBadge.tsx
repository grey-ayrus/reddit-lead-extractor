import { clsx } from 'clsx';

interface ScoreBadgeProps {
  score: number;
  size?: 'sm' | 'md' | 'lg';
}

export function ScoreBadge({ score, size = 'md' }: ScoreBadgeProps) {
  const label =
    score >= 70 ? 'Hot' : score >= 40 ? 'Warm' : 'Cold';

  return (
    <span
      role="status"
      aria-label={`Lead score: ${score} out of 100, rated ${label}`}
      className={clsx(
        'inline-flex items-center justify-center font-bold rounded-full tabular-nums',
        size === 'sm' && 'h-7 min-w-7 px-2 text-xs',
        size === 'md' && 'h-8 min-w-8 px-2.5 text-sm',
        size === 'lg' && 'h-10 min-w-10 px-3 text-base',
        score >= 70 && 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30',
        score >= 40 && score < 70 && 'bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/30',
        score < 40 && 'bg-red-500/20 text-red-400 ring-1 ring-red-500/30',
      )}
    >
      {score}
    </span>
  );
}
