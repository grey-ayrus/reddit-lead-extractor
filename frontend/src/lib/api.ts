import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
});

export interface Lead {
  id: number;
  title: string;
  body: string;
  author: string;
  subreddit: string;
  url: string;
  flair: string | null;
  reddit_id: string;
  budget_min: number | null;
  budget_max: number | null;
  contact_email: string | null;
  contact_discord: string | null;
  contact_other: string | null;
  skills: string[];
  negative_flags: string[];
  geo_region: string | null;
  geo_timezone: string | null;
  score: number;
  post_type: string;
  source_platform: string;
  author_karma: number;
  author_age_days: number;
  num_comments: number;
  status: string;
  bookmarked: boolean;
  notes: string | null;
  source_type: string;
  duplicate_of: number | null;
  created_at: string;
  scraped_at: string;
}

export interface PaginatedLeads {
  items: Lead[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface SubredditItem {
  id: number;
  name: string;
  enabled: boolean;
  last_scraped: string | null;
}

export interface Stats {
  total_leads: number;
  avg_score: number;
  hiring_count: number;
  for_hire_count: number;
  bookmarked_count: number;
  contacted_count: number;
  top_subreddits: { name: string; count: number }[];
  recent_scrapes: {
    id: number; started_at: string; status: string;
    leads_found: number; duplicates_found: number;
    comments_scraped: number; trigger: string;
    platforms_scraped: string; progress: string;
    duration_seconds: number | null;
  }[];
  platform_breakdown: { platform: string; count: number }[];
  total_scrapes: number;
  total_leads_scraped: number;
}

export interface ScrapeStatus {
  running: boolean;
  progress: string;
  run_id: number | null;
  trigger: string | null;
  platforms_scraped: string | null;
  leads_found: number | null;
}

export interface SchedulerStatus {
  running: boolean;
  interval_minutes: number;
  enabled: boolean;
}

export interface AppSettings {
  keywords: string[];
  negative_keywords: string[];
  scoring_weights: Record<string, number>;
  user_timezone: string;
  scrape_interval_minutes: number;
  scrape_enabled: boolean;
  scrape_limit_per_source: number;
  discord_webhook_url: string;
  crm_webhook_url: string;
  notify_min_score: number;
  email_to: string;
}

export interface Analytics {
  leads_over_time: { date: string; count: number }[];
  score_distribution: { range: string; count: number }[];
  type_breakdown: { type: string; count: number }[];
  subreddit_breakdown: { subreddit: string; count: number }[];
  scrape_history: {
    id: number; date: string; leads_found: number;
    duplicates: number; comments: number; trigger: string;
  }[];
  status_breakdown: { status: string; count: number }[];
}

export interface LeadFilters {
  page?: number;
  page_size?: number;
  subreddit?: string;
  post_type?: string;
  min_score?: number;
  max_score?: number;
  min_budget?: number;
  max_budget?: number;
  skill?: string;
  search?: string;
  sort_by?: string;
  sort_dir?: string;
  status?: string;
  bookmarked?: boolean;
  source_type?: string;
  source_platform?: string;
  geo_region?: string;
  hide_flagged?: boolean;
  hide_duplicates?: boolean;
}

export interface SkillTrendPoint {
  date: string;
  skill: string;
  count: number;
}

export interface HeatmapCell {
  day: string;
  hour: number;
  count: number;
}

export interface SavedFilter {
  id: number;
  name: string;
  filters: LeadFilters;
  created_at: string;
  is_default: boolean;
}

export const fetchSavedFilters = () =>
  api.get<SavedFilter[]>('/filters/saved').then(r => r.data);

export const createSavedFilter = (name: string, filters: LeadFilters) =>
  api.post<SavedFilter>('/filters/saved', { name, filters }).then(r => r.data);

export const deleteSavedFilter = (id: number) =>
  api.delete(`/filters/saved/${id}`).then(r => r.data);

export const toggleDefaultFilter = (id: number) =>
  api.put(`/filters/saved/${id}/default`).then(r => r.data);

export const fetchLeads = (filters: LeadFilters = {}) =>
  api.get<PaginatedLeads>('/leads', { params: filters }).then(r => r.data);

export const fetchLead = (id: number) =>
  api.get<Lead>(`/leads/${id}`).then(r => r.data);

export const updateLeadStatus = (id: number, data: { status?: string; bookmarked?: boolean; notes?: string }) =>
  api.patch<Lead>(`/leads/${id}`, data).then(r => r.data);

export const exportToCRM = (id: number) =>
  api.post<{success: boolean; message: string}>(`/leads/${id}/export`).then(r => r.data);

export const toggleBookmark = (id: number) =>
  api.post<Lead>(`/leads/${id}/bookmark`).then(r => r.data);

export const triggerScrape = (limit?: number) =>
  api.post('/scrape', null, limit ? { params: { limit } } : {}).then(r => r.data);

export const fetchScrapeStatus = () =>
  api.get<ScrapeStatus>('/scrape/status').then(r => r.data);

export const startScheduler = () =>
  api.post<SchedulerStatus>('/scheduler/start').then(r => r.data);

export const stopScheduler = () =>
  api.post<SchedulerStatus>('/scheduler/stop').then(r => r.data);

export const fetchSchedulerStatus = () =>
  api.get<SchedulerStatus>('/scheduler/status').then(r => r.data);

export const fetchStats = () =>
  api.get<Stats>('/stats').then(r => r.data);

export const fetchAnalytics = () =>
  api.get<Analytics>('/analytics').then(r => r.data);

export const fetchSubreddits = () =>
  api.get<SubredditItem[]>('/subreddits').then(r => r.data);

export const addSubreddit = (name: string) =>
  api.post<SubredditItem>('/subreddits', { name }).then(r => r.data);

export const removeSubreddit = (name: string) =>
  api.delete(`/subreddits/${name}`).then(r => r.data);

export const toggleSubreddit = (name: string) =>
  api.put(`/subreddits/${name}/toggle`).then(r => r.data);

export const fetchSettings = () =>
  api.get<AppSettings>('/settings').then(r => r.data);

export const updateSettings = (data: Partial<AppSettings>) =>
  api.put<AppSettings>('/settings', data).then(r => r.data);

export const getExportUrl = (format: 'csv' | 'excel', filters?: { source_platform?: string; post_type?: string; min_score?: number; max_score?: number; status?: string }) => {
  const params = new URLSearchParams({ format });
  if (filters?.source_platform) params.set('source_platform', filters.source_platform);
  if (filters?.post_type) params.set('post_type', filters.post_type);
  if (filters?.min_score != null) params.set('min_score', String(filters.min_score));
  if (filters?.max_score != null) params.set('max_score', String(filters.max_score));
  if (filters?.status) params.set('status', filters.status);
  return `/api/export?${params.toString()}`;
};

export const bulkDeleteLeads = (filters: { platform?: string; status?: string; min_score?: number; max_score?: number }) =>
  api.delete<{ deleted: number }>('/leads/bulk', { params: filters }).then(r => r.data);

export const fetchLeadsCountByPlatform = () =>
  api.get<Record<string, number>>('/leads/count-by-platform').then(r => r.data);

export const fetchSkillTrends = (skills: string, days = 30) =>
  api.get<SkillTrendPoint[]>('/analytics/skill-trends', { params: { skills, days } }).then(r => r.data);

export const fetchPostingHeatmap = (minBudget = 0, days = 60) =>
  api.get<HeatmapCell[]>('/analytics/posting-heatmap', { params: { min_budget: minBudget, days } }).then(r => r.data);

// --- Platform Sources ---

export interface PlatformSourceItem {
  id: number;
  platform: string;
  query: string;
  enabled: boolean;
  last_scraped: string | null;
}

export interface PlatformConfigStatus {
  configured: boolean;
  method: string;
}

export interface PlatformStatus {
  platforms: string[];
  sources: PlatformSourceItem[];
  config_status: Record<string, PlatformConfigStatus>;
}

export const fetchPlatformStatus = () =>
  api.get<PlatformStatus>('/platforms').then(r => r.data);

export const addPlatformSource = (platform: string, query: string) =>
  api.post<PlatformSourceItem>('/platforms/sources', { platform, query }).then(r => r.data);

export const removePlatformSource = (id: number) =>
  api.delete(`/platforms/sources/${id}`).then(r => r.data);

export const togglePlatformSource = (id: number) =>
  api.put(`/platforms/sources/${id}/toggle`).then(r => r.data);

// --- AI / Chat ---

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ConfigChanges {
  added_keywords: string[];
  added_subreddits: string[];
  added_platform_queries: { platform: string; query: string }[];
  scrape_triggered: boolean;
  summary: string;
}

export interface ChatResponse {
  answer: string;
  leads: Lead[];
  filters_used: Record<string, string | number | boolean | null>;
  intent: string;
  total_found: number;
  config_changes: ConfigChanges | null;
}

export interface LeadAnalysis {
  quality_assessment: string;
  actual_skills_needed: string[];
  estimated_budget: string | null;
  red_flags: string[];
  outreach_suggestion: string;
  recommendation: 'strong' | 'moderate' | 'weak' | 'avoid';
  confidence: number;
  summary: string;
}

export interface SmartScore {
  llm_score: number;
  reasoning: string;
  clarity_score: number;
  legitimacy_score: number;
  budget_fairness: number;
  demand_score: number;
}

export const sendChatMessage = (message: string, history: ChatMessage[] = []) =>
  api.post<ChatResponse>('/chat', { message, history }).then(r => r.data);

export const analyzeLead = (id: number) =>
  api.get<LeadAnalysis>(`/leads/${id}/analyze`).then(r => r.data);

export const getSmartScore = (id: number) =>
  api.get<SmartScore>(`/leads/${id}/smart-score`).then(r => r.data);

export default api;
