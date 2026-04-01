import { Users, UserCheck, TrendingUp, Bookmark, Send, Briefcase } from 'lucide-react';
import type { Stats } from '../lib/api';

interface StatsCardsProps {
  stats: Stats | null;
  loading: boolean;
}

const cards = [
  { key: 'total_leads', label: 'Total Leads', icon: Users, color: 'text-accent' },
  { key: 'avg_score', label: 'Avg Score', icon: TrendingUp, color: 'text-success' },
  { key: 'hiring_count', label: 'Hiring Posts', icon: Briefcase, color: 'text-emerald-400' },
  { key: 'for_hire_count', label: 'For Hire Posts', icon: UserCheck, color: 'text-blue-400' },
  { key: 'bookmarked_count', label: 'Bookmarked', icon: Bookmark, color: 'text-amber-400' },
  { key: 'contacted_count', label: 'Contacted', icon: Send, color: 'text-purple-400' },
] as const;

function Skeleton() {
  return (
    <div className="card rounded-2xl border border-border p-6 bg-surface-2" aria-busy="true" aria-label="Loading statistic">
      <div className="skeleton h-4 w-24 rounded mb-3" />
      <div className="skeleton h-8 w-16 rounded" />
    </div>
  );
}

export function StatsCards({ stats, loading }: StatsCardsProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4" role="status" aria-label="Loading statistics">
        {cards.map(c => <Skeleton key={c.key} />)}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4" role="region" aria-label="Statistics overview">
      {cards.map(({ key, label, icon: Icon, color }) => (
        <div key={key} className="card rounded-2xl border border-border p-5 bg-surface-2 transition-transform hover:scale-[1.02]">
          <div className="flex items-center gap-2 mb-2">
            <Icon className={`h-4 w-4 ${color}`} aria-hidden="true" />
            <span className="text-xs text-dim font-medium">{label}</span>
          </div>
          <p className="text-2xl font-bold tabular-nums" aria-label={`${label}: ${stats?.[key] ?? 0}`}>
            {stats?.[key] ?? 0}
          </p>
        </div>
      ))}
    </div>
  );
}
