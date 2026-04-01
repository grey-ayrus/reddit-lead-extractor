import { useState, useRef, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Send, Bot, User, Loader2, Sparkles, ExternalLink, Tag, DollarSign, Settings2, Zap, RefreshCw, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { sendChatMessage, fetchScrapeStatus, type ChatResponse, type ConfigChanges, type Lead } from '../lib/api';
import { ScoreBadge } from '../components/ScoreBadge';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  leads?: Lead[];
  filters?: Record<string, any>;
  totalFound?: number;
  intent?: string;
  configChanges?: ConfigChanges | null;
}

const SUGGESTIONS = [
  'I want LLM remote jobs',
  'Find me React Native freelance gigs',
  'Search for Python AI/ML engineering leads',
  'I need full-stack developer opportunities',
  'Find high-budget React developer jobs',
  'Show me leads with score above 60',
];

export default function AiChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const messagesRef = useRef(messages);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [scrapeProgress, setScrapeProgress] = useState('');
  const [scrapeLeadCount, setScrapeLeadCount] = useState(0);
  const [scrapeRunning, setScrapeRunning] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastConfigMsgIdRef = useRef<string | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    setScrapeRunning(false);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, scrapeProgress]);

  useEffect(() => {
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, []);

  useEffect(() => {
    fetchScrapeStatus().then(status => {
      if (status.running) {
        setScrapeRunning(true);
        setScrapeProgress(status.progress);
        setScrapeLeadCount(status.leads_found ?? 0);
        startScrapePolling();
      }
    }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startScrapePolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    setScrapeRunning(true);
    let elapsed = 0;
    pollRef.current = setInterval(async () => {
      elapsed += 2000;
      if (elapsed > 5 * 60 * 1000) {
        stopPolling();
        setScrapeProgress('');
        toast.error('Scrape timed out');
        return;
      }
      try {
        const status = await fetchScrapeStatus();
        setScrapeProgress(status.progress);
        setScrapeLeadCount(status.leads_found ?? 0);
        if (!status.running) {
          stopPolling();
          const count = status.leads_found ?? 0;
          toast.success(`Scrape done! ${count} new leads found.`);

          if (lastConfigMsgIdRef.current) {
            setMessages(prev => prev.map(m =>
              m.id === lastConfigMsgIdRef.current && m.configChanges
                ? { ...m, configChanges: { ...m.configChanges, scrape_triggered: false } }
                : m
            ));
            lastConfigMsgIdRef.current = null;
          }

          setTimeout(() => { setScrapeProgress(''); setScrapeLeadCount(0); }, 5000);
        }
      } catch {
        stopPolling();
        setScrapeProgress('');
      }
    }, 2000);
  }, [stopPolling]);

  const handleSend = useCallback(async (text?: string) => {
    const msg = (text || input).trim();
    if (!msg || loading) return;

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: msg,
    };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const history = messagesRef.current
        .slice(-10)
        .map(m => ({ role: m.role, content: m.content }));

      const resp: ChatResponse = await sendChatMessage(msg, history);

      const msgId = crypto.randomUUID();
      const aiMsg: Message = {
        id: msgId,
        role: 'assistant',
        content: resp.answer,
        leads: resp.leads,
        filters: resp.filters_used,
        totalFound: resp.total_found,
        intent: resp.intent,
        configChanges: resp.config_changes,
      };
      setMessages(prev => [...prev, aiMsg]);

      if (resp.config_changes?.scrape_triggered) {
        lastConfigMsgIdRef.current = msgId;
        setScrapeProgress('Starting parallel scrape...');
        setScrapeLeadCount(0);
        startScrapePolling();
      }
    } catch (e: any) {
      const errMsg = e?.response?.data?.detail || 'Failed to get AI response';
      toast.error(errMsg);
      setMessages(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: `Error: ${errMsg}`,
        },
      ]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }, [input, loading, startScrapePolling]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-10rem)] max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <div className="flex items-center justify-center h-10 w-10 rounded-xl bg-purple-500/20">
          <Sparkles className="h-5 w-5 text-purple-400" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">AI Lead Engine</h1>
          <p className="text-sm text-dim">Tell me what jobs you want — I'll configure scrapers, update keywords, and find leads</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-4 pb-4 pr-1 scrollbar-thin">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-6 text-center">
            <div className="flex items-center justify-center h-16 w-16 rounded-2xl bg-purple-500/10 border border-purple-500/20">
              <Bot className="h-8 w-8 text-purple-400" />
            </div>
            <div>
              <h2 className="text-xl font-bold mb-2">What jobs are you looking for?</h2>
              <p className="text-dim text-sm max-w-md">
                Just tell me what you want — I'll automatically update your scraping keywords, add relevant subreddits and platform queries, then trigger a fresh scrape to find those leads.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-lg">
              {SUGGESTIONS.map(s => (
                <button
                  key={s}
                  onClick={() => handleSend(s)}
                  className="text-left px-4 py-3 rounded-xl bg-surface-2 border border-border text-sm hover:border-purple-500/40 hover:bg-purple-500/5 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map(msg => (
          <div key={msg.id} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : ''}`}>
            {msg.role === 'assistant' && (
              <div className="flex-shrink-0 h-8 w-8 rounded-lg bg-purple-500/20 flex items-center justify-center mt-1">
                <Bot className="h-4 w-4 text-purple-400" />
              </div>
            )}
            <div
              className={`max-w-[85%] space-y-3 ${
                msg.role === 'user'
                  ? 'bg-accent/10 border border-accent/20 rounded-2xl rounded-tr-md px-4 py-3'
                  : ''
              }`}
            >
              {msg.role === 'assistant' ? (
                <div className="prose-sm text-sm leading-relaxed space-y-2">
                  {msg.content.split('\n').map((line, i) => {
                    if (line.startsWith('**') && line.endsWith('**')) {
                      return <p key={i} className="font-bold text-text">{line.replace(/\*\*/g, '')}</p>;
                    }
                    if (line.startsWith('- ') || line.startsWith('* ')) {
                      return <p key={i} className="pl-4 text-dim">{line}</p>;
                    }
                    if (line.match(/^\d+\.\s/)) {
                      return <p key={i} className="pl-4 text-dim">{line}</p>;
                    }
                    if (!line.trim()) return <br key={i} />;
                    return <p key={i} className="text-dim">{line}</p>;
                  })}
                </div>
              ) : (
                <p className="text-sm">{msg.content}</p>
              )}

              {msg.configChanges && (
                msg.configChanges.added_keywords.length > 0 ||
                msg.configChanges.added_subreddits.length > 0 ||
                msg.configChanges.added_platform_queries.length > 0
              ) && (
                <div className="mt-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                  <div className="flex items-center gap-2 mb-2">
                    <Settings2 className="h-4 w-4 text-emerald-400" />
                    <span className="text-xs font-bold text-emerald-400 uppercase tracking-wide">
                      Configuration Updated
                    </span>
                    {msg.configChanges.scrape_triggered && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/20">
                        <RefreshCw className="h-3 w-3 animate-spin" />
                        Scraping...
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {msg.configChanges.added_keywords.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] text-dim mr-1">Keywords:</span>
                        {msg.configChanges.added_keywords.map(kw => (
                          <span key={kw} className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                            <Plus className="h-2.5 w-2.5" />
                            {kw}
                          </span>
                        ))}
                      </div>
                    )}
                    {msg.configChanges.added_subreddits.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] text-dim mr-1">Subreddits:</span>
                        {msg.configChanges.added_subreddits.map(sub => (
                          <span key={sub} className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/20">
                            <Plus className="h-2.5 w-2.5" />
                            r/{sub}
                          </span>
                        ))}
                      </div>
                    )}
                    {msg.configChanges.added_platform_queries.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] text-dim mr-1">Platform queries:</span>
                        {msg.configChanges.added_platform_queries.map((pq, i) => (
                          <span key={i} className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-purple-500/15 text-purple-400 border border-purple-500/20">
                            <Zap className="h-2.5 w-2.5" />
                            {pq.platform}: {pq.query}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {msg.leads && msg.leads.length > 0 && (
                <div className="space-y-2 mt-3">
                  <p className="text-xs font-medium text-dim uppercase tracking-wide">
                    {msg.totalFound} lead{msg.totalFound !== 1 ? 's' : ''} found
                    {msg.intent && <span className="ml-2 text-purple-400">({msg.intent})</span>}
                  </p>
                  {msg.leads.slice(0, 8).map(lead => (
                    <LeadCard key={lead.id} lead={lead} />
                  ))}
                  {msg.leads.length > 8 && (
                    <Link
                      to="/leads"
                      className="block text-center text-sm text-accent hover:text-accent-hover py-2"
                    >
                      View all {msg.totalFound} leads
                    </Link>
                  )}
                </div>
              )}

              {msg.filters && Object.keys(msg.filters).length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {Object.entries(msg.filters).map(([k, v]) => {
                    if (v === null || v === undefined) return null;
                    return (
                      <span
                        key={k}
                        className="inline-flex items-center px-2 py-0.5 text-[10px] rounded-full bg-surface-3 text-dim border border-border"
                      >
                        {k}: {String(v)}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
            {msg.role === 'user' && (
              <div className="flex-shrink-0 h-8 w-8 rounded-lg bg-accent/20 flex items-center justify-center mt-1">
                <User className="h-4 w-4 text-accent" />
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex gap-3">
            <div className="flex-shrink-0 h-8 w-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
              <Bot className="h-4 w-4 text-purple-400" />
            </div>
            <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-surface-2 border border-border">
              <Loader2 className="h-4 w-4 animate-spin text-purple-400" />
              <span className="text-sm text-dim">Thinking...</span>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {scrapeProgress && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-sm">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              {scrapeRunning ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-400" />
              ) : (
                <Zap className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span className={`text-xs font-bold uppercase tracking-wide ${scrapeRunning ? 'text-amber-400' : 'text-emerald-400'}`}>
                {scrapeRunning ? 'Parallel Scrape Running' : 'Scrape Complete'}
              </span>
            </div>
            {scrapeLeadCount > 0 && (
              <span className="text-xs font-bold tabular-nums text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                {scrapeLeadCount} leads found
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {scrapeProgress.split(' | ').map((part, i) => {
              const isDone = part.includes('new') || part.includes('dups') || part.includes('Done');
              const isError = part.includes('error');
              const isPending = part.includes('pending');
              return (
                <span
                  key={i}
                  className={`text-[10px] px-2 py-0.5 rounded-full border ${
                    isDone
                      ? 'bg-emerald-500/15 border-emerald-500/20 text-emerald-400'
                      : isError
                      ? 'bg-red-500/15 border-red-500/20 text-red-400'
                      : isPending
                      ? 'bg-surface-3 border-border text-dim'
                      : 'bg-surface-3 border-border text-dim'
                  }`}
                >
                  {part.trim()}
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div className="border-t border-border pt-4 mt-2">
        <div className="flex gap-2 items-end">
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Tell me what jobs you want... (e.g. 'I want LLM remote jobs')"
            rows={1}
            className="flex-1 px-4 py-3 rounded-xl bg-surface-2 border border-border text-text placeholder:text-dim resize-none min-h-[48px] max-h-32 focus:outline-none focus:border-purple-500/50 transition-colors"
            style={{ height: 'auto', maxHeight: '8rem' }}
            onInput={e => {
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = Math.min(el.scrollHeight, 128) + 'px';
            }}
          />
          <button
            onClick={() => handleSend()}
            disabled={!input.trim() || loading}
            className="flex items-center justify-center h-12 w-12 rounded-xl bg-purple-500 text-white hover:bg-purple-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0 shadow-lg shadow-purple-500/25"
            aria-label="Send message"
          >
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Send className="h-5 w-5" />
            )}
          </button>
        </div>
        <p className="text-[10px] text-dim mt-2 text-center">
          Powered by Groq LLM &mdash; I can update keywords, add platforms, and trigger scrapes automatically
        </p>
      </div>
    </div>
  );
}

function LeadCard({ lead }: { lead: Lead }) {
  const budgetStr = lead.budget_min
    ? lead.budget_max && lead.budget_max !== lead.budget_min
      ? `$${lead.budget_min} – $${lead.budget_max}`
      : `$${lead.budget_min}`
    : null;

  return (
    <Link
      to={`/leads/${lead.id}`}
      className="flex items-center gap-3 p-3 rounded-xl bg-surface-2 border border-border hover:border-purple-500/30 transition-colors"
    >
      <ScoreBadge score={lead.score} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{lead.title}</p>
        <div className="flex flex-wrap items-center gap-2 mt-1">
          <span className="text-[11px] text-dim">r/{lead.subreddit}</span>
          {budgetStr && (
            <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-400">
              <DollarSign className="h-3 w-3" />
              {budgetStr}
            </span>
          )}
          {lead.skills.slice(0, 3).map(s => (
            <span key={s} className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-accent/10 text-accent">
              <Tag className="h-2.5 w-2.5" />
              {s}
            </span>
          ))}
        </div>
      </div>
      <ExternalLink className="h-4 w-4 text-dim shrink-0" />
    </Link>
  );
}
