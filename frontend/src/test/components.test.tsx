import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatsCards } from '../components/StatsCards';
import { ScoreBadge } from '../components/ScoreBadge';

const mockStats = {
  total_leads: 150,
  avg_score: 42.5,
  hiring_count: 80,
  for_hire_count: 40,
  bookmarked_count: 5,
  contacted_count: 3,
  top_subreddits: [],
  recent_scrapes: [],
  platform_breakdown: [],
  total_scrapes: 10,
  total_leads_scraped: 500,
};

describe('StatsCards', () => {
  it('renders loading skeletons when loading', () => {
    const { container } = render(<StatsCards stats={null} loading={true} />);
    const skeletons = container.querySelectorAll('[aria-busy="true"]');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('renders all stat values when loaded', () => {
    render(<StatsCards stats={mockStats as any} loading={false} />);
    expect(screen.getByText('150')).toBeInTheDocument();
    expect(screen.getByText('42.5')).toBeInTheDocument();
    expect(screen.getByText('80')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
  });

  it('renders stat labels', () => {
    render(<StatsCards stats={mockStats as any} loading={false} />);
    expect(screen.getByText('Total Leads')).toBeInTheDocument();
    expect(screen.getByText('Avg Score')).toBeInTheDocument();
    expect(screen.getByText('Hiring Posts')).toBeInTheDocument();
  });
});

describe('ScoreBadge', () => {
  it('renders the score value', () => {
    render(<ScoreBadge score={75} />);
    expect(screen.getByText('75')).toBeInTheDocument();
  });

  it('uses green styling for high scores', () => {
    const { container } = render(<ScoreBadge score={85} />);
    const badge = container.firstChild as HTMLElement;
    expect(badge.className).toContain('emerald');
  });

  it('uses amber styling for medium scores', () => {
    const { container } = render(<ScoreBadge score={50} />);
    const badge = container.firstChild as HTMLElement;
    expect(badge.className).toContain('amber');
  });

  it('uses red styling for low scores', () => {
    const { container } = render(<ScoreBadge score={15} />);
    const badge = container.firstChild as HTMLElement;
    expect(badge.className).toContain('red');
  });
});
