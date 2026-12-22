import { useMemo, useState } from 'react';
import {
  Play,
  BookOpen,
  Star,
  Check,
  Music,
  Gauge,
  Zap,
  Volume2,
  Sparkles,
  Guitar,
  X,
  Lock,
} from 'lucide-react';
import { useApp } from '../store/appStore';
import {
  LEARNING_UNITS,
  findNextActiveNode,
  type LearningUnit,
  type PathNode,
} from '../data/learningPath';
import { LessonRunner } from '../components/LessonRunner';

const ACCENT_STYLES = {
  emerald: {
    banner: 'from-emerald-500 to-teal-600 border-emerald-800',
    node: 'bg-emerald-400 border-emerald-700 text-zinc-950 shadow-emerald-500/35',
    ring: 'bg-emerald-400/35',
    pill: 'text-emerald-300 border-emerald-400/40',
  },
  amber: {
    banner: 'from-amber-400 to-orange-500 border-amber-700',
    node: 'bg-amber-400 border-amber-700 text-zinc-950 shadow-amber-500/35',
    ring: 'bg-amber-400/35',
    pill: 'text-amber-300 border-amber-400/40',
  },
  sky: {
    banner: 'from-sky-400 to-indigo-500 border-sky-800',
    node: 'bg-sky-400 border-sky-700 text-zinc-950 shadow-sky-500/35',
    ring: 'bg-sky-400/35',
    pill: 'text-sky-300 border-sky-400/40',
  },
  rose: {
    banner: 'from-rose-500 to-pink-600 border-rose-800',
    node: 'bg-rose-400 border-rose-700 text-zinc-950 shadow-rose-500/35',
    ring: 'bg-rose-400/35',
    pill: 'text-rose-300 border-rose-400/40',
  },
  violet: {
    banner: 'from-violet-500 to-purple-600 border-violet-800',
    node: 'bg-violet-400 border-violet-700 text-zinc-950 shadow-violet-500/35',
    ring: 'bg-violet-400/35',
    pill: 'text-violet-300 border-violet-400/40',
  },
} as const;

// Smooth Duolingo-style horizontal S-curve offsets (px relative to center)
const OFFSET_PATTERN = [0, -56, -78, -42, 0, 56, 78, 42];

function nodeIcon(type: PathNode['type']) {
  switch (type) {
    case 'tuner':
      return <Gauge className="h-7 w-7 stroke-[2.5]" />;
    case 'chord':
      return <Guitar className="h-7 w-7 stroke-[2.5]" />;
    case 'transition':
      return <Zap className="h-7 w-7 stroke-[2.5]" />;
    case 'song':
      return <Music className="h-7 w-7 stroke-[2.5]" />;
    case 'tab':
      return <Sparkles className="h-7 w-7 stroke-[2.5]" />;
    case 'ear':
      return <Volume2 className="h-7 w-7 stroke-[2.5]" />;
    case 'scale':
      return <Star className="h-7 w-7 stroke-[2.5]" />;
  }
}

export function PathPage() {
  const { state } = useApp();
  const [activeRunnerNode, setActiveRunnerNode] = useState<PathNode | null>(null);
  const [openGuideUnit, setOpenGuideUnit] = useState<LearningUnit | null>(null);

  const completedSet = useMemo(
    () => new Set(state.completedLessons),
    [state.completedLessons]
  );

  const nextNode = useMemo(
    () => findNextActiveNode(state.completedLessons),
    [state.completedLessons]
  );

  const totalNodes = useMemo(
    () => LEARNING_UNITS.reduce((s, u) => s + u.nodes.length, 0),
    []
  );
  const completedPathCount = useMemo(
    () =>
      LEARNING_UNITS.flatMap((u) => u.nodes).filter((n) => completedSet.has(n.id)).length,
    [completedSet]
  );

  return (
    <div className="space-y-6 pb-10">
      {/* Compact Hero Continue Strip — ZERO daily-minute guilt, ONE clear action! */}
      <section className="glass-card relative overflow-hidden rounded-3xl p-4 sm:p-5">
        <div className="pointer-events-none absolute -top-14 -right-12 h-40 w-40 rounded-full bg-violet-500/20 blur-2xl" />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              {completedPathCount === 0
                ? 'Start Your Journey'
                : `${completedPathCount} / ${totalNodes} lessons cleared`}
            </div>
            <h1 className="truncate text-xl font-black text-white sm:text-2xl">
              {nextNode.title}
            </h1>
            <p className="text-xs text-zinc-400">{nextNode.goalHint}</p>
          </div>

          <button
            type="button"
            onClick={() => setActiveRunnerNode(nextNode)}
            className="btn-3d inline-flex shrink-0 items-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-400 px-6 py-3 text-sm font-black text-zinc-950 shadow-lg shadow-emerald-500/25 hover:bg-emerald-300"
          >
            <Play className="h-4 w-4 fill-current" />
            {completedPathCount === 0 ? 'Start' : 'Continue'}
          </button>
        </div>
      </section>

      {/* Duolingo-Style Winding Units & Circular Nodes */}
      <div className="space-y-10">
        {LEARNING_UNITS.map((unit) => {
          const style = ACCENT_STYLES[unit.accent];
          const unitDoneCount = unit.nodes.filter((n) => completedSet.has(n.id)).length;
          const isCurrentUnit = nextNode.unitId === unit.id;

          return (
            <section key={unit.id} className="space-y-6">
              {/* Vivid Colored Unit Banner */}
              <div
                className={`flex items-center justify-between gap-3 rounded-3xl border-b-4 bg-gradient-to-r p-4 text-zinc-950 shadow-xl ${style.banner}`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-black uppercase tracking-widest text-black/65">
                    {unitDoneCount}/{unit.nodes.length} completed
                  </div>
                  <h2 className="truncate text-lg font-black tracking-tight text-white sm:text-xl drop-shadow-sm">
                    {unit.title}
                  </h2>
                  <p className="text-xs font-semibold text-white/85">{unit.subtitle}</p>
                </div>

                <button
                  type="button"
                  onClick={() => setOpenGuideUnit(unit)}
                  aria-label={`Open ${unit.title} guide`}
                  className="btn-3d inline-flex shrink-0 items-center gap-1.5 rounded-2xl border-b-4 border-black/25 bg-white/20 px-3.5 py-2 text-xs font-black text-white backdrop-blur-sm hover:bg-white/30"
                >
                  <BookOpen className="h-4 w-4" />
                  <span className="hidden sm:inline">Guide</span>
                </button>
              </div>

              {/* Winding S-Curve Node Track */}
              <div className="relative mx-auto flex max-w-sm flex-col items-center py-2">
                {unit.nodes.map((node, idx) => {
                  const isDone = completedSet.has(node.id);
                  const isActive = node.id === nextNode.id;
                  const isUnlocked = isDone || isActive || isCurrentUnit || idx === 0;
                  const stars = state.nodeStars?.[node.id] ?? (isDone ? 3 : 0);
                  const xOffset = OFFSET_PATTERN[idx % OFFSET_PATTERN.length];
                  const nextOffset =
                    idx < unit.nodes.length - 1
                      ? OFFSET_PATTERN[(idx + 1) % OFFSET_PATTERN.length]
                      : null;

                  return (
                    <div
                      key={node.id}
                      className="relative flex w-full flex-col items-center"
                      style={{ height: 112 }}
                    >
                      {/* Connector line curving smoothly to next node */}
                      {nextOffset !== null && (
                        <svg
                          viewBox="-120 0 240 112"
                          className="pointer-events-none absolute top-9 left-0 h-[112px] w-full overflow-visible"
                        >
                          <path
                            d={`M ${xOffset} 0 C ${xOffset} 52, ${nextOffset} 60, ${nextOffset} 112`}
                            fill="none"
                            stroke={isDone ? 'rgba(52,211,153,0.55)' : 'rgba(255,255,255,0.12)'}
                            strokeWidth="6"
                            strokeLinecap="round"
                            strokeDasharray={isDone ? 'none' : '10 10'}
                          />
                        </svg>
                      )}

                      <div
                        className="relative z-10 flex flex-col items-center"
                        style={{ transform: `translateX(${xOffset}px)` }}
                      >
                        {/* Bobbing START speech bubble above the active node */}
                        {isActive && (
                          <div className="animate-float-bob mb-2 rounded-xl border border-white/20 bg-white px-3 py-1 text-[11px] font-black tracking-wider text-zinc-950 uppercase shadow-lg">
                            Start
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => setActiveRunnerNode(node)}
                          title={`${node.title} — ${node.goalHint}`}
                          className={`node-3d relative flex h-[74px] w-[74px] items-center justify-center rounded-full border-b-[6px] shadow-xl ${
                            isDone
                              ? 'border-amber-700 bg-gradient-to-b from-amber-300 to-amber-500 text-zinc-950 shadow-amber-500/30'
                              : isActive
                              ? `${style.node} ring-4 ring-white/25`
                              : isUnlocked
                              ? 'border-slate-700 bg-slate-800 text-zinc-200 hover:bg-slate-700'
                              : 'border-slate-800 bg-slate-900 text-slate-500 hover:bg-slate-800'
                          }`}
                        >
                          {isActive && (
                            <span
                              className={`animate-pulse-ring absolute -inset-2 rounded-full ${style.ring}`}
                            />
                          )}
                          <span className="relative z-10">
                            {isDone ? (
                              <Check className="h-8 w-8 stroke-[3.5]" />
                            ) : !isUnlocked ? (
                              <Lock className="h-6 w-6 opacity-70" />
                            ) : (
                              nodeIcon(node.type)
                            )}
                          </span>
                        </button>

                        {/* Compact node label & stars */}
                        <div className="mt-1.5 flex flex-col items-center gap-0.5">
                          <span
                            className={`rounded-full bg-[#0b0d17]/85 px-2 py-0.5 text-[11px] font-extrabold ${
                              isActive
                                ? 'text-white'
                                : isDone
                                ? 'text-amber-200'
                                : 'text-zinc-400'
                            }`}
                          >
                            {node.shortLabel}
                          </span>
                          {isDone && (
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3].map((s) => (
                                <Star
                                  key={s}
                                  className={`h-3 w-3 ${
                                    s <= stars
                                      ? 'fill-amber-400 text-amber-300'
                                      : 'text-zinc-700'
                                  }`}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Unit Guidebook Modal */}
      {openGuideUnit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="glass-card animate-pop-in w-full max-w-md space-y-4 rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-white">{openGuideUnit.guideTitle}</h3>
              <button
                type="button"
                aria-label="Close guide"
                onClick={() => setOpenGuideUnit(null)}
                className="rounded-xl bg-white/10 p-1.5 text-zinc-300 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-2.5">
              {openGuideUnit.guideTips.map((tip, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2.5 rounded-2xl bg-white/[0.04] p-3 text-xs leading-relaxed text-zinc-200"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/20 font-mono text-[10px] font-black text-emerald-300">
                    {i + 1}
                  </span>
                  {tip}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setOpenGuideUnit(null)}
              className="btn-3d w-full rounded-2xl border-b-4 border-emerald-700 bg-emerald-400 py-3 text-sm font-black text-zinc-950"
            >
              Got It!
            </button>
          </div>
        </div>
      )}

      {/* Guided Interactive Lesson Overlay */}
      {activeRunnerNode && (
        <LessonRunner
          node={activeRunnerNode}
          onClose={() => setActiveRunnerNode(null)}
          onFinished={() => {
            // Leave modal open on LessonVictory screen so user taps "Back to Path"
          }}
        />
      )}
    </div>
  );
}
