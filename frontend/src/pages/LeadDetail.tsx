import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft, ExternalLink, Mail, MessageCircle, Clock,
  Tag, DollarSign, User, Shield, Calendar, AlertTriangle, Globe, Cpu,
  Sparkles, Loader2, Brain, Target, MessageSquare, TrendingUp, Copy, Check, Send,
} from 'lucide-react';
import * as Tooltip from '@radix-ui/react-tooltip';
import toast from 'react-hot-toast';
import { fetchLead, analyzeLead, getSmartScore, updateLeadStatus, exportToCRM, type Lead, type LeadAnalysis, type SmartScore } from '../lib/api';
import { ScoreBadge } from '../components/ScoreBadge';

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const hours = Math.floor(diff / 3600000);
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

export default function LeadDetail() {
  const { id } = useParams<{ id: string }>();
  const [lead, setLead] = useState<Lead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [analysis, setAnalysis] = useState<LeadAnalysis | null>(null);
  const [smartScore, setSmartScore] = useState<SmartScore | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [scoring, setScoring] = useState(false);
  const [copiedOutreach, setCopiedOutreach] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesText, setNotesText] = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError(false);
    fetchLead(Number(id))
      .then(setLead)
      .catch(() => {
        setError(true);
        toast.error('Failed to load lead');
      })
      .finally(() => setLoading(false));
  }, [id]);

  const handleAnalyze = async () => {
    if (!id || analyzing) return;
    setAnalyzing(true);
    try {
      const result = await analyzeLead(Number(id));
      setAnalysis(result);
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || 'AI analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSmartScore = async () => {
    if (!id || scoring) return;
    setScoring(true);
    try {
      const result = await getSmartScore(Number(id));
      setSmartScore(result);
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || 'Smart scoring failed');
    } finally {
      setScoring(false);
    }
  };

  const handleCopyOutreach = async () => {
    if (!analysis?.outreach_suggestion) return;
    try {
      await navigator.clipboard.writeText(analysis.outreach_suggestion);
      setCopiedOutreach(true);
      toast.success('Outreach message copied!');
      setTimeout(() => setCopiedOutreach(false), 2000);
    } catch {
      toast.error('Failed to copy — try selecting the text manually');
    }
  };

  const [exporting, setExporting] = useState(false);
  const handleExportToCRM = async () => {
    if (!id || exporting) return;
    setExporting(true);
    try {
      await exportToCRM(Number(id));
      toast.success('Lead exported to CRM successfully!');
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || 'Failed to export lead');
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-4xl" role="status" aria-busy="true">
        <div className="skeleton h-8 w-32 rounded-lg" />
        <div className="skeleton h-12 w-3/4 rounded-xl" />
        <div className="skeleton h-64 rounded-2xl" />
      </div>
    );
  }

  if (error || !lead) {
    return (
      <div className="text-center py-20">
        <p className="text-xl font-medium text-dim">Lead not found</p>
        <Link
          to="/leads"
          className="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-xl text-sm text-accent hover:bg-accent/10 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to leads
        </Link>
      </div>
    );
  }

  const budgetStr = lead.budget_min
    ? lead.budget_max && lead.budget_max !== lead.budget_min
      ? `$${lead.budget_min} – $${lead.budget_max}`
      : `$${lead.budget_min}`
    : null;

  const postTypeLabel = lead.post_type === 'hiring' ? 'Hiring' :
    lead.post_type === 'for_hire' ? 'For Hire' : 'Unknown';
  const postTypeClass = lead.post_type === 'hiring'
    ? 'bg-emerald-500/20 text-emerald-400 ring-emerald-500/30'
    : lead.post_type === 'for_hire'
    ? 'bg-blue-500/20 text-blue-400 ring-blue-500/30'
    : 'bg-zinc-500/20 text-zinc-400 ring-zinc-500/30';

  const contacts = [
    lead.contact_email && { label: 'Email', value: lead.contact_email, href: `mailto:${lead.contact_email}`, icon: Mail },
    lead.contact_discord && { label: 'Discord', value: lead.contact_discord, icon: MessageCircle },
    lead.contact_other && { label: 'Other', value: lead.contact_other, icon: ExternalLink },
  ].filter(Boolean) as { label: string; value: string; href?: string; icon: any }[];

  return (
    <Tooltip.Provider delayDuration={300}>
      <div className="space-y-6 max-w-4xl">
        <div className="flex items-center justify-between">
          <Link
            to="/leads"
            className="inline-flex items-center gap-2 text-sm text-dim hover:text-accent transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to leads
          </Link>
          <button
            onClick={handleExportToCRM}
            disabled={exporting}
            className="inline-flex items-center gap-2 text-sm px-3 py-1.5 rounded-lg bg-surface-3 border border-border hover:border-accent/50 transition-colors disabled:opacity-50"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Export to CRM
          </button>
        </div>

        <div className="flex items-start gap-5">
          <ScoreBadge score={lead.score} size="lg" />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-full ring-1 ${postTypeClass}`}>
                {postTypeLabel}
              </span>
              <span className="text-sm text-dim">r/{lead.subreddit}</span>
              {lead.flair && (
                <span className="px-2 py-0.5 text-xs rounded-full bg-surface-3 text-dim ring-1 ring-border">
                  {lead.flair}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight leading-snug">{lead.title}</h1>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <InfoCard icon={User} label="Author" value={`u/${lead.author}`} />
          <InfoCard icon={Clock} label="Posted" value={timeAgo(lead.created_at)} subtext={new Date(lead.created_at).toLocaleString()} />
          <InfoCard icon={DollarSign} label="Budget" value={budgetStr || 'Not specified'} highlight={!!budgetStr} />
        </div>

        {(lead.author_karma > 0 || lead.author_age_days > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <InfoCard icon={Shield} label="Author Karma" value={lead.author_karma.toLocaleString()} />
            <InfoCard icon={Calendar} label="Account Age" value={lead.author_age_days > 0 ? `${lead.author_age_days} days` : 'Unknown'} />
          </div>
        )}

        {contacts.length > 0 && (
          <section className="card p-5 rounded-2xl border border-border bg-surface-2">
            <h2 className="text-lg font-bold mb-3">Contact Info</h2>
            <div className="flex flex-wrap gap-3">
              {contacts.map(c => (
                <div key={c.label} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-3 border border-border">
                  <c.icon className="h-4 w-4 text-accent" aria-hidden="true" />
                  <div>
                    <span className="text-xs text-dim block">{c.label}</span>
                    {c.href ? (
                      <a href={c.href} className="text-sm font-medium text-accent hover:underline">{c.value}</a>
                    ) : (
                      <span className="text-sm font-medium">{c.value}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {lead.negative_flags && lead.negative_flags.length > 0 && (
          <section className="card p-5 rounded-2xl border border-red-500/30 bg-red-500/5">
            <h2 className="text-lg font-bold mb-3 flex items-center gap-2 text-red-400">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              Red Flags Detected
            </h2>
            <div className="flex flex-wrap gap-2" role="list" aria-label="Red flags">
              {lead.negative_flags.map(flag => (
                <span
                  key={flag}
                  role="listitem"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full bg-red-500/15 text-red-400 ring-1 ring-red-500/30"
                >
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  {flag}
                </span>
              ))}
            </div>
            <p className="text-xs text-red-400/70 mt-3">This lead&apos;s score has been significantly penalized due to red-flag keywords.</p>
          </section>
        )}

        {(lead.geo_region || lead.source_platform !== 'reddit') && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {lead.geo_region && (
              <InfoCard icon={Globe} label="Region Requirement" value={`${lead.geo_region}${lead.geo_timezone ? ` (${lead.geo_timezone})` : ''}`} />
            )}
            {lead.source_platform !== 'reddit' && (
              <InfoCard icon={Cpu} label="Source Platform" value={lead.source_platform} />
            )}
          </div>
        )}

        {lead.skills.length > 0 && (
          <section className="card p-5 rounded-2xl border border-border bg-surface-2">
            <h2 className="text-lg font-bold mb-3">Skills & Technologies</h2>
            <div className="flex flex-wrap gap-2" role="list" aria-label="Detected skills">
              {lead.skills.map(s => (
                <span
                  key={s}
                  role="listitem"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full bg-accent/10 text-accent ring-1 ring-accent/20"
                >
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  {s}
                </span>
              ))}
            </div>
          </section>
        )}

        {lead.body && (
          <section className="card p-5 rounded-2xl border border-border bg-surface-2">
            <h2 className="text-lg font-bold mb-3">Full Post</h2>
            <div className="p-4 rounded-xl bg-surface-3 text-sm leading-relaxed whitespace-pre-wrap max-h-[600px] overflow-y-auto">
              {lead.body}
            </div>
          </section>
        )}

        <section className="card p-5 rounded-2xl border border-border bg-surface-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold">Notes</h2>
            {!editingNotes ? (
              <button
                onClick={() => { setEditingNotes(true); setNotesText(lead.notes || ''); }}
                className="text-xs text-accent hover:underline"
              >
                {lead.notes ? 'Edit' : 'Add notes'}
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    try {
                      const updated = await updateLeadStatus(lead.id, { notes: notesText });
                      setLead(updated);
                      setEditingNotes(false);
                      toast.success('Notes saved');
                    } catch { toast.error('Failed to save notes'); }
                  }}
                  className="text-xs px-2 py-1 rounded bg-accent text-white"
                >Save</button>
                <button onClick={() => setEditingNotes(false)} className="text-xs text-dim">Cancel</button>
              </div>
            )}
          </div>
          {editingNotes ? (
            <textarea
              value={notesText}
              onChange={e => setNotesText(e.target.value)}
              rows={4}
              className="w-full p-3 rounded-xl bg-surface-3 border border-border text-sm resize-none"
              placeholder="Add your notes about this lead..."
              autoFocus
            />
          ) : (
            <p className="text-sm text-dim whitespace-pre-wrap">{lead.notes || 'No notes yet.'}</p>
          )}
        </section>

        {/* AI Analysis Section */}
        <section className="card p-5 rounded-2xl border border-purple-500/20 bg-purple-500/5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-purple-400" />
              AI Analysis
            </h2>
            <div className="flex gap-2">
              <button
                onClick={handleSmartScore}
                disabled={scoring}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-purple-500/10 text-purple-400 border border-purple-500/20 hover:bg-purple-500/20 disabled:opacity-40 transition-colors"
              >
                {scoring ? <Loader2 className="h-3 w-3 animate-spin" /> : <TrendingUp className="h-3 w-3" />}
                Smart Score
              </button>
              <button
                onClick={handleAnalyze}
                disabled={analyzing}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-purple-500/10 text-purple-400 border border-purple-500/20 hover:bg-purple-500/20 disabled:opacity-40 transition-colors"
              >
                {analyzing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Brain className="h-3 w-3" />}
                Deep Analysis
              </button>
            </div>
          </div>

          {!analysis && !smartScore && (
            <p className="text-sm text-dim text-center py-4">
              Click &ldquo;Deep Analysis&rdquo; or &ldquo;Smart Score&rdquo; to get AI-powered insights on this lead
            </p>
          )}

          {smartScore && (
            <div className="space-y-3 mb-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <ScoreCard label="AI Score" value={smartScore.llm_score} />
                <ScoreCard label="Clarity" value={smartScore.clarity_score} />
                <ScoreCard label="Legitimacy" value={smartScore.legitimacy_score} />
                <ScoreCard label="Budget Fair" value={smartScore.budget_fairness} />
                <ScoreCard label="Demand" value={smartScore.demand_score} />
              </div>
              <p className="text-sm text-dim">{smartScore.reasoning}</p>
            </div>
          )}

          {analysis && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <span className={`px-3 py-1 text-sm font-semibold rounded-full ${
                  analysis.recommendation === 'strong' ? 'bg-emerald-500/20 text-emerald-400' :
                  analysis.recommendation === 'moderate' ? 'bg-amber-500/20 text-amber-400' :
                  analysis.recommendation === 'weak' ? 'bg-orange-500/20 text-orange-400' :
                  'bg-red-500/20 text-red-400'
                }`}>
                  {analysis.recommendation.toUpperCase()}
                </span>
                <span className="text-xs text-dim">
                  {Math.round(analysis.confidence * 100)}% confidence
                </span>
              </div>

              <p className="text-sm leading-relaxed">{analysis.summary}</p>

              <div className="p-3 rounded-xl bg-surface-3 border border-border">
                <p className="text-xs font-medium text-dim mb-1 flex items-center gap-1.5">
                  <Target className="h-3 w-3" /> Quality Assessment
                </p>
                <p className="text-sm">{analysis.quality_assessment}</p>
              </div>

              {analysis.actual_skills_needed.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-dim mb-2">Skills Actually Needed</p>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.actual_skills_needed.map(s => (
                      <span key={s} className="px-2.5 py-1 text-xs rounded-full bg-purple-500/10 text-purple-300 ring-1 ring-purple-500/20">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {analysis.estimated_budget && (
                <div className="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20">
                  <p className="text-xs font-medium text-emerald-400 mb-1">Estimated Budget</p>
                  <p className="text-sm">{analysis.estimated_budget}</p>
                </div>
              )}

              {analysis.red_flags.length > 0 && (
                <div className="p-3 rounded-xl bg-red-500/5 border border-red-500/20">
                  <p className="text-xs font-medium text-red-400 mb-2 flex items-center gap-1.5">
                    <AlertTriangle className="h-3 w-3" /> AI-Detected Red Flags
                  </p>
                  <ul className="space-y-1">
                    {analysis.red_flags.map((f, i) => (
                      <li key={i} className="text-sm text-red-300 flex items-start gap-1.5">
                        <span className="text-red-500 mt-1">&#x2022;</span> {f}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {analysis.outreach_suggestion && (
                <div className="p-3 rounded-xl bg-accent/5 border border-accent/20">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-medium text-accent flex items-center gap-1.5">
                      <MessageSquare className="h-3 w-3" /> Suggested Outreach Opening
                    </p>
                    <button
                      onClick={handleCopyOutreach}
                      className="flex items-center gap-1 text-[10px] text-dim hover:text-accent transition-colors"
                    >
                      {copiedOutreach ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedOutreach ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="text-sm italic leading-relaxed">&ldquo;{analysis.outreach_suggestion}&rdquo;</p>
                </div>
              )}
            </div>
          )}
        </section>

        <div className="flex gap-3">
          <a
            href={lead.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 px-5 py-3 rounded-xl bg-accent text-white font-semibold text-sm hover:bg-accent-hover transition-colors min-h-[48px] shadow-lg shadow-accent/25"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {lead.source_platform === 'hackernews' ? 'Open on Hacker News' :
             lead.source_platform === 'twitter' ? 'Open on X' :
             lead.source_platform === 'upwork' ? 'Open on Upwork' : 'Open on Reddit'}
          </a>
        </div>
      </div>
    </Tooltip.Provider>
  );
}

function InfoCard({
  icon: Icon,
  label,
  value,
  subtext,
  highlight = false,
}: {
  icon: any;
  label: string;
  value: string;
  subtext?: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 p-4 rounded-xl bg-surface-2 border border-border">
      <Icon className={`h-5 w-5 ${highlight ? 'text-success' : 'text-dim'}`} aria-hidden="true" />
      <div>
        <span className="text-xs text-dim block">{label}</span>
        <span className={`text-sm font-semibold ${highlight ? 'text-success' : ''}`}>{value}</span>
        {subtext && <span className="text-xs text-dim block mt-0.5">{subtext}</span>}
      </div>
    </div>
  );
}

function ScoreCard({ label, value }: { label: string; value: number }) {
  const color =
    value >= 70 ? 'text-emerald-400 border-emerald-500/20 bg-emerald-500/5' :
    value >= 40 ? 'text-amber-400 border-amber-500/20 bg-amber-500/5' :
    'text-red-400 border-red-500/20 bg-red-500/5';

  return (
    <div className={`p-3 rounded-xl border text-center ${color}`}>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-[10px] uppercase tracking-wider mt-0.5 opacity-70">{label}</p>
    </div>
  );
}
