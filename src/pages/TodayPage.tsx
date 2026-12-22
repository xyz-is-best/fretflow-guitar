import { useMemo, useState } from 'react';
import {
  Flame,
  Sparkles,
  Play,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Clock,
  Target,
  Zap,
  Music,
  Volume2,
  Gauge,
} from 'lucide-react';
import { useApp } from '../store/appStore';
import { computeAdaptiveStage, generateDailyPlan, getCardMasteryLevel } from '../store/sm2';
import { ROADMAP_STAGES } from '../data/curriculum';
import { CHORD_LIBRARY } from '../music/musicTheory';
import type { DailyTask } from '../types';

export function TodayPage() {
  const { state, navigate } = useApp();
  const adaptive = useMemo(() => computeAdaptiveStage(state), [state]);
  const [expandedStage, setExpandedStage] = useState<number>(adaptive.stage);

  const dailyPlan = useMemo(() => generateDailyPlan(state), [state]);
  const completedToday = dailyPlan.filter((t) => t.completed).length;
  const goalPct = Math.min(
    100,
    Math.round((state.dailyMinutesToday / state.settings.dailyGoalMinutes) * 100)
  );

  const masteredChords = useMemo(
    () =>
      CHORD_LIBRARY.filter((c) => {
        const level = getCardMasteryLevel(state.cards[`chord:${c.id}`]);
        return level === 'solid' || level === 'mastered';
      }).length,
    [state.cards]
  );

  const avgAccuracy = useMemo(() => {
    const recent = state.sessions.slice(0, 12);
    if (recent.length === 0) return 0;
    return Math.round(recent.reduce((sum, s) => sum + s.accuracy, 0) / recent.length);
  }, [state.sessions]);

  const handleTaskLaunch = (task: DailyTask) => {
    navigate(task.targetNav, task.payload);
  };

  const taskIcon = (type: DailyTask['type']) => {
    switch (type) {
      case 'tune':
        return <Gauge className="h-4.5 w-4.5" />;
      case 'chord':
        return <Target className="h-4.5 w-4.5" />;
      case 'transition':
        return <Zap className="h-4.5 w-4.5" />;
      case 'song':
        return <Music className="h-4.5 w-4.5" />;
      case 'ear':
        return <Volume2 className="h-4.5 w-4.5" />;
      default:
        return <Sparkles className="h-4.5 w-4.5" />;
    }
  };

  const levelProgress = Math.round(((state.xp % 250) / 250) * 100);
  const level = Math.floor(state.xp / 250) + 1;
  const nextTask = dailyPlan.find((t) => !t.completed) ?? dailyPlan[0];

  return (
    <div className="space-y-6 pb-8">
      {/* Hero Summary Card */}
      <section className="glass-card relative overflow-hidden rounded-3xl p-5 sm:p-6">
        <div className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-amber-400/12 blur-3xl" />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-3 py-1 text-[11px] font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Stage {adaptive.stage}: {adaptive.label}
              {adaptive.isAdaptive ? ' · Adaptive' : ''}
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {state.settings.userName
                ? `Ready to play, ${state.settings.userName}?`
                : completedToday === dailyPlan.length
                ? 'Daily goal crushed!'
                : 'Your Daily Guitar Flow'}
            </h1>
            <p className="max-w-md text-sm text-zinc-400">
              {adaptive.nextHint}
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => handleTaskLaunch(nextTask)}
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-5 py-3 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300 active:scale-[0.98]"
              >
                <Play className="h-4 w-4 fill-current" />
                {completedToday === 0
                  ? `Start: ${nextTask.title}`
                  : completedToday < dailyPlan.length
                  ? `Next: ${nextTask.title}`
                  : 'Keep Jamming'}
              </button>
            </div>
          </div>

          {/* Daily Goal Ring */}
          <div className="flex items-center gap-4 self-start sm:self-center">
            <div className="relative h-24 w-24 shrink-0">
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke={goalPct >= 100 ? '#10b981' : '#fbbf24'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 42}`}
                  strokeDashoffset={`${2 * Math.PI * 42 * (1 - goalPct / 100)}`}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-extrabold text-white">
                  {Math.round(state.dailyMinutesToday)}/{state.settings.dailyGoalMinutes}
                </span>
                <span className="text-[10px] font-medium text-zinc-400">min today</span>
              </div>
            </div>
          </div>
        </div>

        {/* Stat Strip */}
        <div className="mt-5 grid grid-cols-3 gap-2.5 border-t border-white/10 pt-4">
          <div className="rounded-2xl bg-white/[0.03] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <Flame className="h-3.5 w-3.5 text-orange-400" /> Streak
            </div>
            <div className="mt-0.5 text-lg font-bold text-white">
              {state.streakDays} <span className="text-xs font-normal text-zinc-400">days</span>
            </div>
          </div>
          <div className="rounded-2xl bg-white/[0.03] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <Target className="h-3.5 w-3.5 text-emerald-400" /> Accuracy
            </div>
            <div className="mt-0.5 text-lg font-bold text-white">
              {avgAccuracy > 0 ? `${avgAccuracy}%` : '—'}
            </div>
          </div>
          <div className="rounded-2xl bg-white/[0.03] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <Sparkles className="h-3.5 w-3.5 text-sky-400" /> Chords
            </div>
            <div className="mt-0.5 text-lg font-bold text-white">
              {masteredChords}
              <span className="text-xs font-normal text-zinc-400">/{CHORD_LIBRARY.length}</span>
            </div>
          </div>
        </div>

        {/* XP Micro bar */}
        <div className="mt-3 flex items-center gap-3 text-[11px] text-zinc-400">
          <span className="font-mono font-semibold text-amber-300">{state.xp} XP</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-300"
              style={{ width: `${levelProgress}%` }}
            />
          </div>
          <span>Lv.{level + 1}</span>
        </div>
      </section>

      {/* Today's Smart Interleaved Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div>
            <h2 className="text-base font-bold text-white">Today&apos;s Smart Queue</h2>
            <p className="text-xs text-zinc-400">
              {completedToday} of {dailyPlan.length} done · Ordered for fastest motor retention
            </p>
          </div>
          <span className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-zinc-300">
            {dailyPlan.reduce((s, t) => s + t.durationMin, 0)} min total
          </span>
        </div>

        <div className="space-y-2.5">
          {dailyPlan.map((task, idx) => (
            <button
              key={task.id}
              type="button"
              onClick={() => handleTaskLaunch(task)}
              className={`group flex w-full items-center gap-3.5 rounded-2xl border p-3.5 text-left transition ${
                task.completed
                  ? 'border-emerald-500/25 bg-emerald-500/[0.06]'
                  : 'border-white/10 bg-white/[0.03] hover:border-amber-400/40 hover:bg-white/[0.06]'
              }`}
            >
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  task.completed
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : idx === 0 || !dailyPlan[idx - 1]?.completed
                    ? 'bg-amber-400/15 text-amber-300'
                    : 'bg-white/[0.06] text-zinc-300'
                }`}
              >
                {task.completed ? <CheckCircle2 className="h-5 w-5" /> : taskIcon(task.type)}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`truncate text-sm font-semibold ${
                      task.completed ? 'text-emerald-200 line-through decoration-emerald-400/50' : 'text-white'
                    }`}
                  >
                    {task.title}
                  </span>
                </div>
                <p className="truncate text-xs text-zinc-400">{task.subtitle}</p>
                <p className="mt-1 hidden text-[11px] text-zinc-500 sm:block">
                  Why: {task.reason}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-lg bg-black/30 px-2 py-1 text-[11px] font-medium text-zinc-300">
                  <Clock className="h-3 w-3 text-zinc-500" />
                  {task.durationMin}m
                </span>
                <ChevronRight className="h-4 w-4 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-amber-300" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Quick Shortcuts */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            { label: 'Free Play Tuner', sub: '±1¢ accuracy', nav: 'tuner', color: 'text-emerald-300' },
            { label: 'Live Chord Detect', sub: 'Strum & diagnose', nav: 'chords', payload: { mode: 'detect' }, color: 'text-amber-300' },
            { label: 'Wait Mode Songs', sub: 'Play at your pace', nav: 'play', color: 'text-sky-300' },
            { label: 'Metronome & Ear', sub: 'Timing & tone', nav: 'lab', payload: { tool: 'metronome' }, color: 'text-violet-300' },
          ] as Array<{
            label: string;
            sub: string;
            nav: 'tuner' | 'chords' | 'play' | 'lab';
            payload?: Record<string, string>;
            color: string;
          }>
        ).map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => navigate(item.nav, item.payload)}
            className="glass-subtle rounded-2xl p-3.5 text-left transition hover:border-white/20 hover:bg-white/[0.07]"
          >
            <div className={`text-xs font-bold ${item.color}`}>{item.label}</div>
            <div className="mt-0.5 text-[11px] text-zinc-400">{item.sub}</div>
          </button>
        ))}
      </section>

      {/* Structured 5-Stage Roadmap */}
      <section className="space-y-3">
        <div className="px-1">
          <h2 className="text-base font-bold text-white">Guided Guitar Roadmap</h2>
          <p className="text-xs text-zinc-400">From your very first chord to confident soloing</p>
        </div>

        <div className="space-y-2.5">
          {ROADMAP_STAGES.map((stage) => {
            const isOpen = expandedStage === stage.stage;
            const doneCount = stage.lessons.filter((l) =>
              state.completedLessons.includes(l.id)
            ).length;
            return (
              <div
                key={stage.stage}
                className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]"
              >
                <button
                  type="button"
                  onClick={() => setExpandedStage(isOpen ? 0 : stage.stage)}
                  className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-sm font-extrabold text-amber-300">
                      {stage.stage}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">{stage.title}</div>
                      <div className="text-xs text-zinc-400">{stage.subtitle}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[11px] text-zinc-400">
                      {doneCount}/{stage.lessons.length}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-zinc-400 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {isOpen && (
                  <div className="space-y-2 border-t border-white/10 px-4 py-3">
                    <p className="text-xs text-zinc-400">{stage.goal}</p>
                    <div className="space-y-1.5">
                      {stage.lessons.map((lesson) => {
                        const done = state.completedLessons.includes(lesson.id);
                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            onClick={() => {
                              if (lesson.actionType === 'tuner') navigate('tuner');
                              else if (lesson.actionType === 'chord')
                                navigate('chords', { mode: 'check', chordId: lesson.targetId ?? 'Em' });
                              else if (lesson.actionType === 'transition')
                                navigate('chords', {
                                  mode: 'changes',
                                  from: lesson.payload?.from ?? 'Em',
                                  to: lesson.payload?.to ?? 'Am',
                                });
                              else if (lesson.actionType === 'song')
                                navigate('play', { songId: lesson.targetId ?? 'first-two-chords' });
                              else if (lesson.actionType === 'scale')
                                navigate('lab', { tool: 'scales', scaleId: lesson.targetId ?? 'minor_pentatonic' });
                              else navigate('lab', { tool: 'ear' });
                            }}
                            className="flex w-full items-center justify-between gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5 text-left transition hover:bg-white/[0.07]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CheckCircle2
                                className={`h-4 w-4 shrink-0 ${
                                  done ? 'text-emerald-400' : 'text-zinc-600'
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-zinc-100">
                                  {lesson.title}
                                </div>
                                <div className="truncate text-[11px] text-zinc-400">
                                  {lesson.summary}
                                </div>
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                              {lesson.durationMin}m
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
