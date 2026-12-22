import { useState } from 'react';
import { Guitar, Mic, Sparkles, Check, ChevronRight, Volume2 } from 'lucide-react';
import { useApp } from '../store/appStore';
import { synth } from '../audio/synth';
import { getChordById } from '../music/musicTheory';
import { useMic } from '../hooks/useMic';
import type { GuitarType, SkillLevel } from '../types';

export function OnboardingModal() {
  const { state, updateSettings } = useApp();
  const mic = useMic({ enabled: !state.settings.onboarded });
  const [step, setStep] = useState(0);
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(state.settings.skillLevel);
  const [guitarType, setGuitarType] = useState<GuitarType>(state.settings.guitarType);
  const [handedness, setHandedness] = useState<'right' | 'left'>(state.settings.handedness);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<5 | 10 | 15 | 20>(
    state.settings.dailyGoalMinutes
  );

  if (state.settings.onboarded) return null;

  const finish = () => {
    updateSettings({
      onboarded: true,
      skillLevel,
      guitarType,
      handedness,
      dailyGoalMinutes,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div className="glass-card w-full max-w-md overflow-hidden rounded-3xl shadow-2xl">
        {/* Progress bar */}
        <div className="flex gap-1.5 px-6 pt-5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={`h-1 flex-1 rounded-full transition-colors ${
                i <= step ? 'bg-amber-400' : 'bg-white/10'
              }`}
            />
          ))}
        </div>

        <div className="p-6">
          {step === 0 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" /> Free · Offline · Precision Mic
                </div>
                <h1 className="text-2xl font-extrabold tracking-tight text-white">
                  Welcome to FretFlow
                </h1>
                <p className="text-sm text-zinc-400">
                  Where are you right now? We&apos;ll tailor your daily 10-minute plan immediately.
                </p>
              </div>

              <div className="space-y-2.5">
                {(
                  [
                    ['zero', 'Brand New', 'Never held a guitar — start from your first chord'],
                    ['beginner', 'Know a Few Chords', 'Working on Em, Am, G, C, D & smoother changes'],
                    ['returning', 'Coming Back', 'Used to play — refresh chords, songs & rhythm'],
                    ['intermediate', 'Ready to Level Up', 'Barre chords, scales, speed & ear precision'],
                  ] as Array<[SkillLevel, string, string]>
                ).map(([val, title, desc]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setSkillLevel(val)}
                    className={`flex w-full items-center justify-between rounded-2xl border p-3.5 text-left transition ${
                      skillLevel === val
                        ? 'border-amber-400/60 bg-amber-400/10'
                        : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">{title}</div>
                      <div className="text-xs text-zinc-400">{desc}</div>
                    </div>
                    {skillLevel === val && <Check className="h-5 w-5 shrink-0 text-amber-400" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-white">Your Setup</h2>
                <p className="text-sm text-zinc-400">
                  Diagrams, fretboard, and daily practice adjust automatically.
                </p>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Guitar Type
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['acoustic', 'electric', 'classical'] as GuitarType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setGuitarType(t)}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-semibold capitalize transition ${
                        guitarType === t
                          ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                          : 'border-white/10 bg-white/[0.03] text-zinc-300'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Guitar Orientation
                </label>
                <p className="mb-2 text-[11px] text-zinc-500">
                  Standard (Right-Handed): your <strong>left hand presses chords</strong>, right hand strums.
                  Pick Left-Handed only if your guitar is strung upside-down/lefty.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['right', 'Standard (Righty)'],
                      ['left', 'Left-Handed Mirror'],
                    ] as const
                  ).map(([h, label]) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHandedness(h)}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                        handedness === h
                          ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                          : 'border-white/10 bg-white/[0.03] text-zinc-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Daily Micro-Session Goal
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {([5, 10, 15, 20] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDailyGoalMinutes(m)}
                      className={`rounded-xl border py-2.5 text-xs font-bold transition ${
                        dailyGoalMinutes === m
                          ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                          : 'border-white/10 bg-white/[0.03] text-zinc-300'
                      }`}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-white">Sound Check</h2>
                <p className="text-sm text-zinc-400">
                  All sound analysis happens 100% on your device. Nothing is ever recorded or uploaded.
                </p>
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => synth.strumChord(getChordById('G'))}
                  className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition hover:bg-white/[0.08]"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                      <Volume2 className="h-5 w-5" />
                    </div>
                    <div className="text-left">
                      <div className="text-sm font-semibold text-white">Test Built-In Guitar</div>
                      <div className="text-xs text-zinc-400">Strums a realistic G Major offline</div>
                    </div>
                  </div>
                  <Guitar className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={() => void mic.start()}
                  className={`flex w-full items-center justify-between rounded-2xl border p-4 transition ${
                    mic.status === 'active'
                      ? 'border-emerald-400/50 bg-emerald-500/10'
                      : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        mic.status === 'active'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-sky-400/15 text-sky-300'
                      }`}
                    >
                      <Mic className="h-5 w-5" />
                    </div>
                    <div className="text-left">
                      <div className="text-sm font-semibold text-white">
                        {mic.status === 'active' ? 'Microphone Ready!' : 'Enable Live Mic Detection'}
                      </div>
                      <div className="text-xs text-zinc-400">
                        {mic.status === 'active'
                          ? mic.pitch
                            ? `Hearing ${mic.pitch.fullNote} (${mic.pitch.frequency.toFixed(1)} Hz)`
                            : 'Play any string to test!'
                          : 'For tuner, chord accuracy & Wait Mode'}
                      </div>
                    </div>
                  </div>
                  {mic.status === 'active' && <Check className="h-5 w-5 text-emerald-400" />}
                </button>
              </div>
              {mic.errorMessage && (
                <p className="text-xs text-rose-300">{mic.errorMessage}</p>
              )}
              <p className="text-[11px] text-zinc-500">
                Tip: Sit ~30–60 cm from your device mic in a quiet room for sub-cent tuning and crystal-clear chord scoring.
              </p>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between gap-3">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="rounded-xl px-4 py-2.5 text-sm font-medium text-zinc-400 hover:text-white"
              >
                Back
              </button>
            ) : (
              <button
                type="button"
                onClick={finish}
                className="rounded-xl px-3 py-2.5 text-xs font-medium text-zinc-500 hover:text-zinc-300"
              >
                Skip setup
              </button>
            )}

            <button
              type="button"
              onClick={() => (step < 2 ? setStep((s) => s + 1) : finish())}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-300"
            >
              {step < 2 ? 'Continue' : 'Start Playing'}
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
