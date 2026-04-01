import { useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ArrowUpDown, ArrowUp, ArrowDown, Bookmark, X, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { fetchLeads, fetchSubreddits, fetchSavedFilters, createSavedFilter, deleteSavedFilter, toggleDefaultFilter, type PaginatedLeads, type LeadFilters, type SubredditItem, type Lead, type SavedFilter } from '../lib/api';
import { LeadCard } from '../components/LeadCard';
import { FilterBar } from '../components/FilterBar';
import { ExportButton } from '../components/ExportButton';

import { KanbanBoard } from '../components/KanbanBoard';

const INITIAL_FILTERS: LeadFilters = {
  page: 1,
  page_size: 25,
  sort_by: 'score',
  sort_dir: 'desc',
  hide_duplicates: true,
};

function SortIcon({ col, sortBy, sortDir }: { col: string; sortBy?: string; sortDir?: string }) {
  if (sortBy !== col) return <ArrowUpDown className="h-3.5 w-3.5 opacity-30" />;
  return sortDir === 'asc'
    ? <ArrowUp className="h-3.5 w-3.5 text-accent" />
    : <ArrowDown className="h-3.5 w-3.5 text-accent" />;
}

function filtersMatch(a: LeadFilters, b: LeadFilters): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const va = (a as Record<string, unknown>)[k];
    const vb = (b as Record<string, unknown>)[k];
    if (va !== vb) return false;
  }
  return true;
}

export default function Leads() {
  const [data, setData] = useState<PaginatedLeads | null>(null);
  const [loading, setLoading] = useState(true);
  const [subreddits, setSubreddits] = useState<SubredditItem[]>([]);
  const [filters, setFilters] = useState<LeadFilters>(INITIAL_FILTERS);
  const [view, setView] = useState<'card' | 'table' | 'board'>('card');
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [filterName, setFilterName] = useState('');

  const loadLeads = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchLeads(filters);
      setData(result);
    } catch {
      toast.error('Failed to load leads');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { loadLeads(); }, [loadLeads]);
  useEffect(() => { fetchSubreddits().then(setSubreddits).catch(() => {}); }, []);
  useEffect(() => { fetchSavedFilters().then(setSavedFilters).catch(() => {}); }, []);

  const updateFilters = (patch: Partial<LeadFilters>) =>
    setFilters(prev => ({ ...prev, page: 1, ...patch }));

  const resetFilters = () => setFilters(INITIAL_FILTERS);

  const toggleSort = (col: string) => {
    if (filters.sort_by === col) {
      updateFilters({ sort_dir: filters.sort_dir === 'asc' ? 'desc' : 'asc' });
    } else {
      updateFilters({ sort_by: col, sort_dir: 'desc' });
    }
  };

  const handleLeadUpdate = (updated: Lead) => {
    setData(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map(l => l.id === updated.id ? updated : l),
      };
    });
  };

  const handleSaveFilter = async () => {
    if (!filterName.trim()) return;
    try {
      const sf = await createSavedFilter(filterName.trim(), filters);
      setSavedFilters(prev => [...prev, sf]);
      setFilterName('');
      setShowSaveDialog(false);
      toast.success(`Filter "${sf.name}" saved`);
    } catch {
      toast.error('Failed to save filter');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Leads</h1>
          <p className="text-dim mt-1">
            {data ? `${data.total} leads found` : 'Loading...'}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex rounded-xl border border-border overflow-hidden" role="radiogroup" aria-label="Status filter">
            {(['all', 'new', 'contacted', 'interested', 'archived'] as const).map(s => (
              <button
                key={s}
                role="radio"
                aria-checked={(s === 'all' && !filters.status) || filters.status === s}
                onClick={() => updateFilters({ status: s === 'all' ? undefined : s })}
                className={`px-3 py-2 text-xs font-medium transition-colors min-h-[40px] ${
                  (s === 'all' && !filters.status) || filters.status === s
                    ? 'bg-accent text-white' : 'bg-surface-3 text-dim hover:text-text'
                }`}
              >
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>

          <button
            onClick={() => updateFilters({ bookmarked: filters.bookmarked ? undefined : true })}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-medium transition-colors min-h-[40px] ${
              filters.bookmarked
                ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                : 'bg-surface-3 border-border text-dim hover:text-text'
            }`}
            aria-label={filters.bookmarked ? 'Show all leads' : 'Show bookmarked only'}
            aria-pressed={!!filters.bookmarked}
          >
            <Bookmark className={`h-3.5 w-3.5 ${filters.bookmarked ? 'fill-current' : ''}`} aria-hidden="true" />
            Saved
          </button>

          <div className="flex rounded-xl border border-border overflow-hidden" role="radiogroup" aria-label="View mode">
            <button
              role="radio"
              aria-checked={view === 'card'}
              onClick={() => setView('card')}
              className={`px-4 py-2 text-sm font-medium transition-colors min-h-[40px] ${view === 'card' ? 'bg-accent text-white' : 'bg-surface-3 text-dim hover:text-text'}`}
            >
              Cards
            </button>
            <button
              role="radio"
              aria-checked={view === 'table'}
              onClick={() => setView('table')}
              className={`px-4 py-2 text-sm font-medium transition-colors min-h-[40px] ${view === 'table' ? 'bg-accent text-white' : 'bg-surface-3 text-dim hover:text-text'}`}
            >
              Table
            </button>
            <button
              role="radio"
              aria-checked={view === 'board'}
              onClick={() => setView('board')}
              className={`px-4 py-2 text-sm font-medium transition-colors min-h-[40px] ${view === 'board' ? 'bg-accent text-white' : 'bg-surface-3 text-dim hover:text-text'}`}
            >
              Board
            </button>
          </div>
          {showSaveDialog ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={filterName}
                onChange={e => setFilterName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSaveFilter()}
                placeholder="Filter name..."
                className="px-3 py-2 rounded-xl border border-border bg-surface-3 text-sm text-text placeholder:text-dim focus:outline-none focus:border-accent/50 min-h-[40px] w-40"
                autoFocus
              />
              <button
                onClick={handleSaveFilter}
                className="px-3 py-2 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent/90 transition-colors min-h-[40px]"
              >
                Save
              </button>
              <button
                onClick={() => { setShowSaveDialog(false); setFilterName(''); }}
                className="px-2 py-2 rounded-xl text-dim hover:text-text transition-colors min-h-[40px]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowSaveDialog(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-surface-3 text-sm font-medium text-dim hover:text-text hover:border-accent/30 transition-colors min-h-[40px]"
            >
              <Save className="h-3.5 w-3.5" />
              Save Filters
            </button>
          )}
          <ExportButton />
        </div>
      </div>

      {savedFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-dim font-medium">Saved:</span>
          {savedFilters.map(sf => (
            <div key={sf.id} className="group flex items-center gap-1">
              <button
                onClick={() => setFilters({ ...INITIAL_FILTERS, ...sf.filters })}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  filtersMatch(filters, { ...INITIAL_FILTERS, ...sf.filters })
                    ? 'bg-accent/10 border-accent/30 text-accent'
                    : 'bg-surface-3 border-border text-dim hover:text-text hover:border-accent/30'
                }`}
              >
                {sf.is_default && <span className="mr-1">★</span>}
                {sf.name}
              </button>
              <button
                onClick={async () => {
                  await deleteSavedFilter(sf.id);
                  setSavedFilters(prev => prev.filter(f => f.id !== sf.id));
                  toast.success('Filter deleted');
                }}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-dim hover:text-red-400 transition-all"
                aria-label={`Delete filter ${sf.name}`}
              >
                <X className="h-3 w-3" />
              </button>
              <button
                onClick={async () => {
                  await toggleDefaultFilter(sf.id);
                  const updated = await fetchSavedFilters();
                  setSavedFilters(updated);
                }}
                className={`text-xs ${sf.is_default ? 'text-amber-400' : 'opacity-0 group-hover:opacity-100 focus:opacity-100 text-dim hover:text-amber-400'} transition-all`}
                aria-label={sf.is_default ? `Remove default from ${sf.name}` : `Set ${sf.name} as default`}
              >
                {sf.is_default ? '★' : '☆'}
              </button>
            </div>
          ))}
        </div>
      )}

      <FilterBar
        filters={filters}
        subreddits={subreddits}
        onUpdate={updateFilters}
        onReset={resetFilters}
      />

      {loading ? (
        <div className="space-y-4" role="status" aria-busy="true" aria-label="Loading leads">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="skeleton h-32 rounded-2xl" />
          ))}
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="text-center py-16 text-dim">
          <p className="text-xl font-medium">No leads match your filters</p>
          <p className="mt-2">Try adjusting your search or run a new scrape</p>
        </div>
      ) : view === 'board' ? (
        <div className="mt-6">
          <KanbanBoard leads={data.items} onUpdate={handleLeadUpdate} />
        </div>
      ) : view === 'card' ? (
        <div className="space-y-4" role="feed" aria-label="Lead results">
          {data.items.map(lead => (
            <LeadCard key={lead.id} lead={lead} onUpdate={handleLeadUpdate} />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border" role="region" aria-label="Leads table">
          <table className="w-full text-sm" aria-label="Leads data table">
            <thead>
              <tr className="bg-surface-3 text-left text-dim">
                {[
                  { key: 'score', label: 'Score' },
                  { key: 'title', label: 'Title' },
                  { key: 'subreddit', label: 'Source' },
                  { key: 'post_type', label: 'Type' },
                  { key: 'status', label: 'Status' },
                  { key: 'budget_min', label: 'Budget' },
                  { key: 'created_at', label: 'Posted' },
                ].map(col => (
                  <th key={col.key} className="px-4 py-3 font-medium">
                    <button
                      onClick={() => toggleSort(col.key)}
                      className="flex items-center gap-1 hover:text-text transition-colors"
                      aria-label={`Sort by ${col.label}`}
                    >
                      {col.label}
                      <SortIcon col={col.key} sortBy={filters.sort_by} sortDir={filters.sort_dir} />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.items.map(lead => (
                <tr key={lead.id} className="border-t border-border hover:bg-surface-3/50 transition-colors">
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center justify-center h-7 min-w-7 px-2 text-xs font-bold rounded-full ${
                      lead.score >= 70 ? 'bg-emerald-500/20 text-emerald-400' :
                      lead.score >= 40 ? 'bg-amber-500/20 text-amber-400' :
                      'bg-red-500/20 text-red-400'
                    }`}>
                      {lead.score}
                    </span>
                  </td>
                  <td className="px-4 py-3 max-w-xs">
                    <div className="flex items-center gap-1.5">
                      {lead.bookmarked && <Bookmark className="h-3 w-3 text-amber-400 fill-current shrink-0" aria-label="Bookmarked" />}
                      <a href={lead.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-accent transition-colors line-clamp-1">
                        {lead.title}
                      </a>
                    </div>
                    <p className="text-xs text-dim mt-0.5 truncate">u/{lead.author}</p>
                  </td>
                  <td className="px-4 py-3 text-dim">
                    {lead.source_platform && lead.source_platform !== 'reddit' && (
                      <span className={`inline-block px-1.5 py-0.5 text-[10px] font-bold rounded mr-1 ${
                        lead.source_platform === 'hackernews' ? 'bg-orange-500/20 text-orange-400' :
                        lead.source_platform === 'twitter' ? 'bg-sky-500/20 text-sky-400' :
                        lead.source_platform === 'upwork' ? 'bg-green-500/20 text-green-400' :
                        'bg-zinc-500/20 text-zinc-400'
                      }`}>{lead.source_platform === 'hackernews' ? 'HN' : lead.source_platform === 'twitter' ? 'X' : lead.source_platform}</span>
                    )}
                    {lead.source_platform === 'reddit' ? `r/${lead.subreddit}` : lead.subreddit}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                      lead.post_type === 'hiring' ? 'bg-emerald-500/20 text-emerald-400' :
                      lead.post_type === 'for_hire' ? 'bg-blue-500/20 text-blue-400' :
                      'bg-zinc-500/20 text-zinc-400'
                    }`}>
                      {lead.post_type === 'for_hire' ? 'For Hire' : lead.post_type === 'hiring' ? 'Hiring' : 'Unknown'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${
                      lead.status === 'interested' ? 'bg-emerald-500/20 text-emerald-400' :
                      lead.status === 'contacted' ? 'bg-amber-500/20 text-amber-400' :
                      lead.status === 'archived' ? 'bg-zinc-500/20 text-zinc-400' :
                      'bg-blue-500/20 text-blue-400'
                    }`}>
                      {lead.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-success tabular-nums">
                    {lead.budget_min ? `$${lead.budget_min}` : '—'}
                  </td>
                  <td className="px-4 py-3 text-dim text-xs">
                    {new Date(lead.created_at).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.pages > 1 && (
        <nav className="flex items-center justify-center gap-2 pt-4" aria-label="Pagination">
          <button
            onClick={() => setFilters(f => ({ ...f, page: Math.max(1, (f.page || 1) - 1) }))}
            disabled={data.page <= 1}
            className="flex items-center gap-1 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-sm font-medium disabled:opacity-30 disabled:cursor-not-allowed hover:border-accent/50 transition-colors min-h-[44px]"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Prev
          </button>
          <span className="px-4 py-2 text-sm text-dim tabular-nums" aria-current="page">
            Page {data.page} of {data.pages}
          </span>
          <button
            onClick={() => setFilters(f => ({ ...f, page: Math.min(data.pages, (f.page || 1) + 1) }))}
            disabled={data.page >= data.pages}
            className="flex items-center gap-1 px-4 py-2.5 rounded-xl bg-surface-3 border border-border text-sm font-medium disabled:opacity-30 disabled:cursor-not-allowed hover:border-accent/50 transition-colors min-h-[44px]"
            aria-label="Next page"
          >
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}
