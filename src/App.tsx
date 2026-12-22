import React from 'react';
import {
  Home,
  Gauge,
  LayoutGrid,
  Music2,
  FlaskConical,
  BarChart3,
  Guitar,
  Flame,
} from 'lucide-react';
import { AppProvider, useApp } from './store/appStore';
import { OnboardingModal } from './components/OnboardingModal';
import { TodayPage } from './pages/TodayPage';
import { TunerPage } from './pages/TunerPage';
import { ChordsPage } from './pages/ChordsPage';
import { PlayPage } from './pages/PlayPage';
import { LabPage } from './pages/LabPage';
import { ProgressPage } from './pages/ProgressPage';
import type { NavTab } from './types';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'today', label: 'Today', icon: Home },
  { id: 'tuner', label: 'Tuner', icon: Gauge },
  { id: 'chords', label: 'Chords', icon: LayoutGrid },
  { id: 'play', label: 'Play', icon: Music2 },
  { id: 'lab', label: 'Lab', icon: FlaskConical },
  { id: 'progress', label: 'Stats', icon: BarChart3 },
];

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#090b10] p-6 text-center text-zinc-100">
          <h1 className="text-xl font-bold text-white">Something went wrong</h1>
          <p className="max-w-sm text-sm text-zinc-400">
            Your saved progress is safe in local storage. Tap below to reload FretFlow.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-zinc-950"
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function Shell() {
  const { activeTab, navigate, state } = useApp();

  const renderPage = () => {
    switch (activeTab) {
      case 'today':
        return <TodayPage />;
      case 'tuner':
        return <TunerPage />;
      case 'chords':
        return <ChordsPage />;
      case 'play':
        return <PlayPage />;
      case 'lab':
        return <LabPage />;
      case 'progress':
        return <ProgressPage />;
      default:
        return <TodayPage />;
    }
  };

  return (
    <div className="studio-glow flex min-h-dvh bg-[#090b10] text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-white/[0.08] bg-[#0c0f16]/90 px-4 py-6 backdrop-blur-xl md:flex">
        <div className="mb-8 flex items-center gap-3 px-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-zinc-950 shadow-lg shadow-amber-500/20">
            <Guitar className="h-5 w-5 stroke-[2.5]" />
          </div>
          <div>
            <div className="text-lg font-black tracking-tight text-white">FretFlow</div>
            <div className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
              Smart Guitar Coach
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigate(id)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  active
                    ? 'bg-amber-400/15 text-amber-300 shadow-inner'
                    : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="glass-subtle rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-zinc-300">
              <Flame className="h-4 w-4 text-orange-400" /> {state.streakDays}d Streak
            </span>
            <span className="font-mono font-bold text-amber-300">{state.xp} XP</span>
          </div>
          <p className="mt-1.5 text-[10px] text-zinc-500">
            100% free · Offline-ready · Local DSP
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Compact Header with Dynamic Island safe-area padding */}
        <header className="safe-top-pad sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.07] bg-[#090b10]/90 px-4 pb-3 backdrop-blur-xl md:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-zinc-950">
              <Guitar className="h-4 w-4 stroke-[2.5]" />
            </div>
            <span className="text-base font-black tracking-tight text-white">FretFlow</span>
          </div>
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-2.5 py-1 text-orange-300">
              <Flame className="h-3.5 w-3.5" /> {state.streakDays}d
            </span>
            <span className="rounded-full bg-amber-400/15 px-2.5 py-1 font-mono text-amber-300">
              {state.xp} XP
            </span>
          </div>
        </header>

        <main className="safe-main-pad mx-auto w-full max-w-4xl flex-1 px-4 pt-5 md:px-8 md:pt-7 md:pb-10">
          {renderPage()}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#0b0e15]/92 px-1.5 pt-1.5 backdrop-blur-xl md:hidden"
        aria-label="Primary navigation"
      >
        <div className="grid grid-cols-6 gap-0.5">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigate(id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition ${
                  active ? 'text-amber-300' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.4]' : ''}`} />
                <span className="text-[10px] font-semibold">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OnboardingModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <Shell />
      </AppProvider>
    </ErrorBoundary>
  );
}
