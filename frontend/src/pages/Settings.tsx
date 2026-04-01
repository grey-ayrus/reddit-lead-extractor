import { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Save, RotateCcw, X, AlertTriangle, CheckCircle, ShieldAlert, Globe, Timer, Bell, Layers } from 'lucide-react';
import * as Switch from '@radix-ui/react-switch';
import * as Tooltip from '@radix-ui/react-tooltip';
import * as Dialog from '@radix-ui/react-dialog';
import toast from 'react-hot-toast';
import {
  fetchSubreddits, addSubreddit, removeSubreddit, toggleSubreddit,
  fetchSettings, updateSettings,
  fetchPlatformStatus, addPlatformSource, removePlatformSource, togglePlatformSource,
  type SubredditItem, type AppSettings, type PlatformSourceItem, type PlatformStatus,
} from '../lib/api';

export default function Settings() {
  const [subreddits, setSubreddits] = useState<SubredditItem[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [platformStatus, setPlatformStatus] = useState<PlatformStatus | null>(null);
  const [newSub, setNewSub] = useState('');
  const [newKeyword, setNewKeyword] = useState('');
  const [newNegKeyword, setNewNegKeyword] = useState('');
  const [newPlatformQuery, setNewPlatformQuery] = useState('');
  const [newPlatformType, setNewPlatformType] = useState('twitter');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchSubreddits(), fetchSettings(), fetchPlatformStatus()])
      .then(([subs, settings, platforms]) => {
        setSubreddits(subs);
        setAppSettings(settings);
        setPlatformStatus(platforms);
      })
      .catch(() => toast.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, []);

  const weightTotal = useMemo(() => {
    if (!appSettings) return 0;
    return Object.values(appSettings.scoring_weights).reduce((a, b) => a + b, 0);
  }, [appSettings]);

  const weightsValid = weightTotal === 100;

  const handleAddSub = async () => {
    const name = newSub.trim().replace(/^r\//, '');
    if (!name) return;
    try {
      const sub = await addSubreddit(name);
      setSubreddits(prev => [...prev, sub]);
      setNewSub('');
      toast.success(`Added r/${name}`);
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || 'Failed to add subreddit');
    }
  };

  const handleRemoveSub = async (name: string) => {
    try {
      await removeSubreddit(name);
      setSubreddits(prev => prev.filter(s => s.name !== name));
      setConfirmRemove(null);
      toast.success(`Removed r/${name}`);
    } catch {
      toast.error('Failed to remove subreddit');
    }
  };

  const handleToggleSub = async (name: string) => {
    try {
      const result = await toggleSubreddit(name);
      setSubreddits(prev =>
        prev.map(s => s.name === name ? { ...s, enabled: result.enabled } : s)
      );
    } catch {
      toast.error('Failed to toggle subreddit');
    }
  };

  const handleAddPlatformSource = async () => {
    const query = newPlatformQuery.trim();
    if (!query) return;
    try {
      const src = await addPlatformSource(newPlatformType, query);
      setPlatformStatus(prev => prev ? {
        ...prev,
        sources: [...prev.sources, src],
      } : prev);
      setNewPlatformQuery('');
      toast.success(`Added ${newPlatformType} source: ${query}`);
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || 'Failed to add platform source');
    }
  };

  const handleRemovePlatformSource = async (id: number) => {
    try {
      await removePlatformSource(id);
      setPlatformStatus(prev => prev ? {
        ...prev,
        sources: prev.sources.filter(s => s.id !== id),
      } : prev);
      toast.success('Platform source removed');
    } catch {
      toast.error('Failed to remove platform source');
    }
  };

  const handleTogglePlatformSource = async (id: number) => {
    try {
      const result = await togglePlatformSource(id);
      setPlatformStatus(prev => prev ? {
        ...prev,
        sources: prev.sources.map(s => s.id === id ? { ...s, enabled: result.enabled } : s),
      } : prev);
    } catch {
      toast.error('Failed to toggle platform source');
    }
  };

  const handleAddKeyword = () => {
    const kw = newKeyword.trim().toLowerCase();
    if (!kw || !appSettings) return;
    if (appSettings.keywords.includes(kw)) {
      toast.error('Keyword already exists');
      return;
    }
    setAppSettings({
      ...appSettings,
      keywords: [...appSettings.keywords, kw],
    });
    setNewKeyword('');
  };

  const handleRemoveKeyword = (kw: string) => {
    if (!appSettings) return;
    setAppSettings({
      ...appSettings,
      keywords: appSettings.keywords.filter(k => k !== kw),
    });
  };

  const handleAddNegKeyword = () => {
    const kw = newNegKeyword.trim().toLowerCase();
    if (!kw || !appSettings) return;
    if (appSettings.negative_keywords.includes(kw)) {
      toast.error('Negative keyword already exists');
      return;
    }
    setAppSettings({
      ...appSettings,
      negative_keywords: [...appSettings.negative_keywords, kw],
    });
    setNewNegKeyword('');
  };

  const handleRemoveNegKeyword = (kw: string) => {
    if (!appSettings) return;
    setAppSettings({
      ...appSettings,
      negative_keywords: appSettings.negative_keywords.filter(k => k !== kw),
    });
  };

  const handleTimezoneChange = (tz: string) => {
    if (!appSettings) return;
    setAppSettings({ ...appSettings, user_timezone: tz });
  };

  const handleWeightChange = (key: string, value: number) => {
    if (!appSettings) return;
    setAppSettings({
      ...appSettings,
      scoring_weights: { ...appSettings.scoring_weights, [key]: value },
    });
  };

  const handleSaveSettings = async () => {
    if (!appSettings) return;
    if (!weightsValid) {
      toast.error(`Scoring weights must total 100 (currently ${weightTotal})`);
      return;
    }
    setSaving(true);
    try {
      await updateSettings(appSettings);
      toast.success('Settings saved');
    } catch {
      toast.error('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleResetSettings = async () => {
    setLoading(true);
    try {
      const settings = await fetchSettings();
      setAppSettings(settings);
      toast.success('Settings reloaded');
    } catch {
      toast.error('Failed to reload settings');
    } finally {
      setLoading(false);
    }
  };

  const weightLabels: Record<string, string> = {
    has_budget: 'Has Budget',
    budget_range: 'Budget in Range',
    has_contact: 'Has Contact Info',
    recency: 'Post Recency',
    keyword_relevance: 'Keyword Match',
    author_reputation: 'Author Reputation',
  };

  if (loading) {
    return (
      <div className="space-y-6" role="status" aria-busy="true">
        <div className="skeleton h-10 w-48 rounded-xl" />
        {[...Array(3)].map((_, i) => (
          <div key={i} className="skeleton h-40 rounded-2xl" />
        ))}
      </div>
    );
  }

  return (
    <Tooltip.Provider delayDuration={300}>
      <div className="space-y-8 max-w-4xl">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
          <p className="text-dim mt-1">Configure scraping, notifications, and scoring weights</p>
        </div>

        {/* Auto-Scrape */}
        <section aria-label="Scheduled scraping" className="card p-6 rounded-2xl border border-border bg-surface-2">
          <div className="flex items-center gap-2 mb-4">
            <Timer className="h-5 w-5 text-accent" aria-hidden="true" />
            <h2 className="text-xl font-bold">Auto-Scrape Schedule</h2>
          </div>
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <label htmlFor="scrape-interval" className="text-sm font-medium w-40">Interval (minutes)</label>
              <input
                id="scrape-interval"
                type="number"
                min={5}
                max={1440}
                value={appSettings?.scrape_interval_minutes || 60}
                onChange={e => setAppSettings(prev => prev ? { ...prev, scrape_interval_minutes: Number(e.target.value) } : prev)}
                className="w-28 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text min-h-[44px] tabular-nums"
              />
            </div>
            <div className="flex items-center gap-4">
              <label htmlFor="scrape-limit" className="text-sm font-medium w-40">Leads per source</label>
              <input
                id="scrape-limit"
                type="number"
                min={1}
                max={500}
                value={appSettings?.scrape_limit_per_source || 50}
                onChange={e => setAppSettings({ ...appSettings!, scrape_limit_per_source: Number(e.target.value) })}
                className="w-28 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text min-h-[44px] tabular-nums"
              />
              <span className="text-xs text-dim">per subreddit / platform query (1–500)</span>
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-40">Auto-Scrape Enabled</label>
              <Switch.Root
                checked={appSettings?.scrape_enabled ?? false}
                onCheckedChange={checked => setAppSettings(prev => prev ? { ...prev, scrape_enabled: checked } : prev)}
                className="relative h-6 w-11 rounded-full bg-surface transition-colors data-[state=checked]:bg-accent"
                aria-label="Toggle auto-scrape"
              >
                <Switch.Thumb className="block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow-md transition-transform data-[state=checked]:translate-x-[22px]" />
              </Switch.Root>
              <span className="text-xs text-dim">{appSettings?.scrape_enabled ? 'Enabled — scraper runs on schedule' : 'Disabled'}</span>
            </div>
          </div>
        </section>

        {/* Notifications */}
        <section aria-label="Notification settings" className="card p-6 rounded-2xl border border-border bg-surface-2">
          <div className="flex items-center gap-2 mb-4">
            <Bell className="h-5 w-5 text-accent" aria-hidden="true" />
            <h2 className="text-xl font-bold">Notifications</h2>
          </div>
          <p className="text-sm text-dim mb-4">Get alerted when high-score leads are found</p>
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <label htmlFor="notify-score" className="text-sm font-medium w-40 shrink-0">Min Score to Notify</label>
              <input
                id="notify-score"
                type="number"
                min={0}
                max={100}
                value={appSettings?.notify_min_score || 60}
                onChange={e => setAppSettings(prev => prev ? { ...prev, notify_min_score: Number(e.target.value) } : prev)}
                className="w-28 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text min-h-[44px] tabular-nums"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <label htmlFor="discord-webhook" className="text-sm font-medium w-40 shrink-0">Discord Webhook</label>
              <input
                id="discord-webhook"
                type="url"
                value={appSettings?.discord_webhook_url || ''}
                onChange={e => setAppSettings(prev => prev ? { ...prev, discord_webhook_url: e.target.value } : prev)}
                placeholder="https://discord.com/api/webhooks/..."
                className="flex-1 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text placeholder:text-dim min-h-[44px]"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <label htmlFor="crm-webhook" className="text-sm font-medium w-40 shrink-0">CRM Webhook (Export)</label>
              <input
                id="crm-webhook"
                type="url"
                value={appSettings?.crm_webhook_url || ''}
                onChange={e => setAppSettings(prev => prev ? { ...prev, crm_webhook_url: e.target.value } : prev)}
                placeholder="https://hooks.zapier.com/..."
                className="flex-1 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text placeholder:text-dim min-h-[44px]"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <label htmlFor="email-to" className="text-sm font-medium w-40 shrink-0">Email Recipient</label>
              <input
                id="email-to"
                type="email"
                value={appSettings?.email_to || ''}
                onChange={e => setAppSettings(prev => prev ? { ...prev, email_to: e.target.value } : prev)}
                placeholder="you@example.com"
                className="flex-1 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text placeholder:text-dim min-h-[44px]"
              />
            </div>
            <p className="text-xs text-dim">
              Email requires SMTP settings via env vars: RLE_EMAIL_SMTP_HOST, RLE_EMAIL_SMTP_PORT, RLE_EMAIL_SMTP_USER, RLE_EMAIL_SMTP_PASS, RLE_EMAIL_FROM
            </p>
          </div>
        </section>

        {/* Subreddits */}
        <section aria-label="Subreddit management" className="card p-6 rounded-2xl border border-border bg-surface-2">
          <h2 className="text-xl font-bold mb-4">Subreddits</h2>

          <div className="flex gap-2 mb-4">
            <input
              type="text"
              value={newSub}
              onChange={e => setNewSub(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAddSub()}
              placeholder="Add subreddit (e.g. forhire)"
              aria-label="New subreddit name"
              className="flex-1 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text placeholder:text-dim min-h-[44px]"
            />
            <button
              onClick={handleAddSub}
              disabled={!newSub.trim()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white font-medium text-sm hover:bg-accent-hover disabled:opacity-40 transition-colors min-h-[44px]"
              aria-label="Add subreddit"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
          </div>

          <div className="space-y-2" role="list" aria-label="Configured subreddits">
            {subreddits.map(sub => (
              <div
                key={sub.name}
                role="listitem"
                className="flex items-center justify-between p-3 rounded-xl bg-surface-3 border border-border"
              >
                <div className="flex items-center gap-3">
                  <Switch.Root
                    checked={sub.enabled}
                    onCheckedChange={() => handleToggleSub(sub.name)}
                    className="relative h-6 w-11 rounded-full bg-surface transition-colors data-[state=checked]:bg-accent"
                    aria-label={`${sub.enabled ? 'Disable' : 'Enable'} r/${sub.name}`}
                  >
                    <Switch.Thumb className="block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow-md transition-transform data-[state=checked]:translate-x-[22px]" />
                  </Switch.Root>
                  <span className={sub.enabled ? 'font-medium' : 'text-dim'}>
                    r/{sub.name}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {sub.last_scraped && (
                    <span className="text-xs text-dim hidden sm:inline">
                      Last: {new Date(sub.last_scraped).toLocaleDateString()}
                    </span>
                  )}
                  <button
                    onClick={() => setConfirmRemove(sub.name)}
                    className="p-2 rounded-lg text-dim hover:text-danger hover:bg-danger/10 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
                    aria-label={`Remove r/${sub.name}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Platform Sources (Twitter, HN, Upwork) */}
        <section aria-label="Platform source management" className="card p-6 rounded-2xl border border-border bg-surface-2">
          <div className="flex items-center gap-2 mb-2">
            <Layers className="h-5 w-5 text-accent" aria-hidden="true" />
            <h2 className="text-xl font-bold">Platform Sources</h2>
          </div>
          <p className="text-sm text-dim mb-4">
            Scrape leads from Twitter/X, Hacker News, and Upwork alongside Reddit
          </p>

          {platformStatus && (
            <div className="flex flex-wrap gap-2 mb-4">
              {Object.entries(platformStatus.config_status).map(([name, cfg]) => (
                <span
                  key={name}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-full ${
                    cfg.configured
                      ? 'bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/20'
                      : 'bg-zinc-500/10 text-zinc-400 ring-1 ring-zinc-500/20'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${cfg.configured ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
                  {name}: {cfg.method}
                </span>
              ))}
            </div>
          )}

          <div className="flex gap-2 mb-4">
            <select
              value={newPlatformType}
              onChange={e => setNewPlatformType(e.target.value)}
              className="w-36 px-3 py-2.5 rounded-xl bg-surface-3 border border-border text-text text-sm min-h-[44px]"
              aria-label="Platform type"
            >
              <option value="twitter">Twitter/X</option>
              <option value="upwork">Upwork</option>
              <option value="hackernews">Hacker News</option>
            </select>
            <input
              type="text"
              value={newPlatformQuery}
              onChange={e => setNewPlatformQuery(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAddPlatformSource()}
              placeholder={
                newPlatformType === 'twitter' ? 'Search query (e.g. hiring freelance developer)' :
                newPlatformType === 'upwork' ? 'Job search term (e.g. python developer)' :
                'Thread name (e.g. who-is-hiring)'
              }
              aria-label="Platform search query"
              className="flex-1 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text placeholder:text-dim min-h-[44px]"
            />
            <button
              onClick={handleAddPlatformSource}
              disabled={!newPlatformQuery.trim()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white font-medium text-sm hover:bg-accent-hover disabled:opacity-40 transition-colors min-h-[44px]"
              aria-label="Add platform source"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
          </div>

          <div className="space-y-2" role="list" aria-label="Platform sources">
            {platformStatus?.sources.map(src => (
              <div
                key={src.id}
                role="listitem"
                className="flex items-center justify-between p-3 rounded-xl bg-surface-3 border border-border"
              >
                <div className="flex items-center gap-3">
                  <Switch.Root
                    checked={src.enabled}
                    onCheckedChange={() => handleTogglePlatformSource(src.id)}
                    className="relative h-6 w-11 rounded-full bg-surface transition-colors data-[state=checked]:bg-accent"
                    aria-label={`${src.enabled ? 'Disable' : 'Enable'} ${src.platform}: ${src.query}`}
                  >
                    <Switch.Thumb className="block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow-md transition-transform data-[state=checked]:translate-x-[22px]" />
                  </Switch.Root>
                  <span className={`px-2 py-0.5 text-[10px] font-bold rounded uppercase tracking-wider ${
                    src.platform === 'twitter' ? 'bg-sky-500/20 text-sky-400' :
                    src.platform === 'upwork' ? 'bg-green-500/20 text-green-400' :
                    src.platform === 'hackernews' ? 'bg-orange-500/20 text-orange-400' :
                    'bg-zinc-500/20 text-zinc-400'
                  }`}>
                    {src.platform === 'hackernews' ? 'HN' : src.platform === 'twitter' ? 'X' : src.platform}
                  </span>
                  <span className={src.enabled ? 'font-medium text-sm' : 'text-dim text-sm'}>
                    {src.query}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {src.last_scraped && (
                    <span className="text-xs text-dim hidden sm:inline">
                      Last: {new Date(src.last_scraped).toLocaleDateString()}
                    </span>
                  )}
                  <button
                    onClick={() => handleRemovePlatformSource(src.id)}
                    className="p-2 rounded-lg text-dim hover:text-danger hover:bg-danger/10 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
                    aria-label={`Remove ${src.platform}: ${src.query}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
            {(!platformStatus?.sources || platformStatus.sources.length === 0) && (
              <p className="text-sm text-dim text-center py-4">No platform sources configured yet</p>
            )}
          </div>

          <p className="text-xs text-dim mt-3">
            Twitter requires API bearer token (set RLE_TWITTER_BEARER_TOKEN). HN and Upwork work out of the box.
          </p>
        </section>

        {/* Keywords */}
        <section aria-label="Keyword configuration" className="card p-6 rounded-2xl border border-border bg-surface-2">
          <h2 className="text-xl font-bold mb-4">Keywords</h2>
          <p className="text-sm text-dim mb-4">Skills and technologies to detect in posts</p>

          <div className="flex gap-2 mb-4">
            <input
              type="text"
              value={newKeyword}
              onChange={e => setNewKeyword(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAddKeyword()}
              placeholder="Add keyword (e.g. Next.js)"
              aria-label="New keyword"
              className="flex-1 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text placeholder:text-dim min-h-[44px]"
            />
            <button
              onClick={handleAddKeyword}
              disabled={!newKeyword.trim()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white font-medium text-sm hover:bg-accent-hover disabled:opacity-40 transition-colors min-h-[44px]"
              aria-label="Add keyword"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
          </div>

          <div className="flex flex-wrap gap-2" role="list" aria-label="Configured keywords">
            {appSettings?.keywords.map(kw => (
              <span
                key={kw}
                role="listitem"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent/10 text-accent text-sm ring-1 ring-accent/20"
              >
                {kw}
                <button
                  onClick={() => handleRemoveKeyword(kw)}
                  className="hover:text-danger transition-colors p-0.5"
                  aria-label={`Remove keyword ${kw}`}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        </section>

        {/* Negative / Dealbreaker Keywords */}
        <section aria-label="Negative keyword configuration" className="card p-6 rounded-2xl border border-border bg-surface-2">
          <div className="flex items-center gap-2 mb-2">
            <ShieldAlert className="h-5 w-5 text-red-400" aria-hidden="true" />
            <h2 className="text-xl font-bold">Red Flag Keywords</h2>
          </div>
          <p className="text-sm text-dim mb-4">
            Posts containing these terms get an automatic score of 0. Use &ldquo;Hide flagged&rdquo; on the Leads page to remove them entirely.
          </p>

          <div className="flex gap-2 mb-4">
            <input
              type="text"
              value={newNegKeyword}
              onChange={e => setNewNegKeyword(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAddNegKeyword()}
              placeholder="Add dealbreaker (e.g. unpaid)"
              aria-label="New negative keyword"
              className="flex-1 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text placeholder:text-dim min-h-[44px]"
            />
            <button
              onClick={handleAddNegKeyword}
              disabled={!newNegKeyword.trim()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-500/80 text-white font-medium text-sm hover:bg-red-500 disabled:opacity-40 transition-colors min-h-[44px]"
              aria-label="Add negative keyword"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
          </div>

          <div className="flex flex-wrap gap-2" role="list" aria-label="Negative keywords">
            {appSettings?.negative_keywords.map(kw => (
              <span
                key={kw}
                role="listitem"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-500/15 text-red-400 text-sm ring-1 ring-red-500/30"
              >
                {kw}
                <button
                  onClick={() => handleRemoveNegKeyword(kw)}
                  className="hover:text-white transition-colors p-0.5"
                  aria-label={`Remove negative keyword ${kw}`}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        </section>

        {/* User Timezone / Location */}
        <section aria-label="Timezone configuration" className="card p-6 rounded-2xl border border-border bg-surface-2">
          <div className="flex items-center gap-2 mb-2">
            <Globe className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <h2 className="text-xl font-bold">Your Timezone</h2>
          </div>
          <p className="text-sm text-dim mb-4">
            Used to filter leads by geographic requirements. Posts tagged with a region that doesn&apos;t match your timezone will be easy to spot.
          </p>

          <select
            value={appSettings?.user_timezone || ''}
            onChange={e => handleTimezoneChange(e.target.value)}
            className="w-full max-w-xs px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text min-h-[44px]"
            aria-label="Select your timezone region"
          >
            <option value="">Not set</option>
            <optgroup label="Americas">
              <option value="America">US / North America</option>
              <option value="America/New_York">US East (EST/EDT)</option>
              <option value="America/Chicago">US Central (CST/CDT)</option>
              <option value="America/Denver">US Mountain (MST/MDT)</option>
              <option value="America/Los_Angeles">US West (PST/PDT)</option>
            </optgroup>
            <optgroup label="Europe">
              <option value="Europe">Europe (general)</option>
              <option value="Europe/London">UK (GMT/BST)</option>
              <option value="Europe/Berlin">Central Europe (CET/CEST)</option>
              <option value="Europe/Helsinki">Eastern Europe (EET/EEST)</option>
            </optgroup>
            <optgroup label="Asia / Pacific">
              <option value="Asia">Asia (general)</option>
              <option value="Asia/Kolkata">India (IST)</option>
              <option value="Asia/Tokyo">Japan (JST)</option>
              <option value="Asia/Seoul">Korea (KST)</option>
              <option value="Australia">Australia (AEST)</option>
            </optgroup>
          </select>
        </section>

        {/* Scoring Weights */}
        <section aria-label="Scoring weight configuration" className="card p-6 rounded-2xl border border-border bg-surface-2">
          <h2 className="text-xl font-bold mb-2">Scoring Weights</h2>

          <div className={`flex items-center gap-2 mb-4 p-3 rounded-xl text-sm ${
            weightsValid
              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
              : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
          }`}>
            {weightsValid ? (
              <CheckCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              Total: <strong className="font-mono">{weightTotal}</strong>/100
              {!weightsValid && ' — adjust sliders so the total equals 100'}
            </span>
          </div>

          <div className="space-y-4">
            {appSettings && Object.entries(appSettings.scoring_weights).map(([key, value]) => (
              <div key={key} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <label htmlFor={`weight-${key}`} className="text-sm font-medium w-40 shrink-0">
                  {weightLabels[key] || key}
                </label>
                <div className="flex items-center gap-3 flex-1">
                  <input
                    id={`weight-${key}`}
                    type="range"
                    min={0}
                    max={100}
                    value={value}
                    onChange={e => handleWeightChange(key, Number(e.target.value))}
                    className="flex-1 h-2 rounded-full appearance-none bg-surface-3 accent-accent"
                    aria-valuenow={value}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  />
                  <span className="text-sm font-mono w-8 text-right tabular-nums">{value}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Save */}
        <div className="flex gap-3 sticky bottom-4">
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <button
                onClick={handleSaveSettings}
                disabled={saving || !weightsValid}
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-accent text-white font-semibold text-sm hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors min-h-[48px] shadow-lg shadow-accent/25"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </Tooltip.Trigger>
            {!weightsValid && (
              <Tooltip.Portal>
                <Tooltip.Content
                  className="px-3 py-2 rounded-lg bg-surface-3 border border-border text-xs text-amber-400 shadow-xl max-w-xs"
                  sideOffset={8}
                >
                  Scoring weights must total exactly 100 before saving
                  <Tooltip.Arrow className="fill-surface-3" />
                </Tooltip.Content>
              </Tooltip.Portal>
            )}
          </Tooltip.Root>
          <button
            onClick={handleResetSettings}
            className="flex items-center gap-2 px-6 py-3 rounded-xl bg-surface-3 border border-border text-dim font-medium text-sm hover:text-text hover:border-accent/50 transition-colors min-h-[48px]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset
          </button>
        </div>

        {/* Remove confirmation dialog */}
        <Dialog.Root open={!!confirmRemove} onOpenChange={open => !open && setConfirmRemove(null)}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50" />
            <Dialog.Content className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-sm p-6 rounded-2xl bg-surface-2 border border-border shadow-2xl z-50">
              <Dialog.Title className="text-lg font-bold">Remove subreddit</Dialog.Title>
              <Dialog.Description className="text-sm text-dim mt-2">
                Are you sure you want to remove <strong>r/{confirmRemove}</strong>? Existing leads from this subreddit will not be deleted.
              </Dialog.Description>
              <div className="flex justify-end gap-3 mt-6">
                <Dialog.Close asChild>
                  <button className="px-4 py-2 rounded-xl bg-surface-3 border border-border text-sm font-medium hover:border-accent/50 transition-colors min-h-[44px]">
                    Cancel
                  </button>
                </Dialog.Close>
                <button
                  onClick={() => confirmRemove && handleRemoveSub(confirmRemove)}
                  className="px-4 py-2 rounded-xl bg-danger text-white text-sm font-medium hover:bg-danger/90 transition-colors min-h-[44px]"
                >
                  Remove
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    </Tooltip.Provider>
  );
}
