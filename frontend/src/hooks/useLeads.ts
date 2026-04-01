import { useState, useEffect, useCallback } from 'react';
import { fetchLeads, fetchSubreddits, type PaginatedLeads, type LeadFilters, type SubredditItem } from '../lib/api';

const DEFAULT_FILTERS: LeadFilters = {
  page: 1,
  page_size: 25,
  sort_by: 'score',
  sort_dir: 'desc',
};

export function useLeads(initialFilters: Partial<LeadFilters> = {}) {
  const [data, setData] = useState<PaginatedLeads | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subreddits, setSubreddits] = useState<SubredditItem[]>([]);
  const [filters, setFilters] = useState<LeadFilters>({
    ...DEFAULT_FILTERS,
    ...initialFilters,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchLeads(filters);
      setData(result);
    } catch (e: any) {
      setError(e?.message || 'Failed to load leads');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    fetchSubreddits().then(setSubreddits).catch(() => {});
  }, []);

  const updateFilters = useCallback((patch: Partial<LeadFilters>) => {
    setFilters(prev => ({ ...prev, page: 1, ...patch }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters({ ...DEFAULT_FILTERS, ...initialFilters });
  }, [initialFilters]);

  const setPage = useCallback((page: number) => {
    setFilters(prev => ({ ...prev, page }));
  }, []);

  const toggleSort = useCallback((col: string) => {
    setFilters(prev => {
      if (prev.sort_by === col) {
        return { ...prev, sort_dir: prev.sort_dir === 'asc' ? 'desc' : 'asc' };
      }
      return { ...prev, sort_by: col, sort_dir: 'desc' };
    });
  }, []);

  return {
    data, loading, error, filters, subreddits,
    updateFilters, resetFilters, setPage, toggleSort, reload: load,
  };
}
