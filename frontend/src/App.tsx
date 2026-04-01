import { useState, useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { LayoutDashboard, Users, Settings as SettingsIcon, Sun, Moon, Radar, BarChart3, Sparkles } from 'lucide-react';
import * as Tooltip from '@radix-ui/react-tooltip';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Leads = lazy(() => import('./pages/Leads'));
const LeadDetail = lazy(() => import('./pages/LeadDetail'));
const Settings = lazy(() => import('./pages/Settings'));
const Analytics = lazy(() => import('./pages/Analytics'));
const AiChat = lazy(() => import('./pages/AiChat'));

function useTheme() {
  const [dark, setDark] = useState(() => {
    if (typeof window === 'undefined') return true;
    const stored = localStorage.getItem('rle-theme');
    if (stored) return stored === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('light', !dark);
    localStorage.setItem('rle-theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => {
      if (!localStorage.getItem('rle-theme')) setDark(e.matches);
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return { dark, toggle: () => setDark(d => !d) };
}

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/leads', icon: Users, label: 'Leads' },
  { to: '/ai', icon: Sparkles, label: 'AI Search' },
  { to: '/analytics', icon: BarChart3, label: 'Analytics' },
  { to: '/settings', icon: SettingsIcon, label: 'Settings' },
] as const;

function LoadingFallback() {
  return (
    <div className="flex items-center justify-center py-20" role="status" aria-label="Loading page">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        <span className="text-sm text-dim">Loading...</span>
      </div>
    </div>
  );
}

export default function App() {
  const { dark, toggle } = useTheme();

  return (
    <Tooltip.Provider delayDuration={300}>
    <BrowserRouter>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: dark ? '#222533' : '#fff',
            color: dark ? '#e8eaf0' : '#1a1d2e',
            border: `1px solid ${dark ? '#2e3348' : '#d4d8e8'}`,
            borderRadius: '12px',
          },
        }}
      />

      <div className="min-h-screen flex flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-accent focus:text-white focus:rounded-lg"
        >
          Skip to main content
        </a>
        <header className="sticky top-0 z-50 backdrop-blur-xl bg-surface/80 border-b border-border" role="banner">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">
              <div className="flex items-center gap-3">
                <div className="flex items-center justify-center h-9 w-9 rounded-xl bg-accent/20" aria-hidden="true">
                  <Radar className="h-5 w-5 text-accent" />
                </div>
                <span className="text-lg font-bold tracking-tight hidden sm:inline">
                  Lead Extractor
                </span>
              </div>

              <nav className="flex items-center gap-1" aria-label="Main navigation">
                {navItems.map(({ to, icon: Icon, label }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    className={({ isActive }) =>
                      `flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors min-h-[44px] ${
                        isActive
                          ? 'bg-accent/10 text-accent'
                          : 'text-dim hover:text-text hover:bg-surface-3'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">{label}</span>
                  </NavLink>
                ))}
              </nav>

              <button
                onClick={toggle}
                aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
                className="flex items-center justify-center h-10 w-10 rounded-xl text-dim hover:text-text hover:bg-surface-3 transition-colors"
              >
                {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </header>

        <main id="main-content" className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8" role="main">
          <Suspense fallback={<LoadingFallback />}>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/leads" element={<Leads />} />
              <Route path="/leads/:id" element={<LeadDetail />} />
              <Route path="/ai" element={<AiChat />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/settings" element={<Settings />} />
            </Routes>
          </Suspense>
        </main>

        <footer className="border-t border-border py-4 text-center text-xs text-dim" role="contentinfo">
          Reddit Lead Extractor &mdash; Not affiliated with Reddit Inc.
        </footer>
      </div>
    </BrowserRouter>
    </Tooltip.Provider>
  );
}
