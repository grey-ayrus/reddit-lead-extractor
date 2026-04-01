import { ExternalLink, Mail, MessageCircle, Clock, Tag, DollarSign, ChevronDown, ChevronUp, AlertTriangle, Globe, Bookmark, MessageSquare, Send, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import * as Tooltip from '@radix-ui/react-tooltip';
import { ScoreBadge } from './ScoreBadge';
import { toggleBookmark, updateLeadStatus, exportToCRM, type Lead } from '../lib/api';

interface LeadCardProps {
  lead: Lead;
  onUpdate?: (lead: Lead) => void;
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const hours = Math.floor(diff / 3600000);
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

function PostTypeBadge({ type }: { type: string }) {
  if (type === 'hiring') {
    return <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30">Hiring</span>;
  }
  if (type === 'for_hire') {
    return <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-blue-500/20 text-blue-400 ring-1 ring-blue-500/30">For Hire</span>;
  }
  return <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-zinc-500/20 text-zinc-400 ring-1 ring-zinc-500/30">Unknown</span>;
}

const STATUS_STYLES: Record<string, string> = {
  new: 'bg-blue-500/20 text-blue-400 ring-blue-500/30',
  contacted: 'bg-amber-500/20 text-amber-400 ring-amber-500/30',
  interested: 'bg-emerald-500/20 text-emerald-400 ring-emerald-500/30',
  archived: 'bg-zinc-500/20 text-zinc-400 ring-zinc-500/30',
};

const STATUSES = ['new', 'contacted', 'interested', 'archived'] as const;

export function LeadCard({ lead, onUpdate }: LeadCardProps) {
  const [showBody, setShowBody] = useState(false);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [exporting, setExporting] = useState(false);

  const budgetStr = lead.budget_min
    ? lead.budget_max && lead.budget_max !== lead.budget_min
      ? `$${lead.budget_min} – $${lead.budget_max}`
      : `$${lead.budget_min}`
    : null;

  const visibleSkills = showAllSkills ? lead.skills : lead.skills.slice(0, 6);
  const hiddenCount = lead.skills.length - 6;

  const handleBookmark = async () => {
    try {
      const updated = await toggleBookmark(lead.id);
      onUpdate?.(updated);
    } catch {
      toast.error('Failed to toggle bookmark');
    }
  };

  const handleStatus = async (status: string) => {
    try {
      const updated = await updateLeadStatus(lead.id, { status });
      onUpdate?.(updated);
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportToCRM(lead.id);
      toast.success('Lead exported to CRM');
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || 'Failed to export lead');
    } finally {
      setExporting(false);
    }
  };

  return (
    <article
      className="card rounded-2xl border border-border bg-surface-2 p-5 transition-all hover:border-accent/30"
      aria-label={`Lead: ${lead.title}`}
    >
      <div className="flex items-start gap-4">
        <ScoreBadge score={lead.score} />

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <PostTypeBadge type={lead.post_type} />
            <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ring-1 ${STATUS_STYLES[lead.status] || STATUS_STYLES.new}`}>
              {lead.status}
            </span>
            {lead.source_type === 'comment' && (
              <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-purple-500/20 text-purple-400 ring-1 ring-purple-500/30">
                <MessageSquare className="h-2.5 w-2.5 inline mr-0.5" aria-hidden="true" />
                Comment
              </span>
            )}
            {lead.source_platform && lead.source_platform !== 'reddit' && (
              <PlatformBadge platform={lead.source_platform} />
            )}
            <span className="text-xs text-dim">{lead.source_platform === 'reddit' ? `r/${lead.subreddit}` : lead.subreddit}</span>
            <span className="text-xs text-dim flex items-center gap-1">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <time dateTime={lead.created_at}>{timeAgo(lead.created_at)}</time>
            </span>
          </div>

          <h3 className="text-base font-semibold leading-snug mb-2 line-clamp-2">
            <Link
              to={`/leads/${lead.id}`}
              className="hover:text-accent transition-colors inline-flex items-center gap-1.5"
            >
              {lead.title}
            </Link>
          </h3>

          <div className="flex flex-wrap items-center gap-3 text-xs text-dim">
            <span>u/{lead.author}</span>
            {budgetStr && (
              <span className="flex items-center gap-1 text-success font-medium">
                <DollarSign className="h-3 w-3" aria-hidden="true" />
                {budgetStr}
              </span>
            )}
            {lead.contact_email && (
                <Tooltip.Root>
                  <Tooltip.Trigger asChild>
                    <a
                      href={`mailto:${lead.contact_email}`}
                      className="flex items-center gap-1 text-accent hover:underline"
                      aria-label={`Email ${lead.contact_email}`}
                    >
                      <Mail className="h-3 w-3" aria-hidden="true" />
                      Email
                    </a>
                  </Tooltip.Trigger>
                  <Tooltip.Portal>
                    <Tooltip.Content
                      className="px-3 py-1.5 rounded-lg bg-surface-3 border border-border text-xs text-text shadow-xl"
                      sideOffset={5}
                    >
                      {lead.contact_email}
                      <Tooltip.Arrow className="fill-surface-3" />
                    </Tooltip.Content>
                  </Tooltip.Portal>
                </Tooltip.Root>
            )}
            {lead.contact_discord && (
                <Tooltip.Root>
                  <Tooltip.Trigger asChild>
                    <span className="flex items-center gap-1 text-indigo-400 cursor-default">
                      <MessageCircle className="h-3 w-3" aria-hidden="true" />
                      Discord
                    </span>
                  </Tooltip.Trigger>
                  <Tooltip.Portal>
                    <Tooltip.Content
                      className="px-3 py-1.5 rounded-lg bg-surface-3 border border-border text-xs text-text shadow-xl"
                      sideOffset={5}
                    >
                      {lead.contact_discord}
                      <Tooltip.Arrow className="fill-surface-3" />
                    </Tooltip.Content>
                  </Tooltip.Portal>
                </Tooltip.Root>
            )}
            <a
              href={lead.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-dim hover:text-accent transition-colors ml-auto"
              aria-label={`Open on ${lead.source_platform || 'Reddit'}`}
            >
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
              {lead.source_platform === 'hackernews' ? 'HN' : lead.source_platform === 'upwork' ? 'Upwork' : lead.source_platform === 'twitter' ? 'X' : 'Reddit'}
            </a>
          </div>

          {lead.negative_flags && lead.negative_flags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2" role="list" aria-label="Red flags">
              {lead.negative_flags.map(flag => (
                <span
                  key={flag}
                  role="listitem"
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full bg-red-500/15 text-red-400 ring-1 ring-red-500/30"
                >
                  <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                  {flag}
                </span>
              ))}
            </div>
          )}

          {lead.geo_region && (
            <div className="flex items-center gap-1.5 mt-1.5 text-xs text-amber-400">
              <Globe className="h-3 w-3" aria-hidden="true" />
              <span>{lead.geo_region}{lead.geo_timezone ? ` (${lead.geo_timezone})` : ''}</span>
            </div>
          )}

          {lead.skills.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2" role="list" aria-label="Required skills">
              {visibleSkills.map(s => (
                <span
                  key={s}
                  role="listitem"
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full bg-accent/10 text-accent ring-1 ring-accent/20"
                >
                  <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                  {s}
                </span>
              ))}
              {hiddenCount > 0 && !showAllSkills && (
                <button
                  onClick={() => setShowAllSkills(true)}
                  className="text-xs text-dim hover:text-accent transition-colors"
                >
                  +{hiddenCount} more
                </button>
              )}
              {showAllSkills && hiddenCount > 0 && (
                <button
                  onClick={() => setShowAllSkills(false)}
                  className="text-xs text-dim hover:text-accent transition-colors"
                >
                  show less
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1 shrink-0">
          <button
            onClick={handleExport}
            disabled={exporting}
            aria-label="Export lead to CRM"
            title="Export to CRM"
            className="p-2 rounded-lg transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center text-dim hover:text-accent hover:bg-accent/10 disabled:opacity-50"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
          <button
            onClick={handleBookmark}
            aria-label={lead.bookmarked ? 'Remove bookmark' : 'Bookmark this lead'}
            className={`p-2 rounded-lg transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center ${
              lead.bookmarked
                ? 'text-amber-400 bg-amber-500/10'
                : 'text-dim hover:text-amber-400 hover:bg-amber-500/10'
            }`}
          >
            <Bookmark className={`h-4 w-4 ${lead.bookmarked ? 'fill-current' : ''}`} />
          </button>
          <select
            value={lead.status}
            onChange={e => handleStatus(e.target.value)}
            aria-label="Set lead status"
            className="px-1.5 py-1 rounded-lg bg-surface-3 border border-border text-xs text-dim min-h-[32px] cursor-pointer"
          >
            {STATUSES.map(s => (
              <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
        </div>
      </div>

      {lead.body && (
        <div className="mt-3 ml-12">
          <button
            onClick={() => setShowBody(!showBody)}
            aria-expanded={showBody}
            className="flex items-center gap-1 text-xs text-dim hover:text-text transition-colors min-h-[44px] -my-2"
          >
            {showBody ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {showBody ? 'Collapse' : 'Expand'} post
          </button>
          {showBody && (
            <div className="mt-2 p-3 rounded-lg bg-surface-3 text-sm text-dim leading-relaxed whitespace-pre-wrap max-h-80 overflow-y-auto">
              {lead.body}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

const PLATFORM_COLORS: Record<string, string> = {
  hackernews: 'bg-orange-500/20 text-orange-400 ring-orange-500/30',
  twitter: 'bg-sky-500/20 text-sky-400 ring-sky-500/30',
  upwork: 'bg-green-500/20 text-green-400 ring-green-500/30',
};

const PLATFORM_LABELS: Record<string, string> = {
  hackernews: 'HN',
  twitter: 'X',
  upwork: 'Upwork',
};

function PlatformBadge({ platform }: { platform: string }) {
  return (
    <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ring-1 ${PLATFORM_COLORS[platform] || 'bg-zinc-500/20 text-zinc-400 ring-zinc-500/30'}`}>
      {PLATFORM_LABELS[platform] || platform}
    </span>
  );
}
