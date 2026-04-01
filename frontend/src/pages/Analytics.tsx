import { useState, useEffect, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import {
  fetchAnalytics, fetchSkillTrends, fetchPostingHeatmap,
  type Analytics, type SkillTrendPoint, type HeatmapCell,
} from '../lib/api';

const COLORS = ['#6c5ce7', '#00cec9', '#fdcb6e', '#e17055', '#74b9ff', '#a29bfe', '#55efc4', '#fab1a0'];

const STATUS_COLORS: Record<string, string> = {
  new: '#74b9ff',
  contacted: '#fdcb6e',
  interested: '#00cec9',
  archived: '#636e72',
};

const SKILL_COLORS = [
  '#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4',
  '#ec4899', '#8b5cf6', '#14b8a6',
];

const DAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];


function SkillTrendsChart() {
  const [data, setData] = useState<SkillTrendPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [skillInput, setSkillInput] = useState('react,python,typescript,vue,next.js');
  const [days, setDays] = useState(30);
  const [localSkillInput, setLocalSkillInput] = useState(skillInput);
  const skillDebounceRef = useRef<ReturnType<typeof setTimeout>>();

  const debouncedSkillUpdate = useCallback((val: string) => {
    clearTimeout(skillDebounceRef.current);
    skillDebounceRef.current = setTimeout(() => setSkillInput(val), 500);
  }, []);

  useEffect(() => {
    setLoading(true);
    fetchSkillTrends(skillInput, days)
      .then(setData)
      .catch(() => toast.error('Failed to load skill trends'))
      .finally(() => setLoading(false));
  }, [skillInput, days]);

  const skills = [...new Set(data.map(d => d.skill))];
  const dates = [...new Set(data.map(d => d.date))].sort();

  const chartData = dates.map(date => {
    const row: Record<string, string | number> = { date };
    for (const sk of skills) {
      const match = data.find(d => d.date === date && d.skill === sk);
      row[sk] = match?.count ?? 0;
    }
    return row;
  });

  return (
    <section className="card p-6 rounded-2xl border border-border bg-surface-2">
      <h2 className="text-lg font-bold mb-4">Skill Demand Trends</h2>

      <div className="flex flex-wrap gap-3 mb-4">
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="trend-skills" className="block text-xs font-medium text-dim mb-1">
            Skills (comma-separated)
          </label>
          <input
            id="trend-skills"
            type="text"
            value={localSkillInput}
            onChange={e => { setLocalSkillInput(e.target.value); debouncedSkillUpdate(e.target.value); }}
            className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
          />
        </div>
        <div className="w-32">
          <label htmlFor="trend-days" className="block text-xs font-medium text-dim mb-1">Days</label>
          <select
            id="trend-days"
            value={days}
            onChange={e => setDays(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
          >
            <option value={7}>7 days</option>
            <option value={14}>14 days</option>
            <option value={30}>30 days</option>
            <option value={60}>60 days</option>
            <option value={90}>90 days</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="skeleton h-64 rounded-xl" />
      ) : chartData.length === 0 ? (
        <div className="text-center py-12 text-dim">
          <p className="text-lg font-medium">No trend data yet</p>
          <p className="mt-1 text-sm">Scrape some leads to see skill demand over time</p>
        </div>
      ) : (
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
              <XAxis
                dataKey="date"
                tick={{ fill: 'var(--color-text-dim)', fontSize: 11 }}
                tickFormatter={v => {
                  const d = new Date(v);
                  return `${d.getMonth() + 1}/${d.getDate()}`;
                }}
              />
              <YAxis tick={{ fill: 'var(--color-text-dim)', fontSize: 11 }} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  background: 'var(--color-surface-2)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 12,
                }}
              />
              <Legend />
              {skills.map((sk, i) => (
                <Line
                  key={sk}
                  type="monotone"
                  dataKey={sk}
                  stroke={SKILL_COLORS[i % SKILL_COLORS.length]}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}


function PostingHeatmap() {
  const [data, setData] = useState<HeatmapCell[]>([]);
  const [loading, setLoading] = useState(true);
  const [minBudget, setMinBudget] = useState(0);
  const [days, setDays] = useState(60);

  useEffect(() => {
    setLoading(true);
    fetchPostingHeatmap(minBudget, days)
      .then(setData)
      .catch(() => toast.error('Failed to load heatmap'))
      .finally(() => setLoading(false));
  }, [minBudget, days]);

  const maxCount = Math.max(1, ...data.map(d => d.count));

  const getColor = (count: number) => {
    if (count === 0) return 'var(--color-surface-3, #1e2130)';
    const intensity = count / maxCount;
    if (intensity > 0.75) return '#22c55e';
    if (intensity > 0.5) return '#4ade80';
    if (intensity > 0.25) return '#86efac';
    return '#bbf7d0';
  };

  return (
    <section className="card p-6 rounded-2xl border border-border bg-surface-2">
      <h2 className="text-lg font-bold mb-2">Optimal Posting Times</h2>
      <p className="text-sm text-dim mb-4">When high-budget clients are most active (UTC)</p>

      <div className="flex flex-wrap gap-3 mb-4">
        <div className="w-40">
          <label htmlFor="heatmap-budget" className="block text-xs font-medium text-dim mb-1">
            Min Budget ($)
          </label>
          <input
            id="heatmap-budget"
            type="number"
            min={0}
            value={minBudget}
            onChange={e => setMinBudget(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
          />
        </div>
        <div className="w-32">
          <label htmlFor="heatmap-days" className="block text-xs font-medium text-dim mb-1">Days</label>
          <select
            id="heatmap-days"
            value={days}
            onChange={e => setDays(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
          >
            <option value={30}>30 days</option>
            <option value={60}>60 days</option>
            <option value={90}>90 days</option>
            <option value={180}>180 days</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="skeleton h-48 rounded-xl" />
      ) : (
        <div className="overflow-x-auto">
          <div className="inline-flex flex-col gap-1 min-w-[600px]">
            <div className="flex items-center gap-1">
              <div className="w-10 shrink-0" />
              {Array.from({ length: 24 }, (_, h) => (
                <div key={h} className="w-6 text-center text-[10px] text-dim tabular-nums">{h}</div>
              ))}
            </div>

            {DAY_ORDER.map(day => (
              <div key={day} className="flex items-center gap-1">
                <div className="w-10 shrink-0 text-xs text-dim font-medium">{day}</div>
                {Array.from({ length: 24 }, (_, hour) => {
                  const cell = data.find(d => d.day === day && d.hour === hour);
                  const count = cell?.count ?? 0;
                  return (
                    <div
                      key={hour}
                      title={`${day} ${hour}:00 — ${count} posts`}
                      className="w-6 h-6 rounded-sm transition-colors cursor-default"
                      style={{ backgroundColor: getColor(count) }}
                    />
                  );
                })}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 mt-4 text-xs text-dim">
            <span>Less</span>
            {[0, 0.25, 0.5, 0.75, 1].map((v, i) => (
              <div key={i} className="w-4 h-4 rounded-sm" style={{ backgroundColor: getColor(v * maxCount) }} />
            ))}
            <span>More</span>
          </div>
        </div>
      )}
    </section>
  );
}


export default function AnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAnalytics()
      .then(setData)
      .catch(() => toast.error('Failed to load analytics'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Analytics & Market Intelligence</h1>
        <p className="text-dim mt-1">Trends, distributions, insights, and timing signals</p>
      </div>

      {/* New: Skill Trends + Posting Heatmap */}
      <SkillTrendsChart />
      <PostingHeatmap />

      {/* Existing analytics sections */}
      {loading ? (
        <div className="space-y-6" role="status" aria-busy="true">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="skeleton h-64 rounded-2xl" />
          ))}
        </div>
      ) : data ? (
        <>
          <section className="card p-6 rounded-2xl border border-border bg-surface-2" aria-label="Leads over time chart">
            <h2 className="text-lg font-bold mb-4">Leads Over Time</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.leads_over_time}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--color-text-dim)' }} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-dim)' }} />
                  <Tooltip contentStyle={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', borderRadius: 12 }} />
                  <Line type="monotone" dataKey="count" stroke="#6c5ce7" strokeWidth={2} dot={{ r: 4 }} name="Leads" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="card p-6 rounded-2xl border border-border bg-surface-2" aria-label="Score distribution">
              <h2 className="text-lg font-bold mb-4">Score Distribution</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.score_distribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis dataKey="range" tick={{ fontSize: 11, fill: 'var(--color-text-dim)' }} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-dim)' }} />
                    <Tooltip contentStyle={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', borderRadius: 12 }} />
                    <Bar dataKey="count" name="Leads" radius={[6, 6, 0, 0]}>
                      {data.score_distribution.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="card p-6 rounded-2xl border border-border bg-surface-2" aria-label="Post type breakdown">
              <h2 className="text-lg font-bold mb-4">Post Types</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.type_breakdown} dataKey="count" nameKey="type" cx="50%" cy="50%" outerRadius={80} label={({ type, count }) => `${type} (${count})`} labelLine={false}>
                      {data.type_breakdown.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', borderRadius: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="card p-6 rounded-2xl border border-border bg-surface-2" aria-label="Subreddit breakdown">
              <h2 className="text-lg font-bold mb-4">By Subreddit</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.subreddit_breakdown} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: 'var(--color-text-dim)' }} />
                    <YAxis dataKey="subreddit" type="category" tick={{ fontSize: 11, fill: 'var(--color-text-dim)' }} width={90} />
                    <Tooltip contentStyle={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', borderRadius: 12 }} />
                    <Bar dataKey="count" name="Leads" fill="#00cec9" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="card p-6 rounded-2xl border border-border bg-surface-2" aria-label="Lead status breakdown">
              <h2 className="text-lg font-bold mb-4">Lead Status</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.status_breakdown} dataKey="count" nameKey="status" cx="50%" cy="50%" outerRadius={80} label={({ status, count }) => `${status} (${count})`} labelLine={false}>
                      {data.status_breakdown.map((entry, i) => (
                        <Cell key={i} fill={STATUS_COLORS[entry.status] || COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', borderRadius: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <section className="card p-6 rounded-2xl border border-border bg-surface-2" aria-label="Scrape history">
            <h2 className="text-lg font-bold mb-4">Scrape History</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={[...data.scrape_history].reverse()}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--color-text-dim)' }} tickFormatter={d => new Date(d).toLocaleDateString()} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--color-text-dim)' }} />
                  <Tooltip contentStyle={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', borderRadius: 12 }} labelFormatter={d => new Date(d).toLocaleString()} />
                  <Legend />
                  <Bar dataKey="leads_found" name="New Leads" fill="#6c5ce7" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="comments" name="Comments" fill="#00cec9" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="duplicates" name="Duplicates" fill="#e17055" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      ) : (
        <p className="text-dim text-center py-16">No analytics data available</p>
      )}
    </div>
  );
}
