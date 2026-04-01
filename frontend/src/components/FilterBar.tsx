import { Search, X, SlidersHorizontal } from 'lucide-react';
import { useState, useRef, useEffect, useCallback } from 'react';
import * as Collapsible from '@radix-ui/react-collapsible';
import type { LeadFilters, SubredditItem } from '../lib/api';

interface FilterBarProps {
  filters: LeadFilters;
  subreddits: SubredditItem[];
  onUpdate: (patch: Partial<LeadFilters>) => void;
  onReset: () => void;
}

export function FilterBar({ filters, subreddits, onUpdate, onReset }: FilterBarProps) {
  const [expanded, setExpanded] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [localSearch, setLocalSearch] = useState(filters.search || '');
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    setLocalSearch(filters.search || '');
  }, [filters.search]);

  const debouncedSearch = useCallback((val: string) => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      onUpdate({ search: val || undefined });
    }, 300);
  }, [onUpdate]);

  const hasFilters = !!(
    filters.subreddit || filters.post_type || filters.min_score ||
    filters.max_score || filters.min_budget || filters.max_budget ||
    filters.skill || filters.search || filters.source_platform || filters.geo_region || filters.hide_flagged
  );

  return (
    <Collapsible.Root open={expanded} onOpenChange={setExpanded}>
      <div className="space-y-3" role="search" aria-label="Filter leads">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dim" aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              placeholder="Search leads..."
              aria-label="Search leads by title or content"
              value={localSearch}
              onChange={e => { setLocalSearch(e.target.value); debouncedSearch(e.target.value); }}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-3 border border-border text-text placeholder:text-dim focus:ring-2 focus:ring-accent focus:border-transparent transition-colors"
            />
          </div>

          <Collapsible.Trigger asChild>
            <button
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-dim hover:text-text transition-colors min-h-[44px] ${
                expanded ? 'bg-accent/10 border-accent/30 text-accent' : 'bg-surface-3 border-border hover:border-accent/50'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span className="text-sm font-medium">Filters</span>
              {hasFilters && (
                <span className="h-2 w-2 rounded-full bg-accent" aria-label="Filters active" />
              )}
            </button>
          </Collapsible.Trigger>

          {hasFilters && (
            <button
              onClick={onReset}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm text-danger hover:bg-danger/10 transition-colors min-h-[44px]"
              aria-label="Clear all filters"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Clear
            </button>
          )}
        </div>

        <Collapsible.Content className="data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0">
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-xl bg-surface-2 border border-border"
            role="group"
            aria-label="Advanced filters"
          >
            <div>
              <label htmlFor="filter-subreddit" className="block text-xs font-medium text-dim mb-1.5">Subreddit</label>
              <select
                id="filter-subreddit"
                value={filters.subreddit || ''}
                onChange={e => onUpdate({ subreddit: e.target.value || undefined })}
                className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
              >
                <option value="">All subreddits</option>
                {subreddits.map(s => (
                  <option key={s.name} value={s.name}>r/{s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-platform" className="block text-xs font-medium text-dim mb-1.5">Platform</label>
              <select
                id="filter-platform"
                value={filters.source_platform || ''}
                onChange={e => onUpdate({ source_platform: e.target.value || undefined })}
                className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
              >
                <option value="">All platforms</option>
                <option value="reddit">Reddit</option>
                <option value="hackernews">Hacker News</option>
                <option value="twitter">Twitter / X</option>
                <option value="upwork">Upwork</option>
              </select>
            </div>

            <div>
              <label htmlFor="filter-posttype" className="block text-xs font-medium text-dim mb-1.5">Post Type</label>
              <select
                id="filter-posttype"
                value={filters.post_type || ''}
                onChange={e => onUpdate({ post_type: e.target.value || undefined })}
                className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
              >
                <option value="">All types</option>
                <option value="hiring">Hiring</option>
                <option value="for_hire">For Hire</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>

            <div>
              <label htmlFor="filter-minscore" className="block text-xs font-medium text-dim mb-1.5">Min Score</label>
              <input
                id="filter-minscore"
                type="number"
                min={0}
                max={100}
                value={filters.min_score ?? ''}
                onChange={e => onUpdate({ min_score: e.target.value ? Number(e.target.value) : undefined })}
                placeholder="0"
                className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="filter-maxscore" className="block text-xs font-medium text-dim mb-1.5">Max Score</label>
              <input
                id="filter-maxscore"
                type="number"
                min={0}
                max={100}
                value={filters.max_score ?? ''}
                onChange={e => onUpdate({ max_score: e.target.value ? Number(e.target.value) : undefined })}
                placeholder="100"
                className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="filter-minbudget" className="block text-xs font-medium text-dim mb-1.5">Min Budget ($)</label>
              <input
                id="filter-minbudget"
                type="number"
                min={0}
                value={filters.min_budget ?? ''}
                onChange={e => onUpdate({ min_budget: e.target.value ? Number(e.target.value) : undefined })}
                placeholder="0"
                className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="filter-maxbudget" className="block text-xs font-medium text-dim mb-1.5">Max Budget ($)</label>
              <input
                id="filter-maxbudget"
                type="number"
                min={0}
                value={filters.max_budget ?? ''}
                onChange={e => onUpdate({ max_budget: e.target.value ? Number(e.target.value) : undefined })}
                placeholder="Any"
                className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="filter-skill" className="block text-xs font-medium text-dim mb-1.5">Skill</label>
              <input
                id="filter-skill"
                type="text"
                value={filters.skill || ''}
                onChange={e => onUpdate({ skill: e.target.value || undefined })}
                placeholder="e.g. react"
                className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="filter-geo" className="block text-xs font-medium text-dim mb-1.5">Region</label>
              <select
                id="filter-geo"
                value={filters.geo_region || ''}
                onChange={e => onUpdate({ geo_region: e.target.value || undefined })}
                className="w-full px-3 py-2 rounded-lg bg-surface-3 border border-border text-text text-sm min-h-[44px]"
              >
                <option value="">Any region</option>
                <option value="US">US</option>
                <option value="EU">EU</option>
                <option value="UK">UK</option>
                <option value="Canada">Canada</option>
                <option value="North America">North America</option>
                <option value="Australia">Australia</option>
                <option value="APAC">APAC</option>
                <option value="India">India</option>
                <option value="LATAM">LATAM</option>
              </select>
            </div>

            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={!!filters.hide_flagged}
                  onChange={e => onUpdate({ hide_flagged: e.target.checked || undefined })}
                  className="h-4 w-4 rounded border-border accent-accent"
                />
                <span className="text-xs font-medium text-dim">Hide flagged leads</span>
              </label>
            </div>
          </div>
        </Collapsible.Content>
      </div>
    </Collapsible.Root>
  );
}
