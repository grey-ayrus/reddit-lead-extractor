import { useState, useEffect, useCallback, useRef } from 'react';
import { Zap, RefreshCw, ArrowRight, Timer, TimerOff, BarChart3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  fetchStats, triggerScrape, fetchScrapeStatus, fetchLeads,
  fetchSchedulerStatus, startScheduler, stopScheduler, fetchSettings,
  type Stats, type Lead, type SchedulerStatus,
} from '../lib/api';
import { StatsCards } from '../components/StatsCards';
import { ScoreBadge } from '../components/ScoreBadge';

const MAX_POLL_DURATION_MS = 5 * 60 * 1000;
const POLL_INTERVAL_MS = 2000;

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [topLeads, setTopLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [scraping, setScraping] = useState(false);
  const [scrapeLimit, setScrapeLimit] = useState(50);
  const [scrapeProgress, setScrapeProgress] = useState('');
  const [scheduler, setScheduler] = useState<SchedulerStatus | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollStartRef = useRef<number>(0);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [s, l, sched, cfg] = await Promise.all([
        fetchStats(),
        fetchLeads({ page_size: 5, sort_by: 'score', sort_dir: 'desc' }),
        fetchSchedulerStatus().catch(() => null),
        fetchSettings().catch(() => null),
      ]);
      setStats(s);
      setTopLeads(l.items);
      if (sched) setScheduler(sched);
      if (cfg) setScrapeLimit(cfg.scrape_limit_per_source);
    } catch {
      toast.error('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    fetchScrapeStatus().then(status => {
      if (status.running) {
        setScraping(true);
        setScrapeProgress(status.progress);
        pollStartRef.current = Date.now();
        pollRef.current = setInterval(async () => {
          const elapsed = Date.now() - pollStartRef.current;
          if (elapsed > MAX_POLL_DURATION_MS) {
            stopPolling();
            setScraping(false);
            setScrapeProgress('');
            return;
          }
          try {
            const st = await fetchScrapeStatus();
            setScrapeProgress(st.progress);
            if (!st.running) {
              stopPolling();
              setScraping(false);
              toast.success(st.progress);
              loadData();
            }
          } catch {
            stopPolling();
            setScraping(false);
          }
        }, POLL_INTERVAL_MS);
      }
    }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleScrape = async () => {
    try {
      await triggerScrape(scrapeLimit);
      setScraping(true);
      setScrapeProgress('Starting...');
      toast.success('Scrape started!');

      pollStartRef.current = Date.now();
      pollRef.current = setInterval(async () => {
        const elapsed = Date.now() - pollStartRef.current;
        if (elapsed > MAX_POLL_DURATION_MS) {
          stopPolling();
          setScraping(false);
          setScrapeProgress('');
          toast.error('Scrape timed out — check the server logs');
          return;
        }

        try {
          const status = await fetchScrapeStatus();
          setScrapeProgress(status.progress);
          if (!status.running) {
            stopPolling();
            setScraping(false);
            toast.success(status.progress);
            loadData();
          }
        } catch {
          stopPolling();
          setScraping(false);
        }
      }, POLL_INTERVAL_MS);
    } catch (e: any) {
      if (e?.response?.status === 409) {
        toast.error('A scrape is already running');
      } else {
        toast.error('Failed to start scrape');
      }
    }
  };

  const handleToggleScheduler = async () => {
    try {
      const result = scheduler?.running
        ? await stopScheduler()
        : await startScheduler();
      setScheduler(result);
      toast.success(result.running ? 'Auto-scrape enabled' : 'Auto-scrape disabled');
    } catch {
      toast.error('Failed to toggle scheduler');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-dim mt-1">Your Reddit lead extraction command center</p>
        </div>
        <div className="flex gap-3 flex-wrap items-center">
          <button
            onClick={handleToggleScheduler}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all min-h-[48px] ${
              scheduler?.running
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                : 'bg-surface-3 border border-border text-dim hover:text-text hover:border-accent/30'
            }`}
          >
            {scheduler?.running ? (
              <><TimerOff className="h-4 w-4" aria-hidden="true" />Auto: ON</>
            ) : (
              <><Timer className="h-4 w-4" aria-hidden="true" />Auto: OFF</>
            )}
          </button>
          <div className="flex items-center gap-1.5 bg-surface-3 border border-border rounded-xl px-3 min-h-[48px]">
            <label htmlFor="scrape-limit" className="text-xs text-dim whitespace-nowrap">Limit:</label>
            <input
              id="scrape-limit"
              type="number"
              min={1}
              max={500}
              value={scrapeLimit}
              onChange={e => setScrapeLimit(Math.max(1, Math.min(500, Number(e.target.value) || 50)))}
              className="w-16 px-2 py-1 rounded-lg bg-surface-2 border border-border text-text text-sm text-center tabular-nums"
            />
          </div>
          <button
            onClick={handleScrape}
            disabled={scraping}
            aria-busy={scraping}
            className="flex items-center gap-2 px-6 py-3 rounded-xl bg-accent text-white font-semibold text-sm hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-all min-h-[48px] shadow-lg shadow-accent/25"
          >
            {scraping ? (
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Zap className="h-4 w-4" aria-hidden="true" />
            )}
            {scraping ? 'Scraping...' : 'Scrape Now'}
          </button>
        </div>
      </div>

      {scraping && scrapeProgress && (
        <div className="p-4 rounded-xl bg-accent/10 border border-accent/20 text-sm" role="status" aria-live="polite">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 animate-spin text-accent" />
              <span className="font-medium text-accent">Scraping in parallel...</span>
            </div>
            <span className="text-sm font-bold tabular-nums text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
              {scrapeProgress.match(/(\d+)\s*new/)?.[1] ?? '0'} leads found
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {scrapeProgress.split(' | ').map((part, i) => {
              const isDone = part.includes('new') || part.includes('dups');
              const isError = part.includes('error');
              const isPending = part.includes('pending');
              return (
                <span
                  key={i}
                  className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border ${
                    isError
                      ? 'bg-red-500/10 border-red-500/20 text-red-400'
                      : isDone
                      ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                      : isPending
                      ? 'bg-surface-3 border-border text-dim'
                      : 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                  }`}
                >
                  {isDone && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
                  {isError && <span className="w-1.5 h-1.5 rounded-full bg-red-400" />}
                  {isPending && <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-pulse" />}
                  {!isDone && !isError && !isPending && <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />}
                  {part.trim()}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {scheduler?.running && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-400" role="status">
          Auto-scraping active: runs every {scheduler.interval_minutes} minutes
        </div>
      )}

      <StatsCards stats={stats} loading={loading} />

      <section aria-label="Top scoring leads">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Top Leads</h2>
          <div className="flex gap-4">
            <Link
              to="/analytics"
              className="flex items-center gap-1 text-sm text-accent hover:text-accent-hover transition-colors"
            >
              <BarChart3 className="h-4 w-4" aria-hidden="true" /> Analytics
            </Link>
            <Link
              to="/leads"
              className="flex items-center gap-1 text-sm text-accent hover:text-accent-hover transition-colors"
            >
              View all <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3" aria-busy="true" role="status">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="skeleton h-20 rounded-2xl" />
            ))}
          </div>
        ) : topLeads.length === 0 ? (
          <div className="text-center py-12 text-dim">
            <p className="text-lg font-medium">No leads yet</p>
            <p className="mt-1">Hit &quot;Scrape Now&quot; to fetch leads from Reddit</p>
          </div>
        ) : (
          <div className="space-y-3">
            {topLeads.map(lead => (
              <Link
                key={lead.id}
                to={`/leads/${lead.id}`}
                className="card flex items-center gap-4 p-4 rounded-2xl border border-border bg-surface-2 hover:border-accent/30 transition-colors block"
              >
                <ScoreBadge score={lead.score} />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{lead.title}</p>
                  <p className="text-xs text-dim mt-0.5">
                    r/{lead.subreddit} &middot; u/{lead.author}
                    {lead.budget_min && <> &middot; <span className="text-success">${lead.budget_min}</span></>}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {stats && stats.recent_scrapes.length > 0 && (
        <section aria-label="Recent scrape runs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold">Recent Scrapes</h2>
            <div className="flex gap-4 text-sm text-dim">
              <span className="tabular-nums">{stats.total_scrapes} total runs</span>
              <span className="tabular-nums">{stats.total_leads_scraped} total leads</span>
            </div>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-surface-3 text-left text-dim">
                  <th className="px-4 py-3 font-medium">Time</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Leads</th>
                  <th className="px-4 py-3 font-medium">Dups</th>
                  <th className="px-4 py-3 font-medium">Duration</th>
                  <th className="px-4 py-3 font-medium">Platforms</th>
                  <th className="px-4 py-3 font-medium">Trigger</th>
                </tr>
              </thead>
              <tbody>
                {stats.recent_scrapes.map(run => (
                  <tr key={run.id} className="border-t border-border hover:bg-surface-3/50 transition-colors">
                    <td className="px-4 py-3 text-dim text-xs">{new Date(run.started_at).toLocaleString()}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                        run.status === 'completed' ? 'bg-emerald-500/20 text-emerald-400'
                          : run.status === 'running' ? 'bg-amber-500/20 text-amber-400'
                          : 'bg-red-500/20 text-red-400'
                      }`}>{run.status}</span>
                    </td>
                    <td className="px-4 py-3 tabular-nums font-medium">{run.leads_found}</td>
                    <td className="px-4 py-3 tabular-nums text-dim">{run.duplicates_found}</td>
                    <td className="px-4 py-3 tabular-nums text-dim text-xs">
                      {run.duration_seconds != null
                        ? run.duration_seconds >= 60
                          ? `${Math.floor(run.duration_seconds / 60)}m ${run.duration_seconds % 60}s`
                          : `${run.duration_seconds}s`
                        : run.status === 'running' ? '...' : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(run.platforms_scraped || '').split(',').filter(Boolean).map(p => (
                          <span key={p} className={`text-[10px] px-1.5 py-0.5 rounded-full border ${
                            p === 'reddit' ? 'bg-orange-500/10 border-orange-500/20 text-orange-400'
                              : p === 'hackernews' ? 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                              : p === 'twitter' ? 'bg-sky-500/10 border-sky-500/20 text-sky-400'
                              : p === 'upwork' ? 'bg-green-500/10 border-green-500/20 text-green-400'
                              : 'bg-surface-3 border-border text-dim'
                          }`}>{p}</span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        run.trigger === 'ai_configure' ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20'
                          : run.trigger === 'scheduled' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : 'text-dim'
                      }`}>
                        {run.trigger === 'ai_configure' ? 'AI' : run.trigger}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {stats && stats.platform_breakdown.length > 0 && (
        <section aria-label="Platform breakdown">
          <h2 className="text-xl font-bold mb-4">Platform Breakdown</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {stats.platform_breakdown.map(pb => {
              const colors: Record<string, string> = {
                reddit: 'from-orange-500/20 to-orange-500/5 border-orange-500/20 text-orange-400',
                hackernews: 'from-amber-500/20 to-amber-500/5 border-amber-500/20 text-amber-400',
                twitter: 'from-sky-500/20 to-sky-500/5 border-sky-500/20 text-sky-400',
                upwork: 'from-green-500/20 to-green-500/5 border-green-500/20 text-green-400',
              };
              const color = colors[pb.platform] || 'from-surface-3 to-surface-2 border-border text-dim';
              return (
                <div key={pb.platform} className={`flex flex-col items-center justify-center p-4 rounded-2xl border bg-gradient-to-b ${color}`}>
                  <span className="text-2xl font-bold tabular-nums">{pb.count}</span>
                  <span className="text-xs font-medium mt-1 capitalize">{pb.platform}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {stats && stats.top_subreddits.length > 0 && (
        <section aria-label="Top subreddits by lead count">
          <h2 className="text-xl font-bold mb-4">Top Sources</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {stats.top_subreddits.map(sub => (
              <div key={sub.name} className="card flex items-center justify-between p-4 rounded-2xl border border-border bg-surface-2">
                <span className="font-medium">{sub.name}</span>
                <span className="text-sm text-dim tabular-nums">{sub.count} leads</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
