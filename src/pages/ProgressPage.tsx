import { useMemo, useState } from 'react';
import {
  Download,
  Upload,
  RotateCcw,
  Smartphone,
  Flame,
  TrendingUp,
  Sliders,
  Zap,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useApp } from '../store/appStore';
import { CHORD_LIBRARY, TUNINGS, formatDuration } from '../music/musicTheory';
import { getCardMasteryLevel } from '../store/sm2';

export function ProgressPage() {
  const {
    state,
    updateSettings,
    navigate,
    exportBackupJson,
    importBackupJson,
    resetAllProgress,
  } = useApp();
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const recentAccuracy = useMemo(
    () => state.sessions.slice(0, 10).reverse(),
    [state.sessions]
  );

  const dueCount = useMemo(() => {
    const now = Date.now();
    return Object.values(state.cards).filter((c) => c.dueDate <= now).length;
  }, [state.cards]);

  const weakTransitions = useMemo(
    () =>
      Object.values(state.transitions)
        .sort((a, b) => a.bestChangesPerMin - b.bestChangesPerMin)
        .slice(0, 6),
    [state.transitions]
  );

  const handleExport = () => {
    const blob = new Blob([exportBackupJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fretflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupNotice('Backup downloaded!');
    setTimeout(() => setBackupNotice(null), 2500);
  };

  const handleImportFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = importBackupJson(String(reader.result ?? ''));
      setBackupNotice(ok ? 'Progress restored!' : 'Invalid backup file.');
      setTimeout(() => setBackupNotice(null), 2500);
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-5 pb-8">
      <div>
        <h1 className="text-xl font-extrabold text-white">Progress &amp; Settings</h1>
        <p className="text-xs text-zinc-400">
          Your stats stay 100% private on this device — export anytime
        </p>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="glass-subtle rounded-2xl p-3.5">
          <div className="flex items-center gap-1 text-[11px] text-zinc-400">
            <Flame className="h-3.5 w-3.5 text-orange-400" /> Streak
          </div>
          <div className="mt-1 text-2xl font-black text-white">{state.streakDays}d</div>
        </div>
        <div className="glass-subtle rounded-2xl p-3.5">
          <div className="flex items-center gap-1 text-[11px] text-zinc-400">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" /> Sessions
          </div>
          <div className="mt-1 text-2xl font-black text-white">{state.sessions.length}</div>
        </div>
        <div className="glass-subtle rounded-2xl p-3.5">
          <div className="flex items-center gap-1 text-[11px] text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-sky-400" /> Due Review
          </div>
          <div className="mt-1 text-2xl font-black text-white">{dueCount}</div>
        </div>
        <div className="glass-subtle rounded-2xl p-3.5">
          <div className="flex items-center gap-1 text-[11px] text-zinc-400">
            <Zap className="h-3.5 w-3.5 text-amber-400" /> Total XP
          </div>
          <div className="mt-1 text-2xl font-black text-white">{state.xp}</div>
        </div>
      </div>

      {/* Accuracy Trend Bars */}
      <section className="glass-card rounded-3xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">Recent Accuracy Trend</h2>
          <span className="text-[11px] text-zinc-400">Last {recentAccuracy.length} sessions</span>
        </div>
        {recentAccuracy.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-500">
            Complete a chord check, 1-minute drill, or song to plot your accuracy curve!
          </p>
        ) : (
          <div className="flex h-32 items-end gap-2">
            {recentAccuracy.map((s) => (
              <div key={s.id} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="font-mono text-[9px] text-zinc-400">{s.accuracy}%</span>
                <div
                  className={`w-full rounded-t-lg ${
                    s.accuracy >= 85
                      ? 'bg-emerald-400'
                      : s.accuracy >= 70
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                  }`}
                  style={{ height: `${Math.max(10, s.accuracy)}%` }}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Chord Mastery Heatmap (clean 4-col on 360px phones) */}
      <section className="glass-card space-y-3 rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white">Chord Mastery Map</h2>
          <div className="flex items-center gap-2 text-[10px] text-zinc-400">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Mastered
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-sky-400" /> Solid
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> Learning
            </span>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-8">
          {CHORD_LIBRARY.map((c) => {
            const card = state.cards[`chord:${c.id}`];
            const lvl = getCardMasteryLevel(card);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => navigate('chords', { mode: 'check', chordId: c.id })}
                className={`rounded-xl border py-2 text-center text-xs font-bold transition ${
                  lvl === 'mastered'
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                    : lvl === 'solid'
                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                    : lvl === 'learning'
                    ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                    : 'border-white/10 bg-white/[0.025] text-zinc-500'
                }`}
              >
                {c.shortName}
              </button>
            );
          })}
        </div>
      </section>

      {/* Weakest Transitions */}
      {weakTransitions.length > 0 && (
        <section className="glass-subtle space-y-2.5 rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">Trouble-Spot Transitions</h2>
          <div className="space-y-2">
            {weakTransitions.map((t) => (
              <div
                key={t.key}
                className="flex items-center justify-between rounded-xl bg-black/25 px-3 py-2 text-xs"
              >
                <span className="font-bold text-white">
                  {t.fromId} ↔ {t.toId}
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-zinc-400">
                    Best {t.bestChangesPerMin}/min · {t.avgAccuracy}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      navigate('chords', { mode: 'changes', from: t.fromId, to: t.toId })
                    }
                    className="rounded-lg bg-amber-400/15 px-2.5 py-1 font-semibold text-amber-300"
                  >
                    Drill
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Install on Phone Card */}
      <section className="rounded-2xl border border-sky-400/25 bg-sky-500/10 p-4">
        <div className="flex items-start gap-3">
          <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" />
          <div className="space-y-1 text-xs text-sky-100">
            <div className="font-bold text-sky-200">Install as a Free Mobile App (PWA)</div>
            <p className="text-sky-100/80">
              Once deployed over HTTPS: on <strong>iPhone Safari</strong> tap Share →{' '}
              <em>Add to Home Screen</em>. On <strong>Android Chrome</strong> tap Menu →{' '}
              <em>Install App</em>. Launches full-screen and works 100% offline!
            </p>
          </div>
        </div>
      </section>

      {/* Studio Settings */}
      <section className="glass-card space-y-4 rounded-3xl p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Sliders className="h-4 w-4 text-amber-300" /> App &amp; Audio Settings
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Your Name (optional)</span>
            <input
              type="text"
              value={state.settings.userName}
              onChange={(e) => updateSettings({ userName: e.target.value })}
              placeholder="Guitarist"
              className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-white"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Daily Goal</span>
            <select
              value={state.settings.dailyGoalMinutes}
              onChange={(e) =>
                updateSettings({
                  dailyGoalMinutes: Number(e.target.value) as 5 | 10 | 15 | 20,
                })
              }
              className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-white"
            >
              {[5, 10, 15, 20].map((m) => (
                <option key={m} value={m}>
                  {m} min / day
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">
              Guitar Orientation{' '}
              <span className="text-[10px] text-zinc-500">(Standard = left hand frets)</span>
            </span>
            <select
              value={state.settings.handedness}
              onChange={(e) =>
                updateSettings({ handedness: e.target.value as 'right' | 'left' })
              }
              className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-white"
            >
              <option value="right">Standard / Right-Handed (left hand frets chords)</option>
              <option value="left">Left-Handed Mirror (guitar strung left-handed)</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Starting Skill Level</span>
            <select
              value={state.settings.skillLevel}
              onChange={(e) =>
                updateSettings({
                  skillLevel: e.target.value as 'zero' | 'beginner' | 'returning' | 'intermediate',
                })
              }
              className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-white"
            >
              <option value="zero">Zero (Brand New)</option>
              <option value="beginner">Beginner (Few Chords)</option>
              <option value="returning">Returning Player</option>
              <option value="intermediate">Intermediate</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Capo Position (transposes audio &amp; notes)</span>
            <select
              value={state.settings.capoFret}
              onChange={(e) => updateSettings({ capoFret: Number(e.target.value) })}
              className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-white"
            >
              <option value={0}>No Capo (Open)</option>
              {Array.from({ length: 11 }).map((_, i) => (
                <option key={i + 1} value={i + 1}>
                  Fret {i + 1}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Metronome Click Tone</span>
            <select
              value={state.settings.metronomeSound}
              onChange={(e) =>
                updateSettings({
                  metronomeSound: e.target.value as 'wood' | 'click' | 'soft',
                })
              }
              className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-white"
            >
              <option value="wood">Woodblock</option>
              <option value="click">Crisp Studio Click</option>
              <option value="soft">Soft Pulse</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Guitar Type</span>
            <select
              value={state.settings.guitarType}
              onChange={(e) =>
                updateSettings({
                  guitarType: e.target.value as 'acoustic' | 'electric' | 'classical',
                })
              }
              className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-white"
            >
              <option value="acoustic">Acoustic</option>
              <option value="electric">Electric</option>
              <option value="classical">Classical</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Tuning Preset</span>
            <select
              value={state.settings.tuningId}
              onChange={(e) => updateSettings({ tuningId: e.target.value })}
              className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-white"
            >
              {TUNINGS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Concert Pitch (A4 Hz)</span>
            <input
              type="number"
              min={430}
              max={448}
              value={state.settings.concertPitchHz}
              onChange={(e) =>
                updateSettings({
                  concertPitchHz: Math.max(430, Math.min(448, Number(e.target.value) || 440)),
                })
              }
              className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 font-mono text-white"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 text-xs">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Guitar Synth Volume</span>
              <span className="font-mono text-amber-300">
                {Math.round(state.settings.synthVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={state.settings.synthVolume}
              onChange={(e) => updateSettings({ synthVolume: Number(e.target.value) })}
              className="w-full accent-amber-400"
            />
          </div>
          <div className="space-y-1 text-xs">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Metronome Volume</span>
              <span className="font-mono text-amber-300">
                {Math.round(state.settings.metronomeVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={state.settings.metronomeVolume}
              onChange={(e) => updateSettings({ metronomeVolume: Number(e.target.value) })}
              className="w-full accent-amber-400"
            />
          </div>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-zinc-400">
            <span>Microphone Noise Gate</span>
            <span className="font-mono text-amber-300">
              {Math.round(state.settings.noiseGate * 1000)} (lower = more sensitive)
            </span>
          </div>
          <input
            type="range"
            min={0.004}
            max={0.04}
            step={0.001}
            value={state.settings.noiseGate}
            onChange={(e) => updateSettings({ noiseGate: Number(e.target.value) })}
            className="w-full accent-amber-400"
          />
        </div>

        <label className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2.5 text-xs">
          <span className="text-zinc-200">
            Adaptive Skill Level (auto-unlocks next stage as accuracy improves)
          </span>
          <input
            type="checkbox"
            checked={state.settings.adaptiveSkill}
            onChange={(e) => updateSettings({ adaptiveSkill: e.target.checked })}
            className="h-4 w-4 accent-amber-400"
          />
        </label>

        <label className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2.5 text-xs">
          <span className="text-zinc-200">
            Easy Barre-Free Swaps (F→Fmaj7, Bm→Bm7, B→B7 across songs &amp; coach)
          </span>
          <input
            type="checkbox"
            checked={state.settings.easyChordSwaps}
            onChange={(e) => updateSettings({ easyChordSwaps: e.target.checked })}
            className="h-4 w-4 accent-amber-400"
          />
        </label>

        <label className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2.5 text-xs">
          <span className="text-zinc-200">Auto-suggest +BPM when accuracy ≥ 88%</span>
          <input
            type="checkbox"
            checked={state.settings.autoAdvanceBpm}
            onChange={(e) => updateSettings({ autoAdvanceBpm: e.target.checked })}
            className="h-4 w-4 accent-amber-400"
          />
        </label>

        {/* Backup / Restore / Reset */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" /> Export Backup
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10">
            <Upload className="h-3.5 w-3.5" /> Restore
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                handleImportFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => updateSettings({ onboarded: false })}
            className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10"
          >
            Re-run Setup
          </button>

          {confirmReset ? (
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  resetAllProgress();
                  setConfirmReset(false);
                }}
                className="rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-400"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-zinc-300"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Data
            </button>
          )}
        </div>

        {backupNotice && (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" /> {backupNotice}
          </div>
        )}
      </section>

      {/* Session Log */}
      {state.sessions.length > 0 && (
        <section className="glass-subtle space-y-2 rounded-2xl p-4">
          <h2 className="text-sm font-bold text-white">Recent Activity</h2>
          <div className="divide-y divide-white/[0.06]">
            {state.sessions.slice(0, 8).map((s) => (
              <div key={s.id} className="flex items-center justify-between py-2 text-xs">
                <div>
                  <div className="font-semibold text-zinc-200">{s.activity}</div>
                  <div className="text-[10px] text-zinc-500">
                    {s.date} · {formatDuration(s.durationSec)}
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="font-bold text-emerald-300">{s.accuracy}%</div>
                  <div className="text-[10px] text-amber-300">+{s.xpEarned} XP</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
