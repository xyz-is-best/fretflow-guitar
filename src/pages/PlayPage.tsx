import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Search,
  Star,
  Play,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../store/appStore';
import { ScrollingHighway } from '../components/ScrollingHighway';
import { SONG_LIBRARY, getSongById } from '../data/curriculum';
import { SONG_COLLECTIONS } from '../data/songs';
import { CHORD_LIBRARY, getChordById, hasEasySwap } from '../music/musicTheory';
import type { SongChordEvent, SongItem } from '../types';

const SONG_LESSON_MAP: Record<string, string> = {
  'first-two-chords': 'u1-first-song',
  'smoke-classic-riff': 'u1-riff-035',
  'drunken-sailor': 'u1-boss-shanty',
  'four-chord-anthem': 'u2-pop-anthem',
  'amazing-grace': 'u2-amazing-grace',
  'wonder-campfire': 'u2-oasis',
  'ode-to-joy': 'u3-ode',
  'fifties-doowop': 'u3-doowop',
  'midnight-rising': 'u3-rising',
  greensleeves: 'u3-greensleeves',
  'twelve-bar-blues-a': 'u4-blues-a',
  'blues-boogie-riff': 'u4-blues-riff',
  'garage-rock-riff': 'u4-rock',
  'sunset-indie-barre': 'u4-boss-indie',
  'rising-arpeggio-tab': 'u5-arpeggio',
  'scarborough-fair': 'u5-scarborough',
};

const COLLECTION_GRADIENT: Record<string, string> = {
  starter: 'from-emerald-500/20 to-teal-500/10 border-emerald-400/25',
  campfire: 'from-amber-500/20 to-orange-500/10 border-amber-400/25',
  pop: 'from-violet-500/20 to-fuchsia-500/10 border-violet-400/25',
  folk: 'from-sky-500/20 to-indigo-500/10 border-sky-400/25',
  blues: 'from-blue-500/20 to-cyan-500/10 border-cyan-400/25',
  rock: 'from-rose-500/20 to-red-500/10 border-rose-400/25',
  riffs: 'from-orange-500/20 to-amber-500/10 border-orange-400/25',
  melody: 'from-indigo-500/20 to-violet-500/10 border-indigo-400/25',
};

export function PlayPage() {
  const {
    state,
    navIntent,
    clearNavIntent,
    recordSongResult,
    addCustomSong,
    deleteCustomSong,
    completeLesson,
    updateSettings,
  } = useApp();

  const allSongs = useMemo(
    () => [...SONG_LIBRARY, ...state.customSongs],
    [state.customSongs]
  );

  const [selectedSongId, setSelectedSongId] = useState<string | null>(null);
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [searchText, setSearchText] = useState('');
  const [showBuilder, setShowBuilder] = useState(false);

  // Builder form state
  const [newTitle, setNewTitle] = useState('');
  const [newBpm, setNewBpm] = useState(84);
  const [newChordsText, setNewChordsText] = useState('G, D, Em, C');
  const [builderError, setBuilderError] = useState<string | null>(null);

  useEffect(() => {
    if (!navIntent || navIntent.tab !== 'play' || !navIntent.payload) return;
    if (navIntent.payload.songId) {
      setSelectedSongId(navIntent.payload.songId);
    }
    clearNavIntent();
  }, [navIntent, clearNavIntent]);

  const activeSong = useMemo(
    () => (selectedSongId ? getSongById(selectedSongId, state.customSongs) ?? null : null),
    [selectedSongId, state.customSongs]
  );

  const filteredSongs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allSongs.filter((song) => {
      const catOk =
        collectionFilter === 'all' ||
        (song.collection ?? (song.mode === 'tab' ? 'riffs' : 'pop')) === collectionFilter;
      if (!catOk) return false;
      if (!q) return true;
      return (
        song.title.toLowerCase().includes(q) ||
        song.artist.toLowerCase().includes(q) ||
        song.genre.toLowerCase().includes(q) ||
        song.chordsUsed.some((c) => c.toLowerCase() === q)
      );
    });
  }, [allSongs, collectionFilter, searchText]);

  const handleCreateCustomSong = () => {
    const rawTokens = newChordsText
      .split(/[\s,|\-–]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const invalid: string[] = [];
    const validIds: string[] = [];

    for (const tok of rawTokens) {
      const found = CHORD_LIBRARY.find((c) => c.id.toLowerCase() === tok.toLowerCase());
      if (found) validIds.push(found.id);
      else invalid.push(tok);
    }

    if (invalid.length > 0) {
      setBuilderError(`Unknown chord${invalid.length > 1 ? 's' : ''}: ${invalid.join(', ')}`);
      return;
    }
    if (validIds.length < 2) {
      setBuilderError('Enter at least 2 chords (e.g. G, D, Em, C).');
      return;
    }

    setBuilderError(null);
    const events: SongChordEvent[] = validIds.map((chordId, idx) => ({
      bar: idx,
      beat: 0,
      durationBeats: 4,
      chordId,
      cue: `Bar ${idx + 1}`,
    }));
    const uniqueChords = Array.from(new Set(validIds));
    const song: SongItem = {
      id: `custom-${Date.now()}`,
      title: newTitle.trim() || `${validIds.slice(0, 4).join('–')} Loop`,
      artist: 'Custom Highway Loop',
      genre: 'Custom',
      collection: 'pop',
      difficulty: 2,
      bpm: Math.max(45, Math.min(180, newBpm)),
      timeSignature: '4/4',
      mode: 'chords',
      key: getChordById(uniqueChords[0]).root,
      recommendedStage: 1,
      strumPatternId: 'folk',
      chordsUsed: uniqueChords,
      chordEvents: events,
      description: 'Custom chord progression scrolling live in Flow & Wait modes.',
    };
    addCustomSong(song);
    setShowBuilder(false);
    setNewTitle('');
    setSelectedSongId(song.id);
  };

  if (activeSong) {
    return (
      <ScrollingHighway
        key={activeSong.id}
        song={activeSong}
        backLabel="Songs"
        onBack={() => setSelectedSongId(null)}
        onComplete={(acc, bpm, dur) => {
          recordSongResult(activeSong.id, acc, bpm, dur);
          const lessonId = SONG_LESSON_MAP[activeSong.id];
          if (acc >= 75 && lessonId) {
            completeLesson(lessonId);
          }
        }}
      />
    );
  }

  return (
    <div className="space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white">
            Song Library ({allSongs.length})
          </h1>
          <p className="text-xs text-zinc-400">
            Every song &amp; riff scrolls right → left on the live play highway
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => updateSettings({ easyChordSwaps: !state.settings.easyChordSwaps })}
            className={`btn-3d inline-flex items-center gap-1.5 rounded-xl border-b-2 px-3 py-2 text-xs font-bold ${
              state.settings.easyChordSwaps
                ? 'border-emerald-700 bg-emerald-500/20 text-emerald-300'
                : 'border-zinc-700 bg-white/10 text-zinc-300'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {state.settings.easyChordSwaps ? 'Easy Swaps ON' : 'Full Barres'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowBuilder((v) => !v);
              setBuilderError(null);
            }}
            className="btn-3d inline-flex items-center gap-1.5 rounded-xl border-b-4 border-amber-700 bg-amber-400 px-3.5 py-2 text-xs font-black text-zinc-950 hover:bg-amber-300"
          >
            <Plus className="h-3.5 w-3.5" /> Custom
          </button>
        </div>
      </div>

      {/* Custom Loop Builder */}
      {showBuilder && (
        <section className="glass-card animate-pop-in space-y-3 rounded-3xl p-4">
          <div className="text-sm font-black text-white">Build Any Scrolling Chord Loop</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Title (e.g. Campfire Jam)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
            />
            <input
              type="text"
              placeholder="Chords (e.g. Am, F, C, G)"
              value={newChordsText}
              onChange={(e) => {
                setNewChordsText(e.target.value);
                if (builderError) setBuilderError(null);
              }}
              className="rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
            />
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={45}
                max={180}
                value={newBpm}
                onChange={(e) => setNewBpm(Number(e.target.value))}
                aria-label="Tempo in BPM"
                className="w-20 rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 font-mono text-xs text-white"
              />
              <span className="text-xs text-zinc-400">BPM</span>
              <button
                type="button"
                onClick={handleCreateCustomSong}
                className="btn-3d ml-auto rounded-xl border-b-4 border-emerald-700 bg-emerald-400 px-4 py-2 text-xs font-black text-zinc-950"
              >
                Launch
              </button>
            </div>
          </div>
          {builderError && <p className="text-xs font-bold text-rose-300">{builderError}</p>}
        </section>
      )}

      {/* Search + Collection Filter Pills */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search songs, styles, or chords..."
            className="w-full rounded-2xl border border-white/10 bg-[#131728] py-2.5 pr-4 pl-10 text-xs text-white placeholder:text-zinc-500 focus:border-cyan-400/60 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SONG_COLLECTIONS.map((col) => {
            const label = col.id === 'all' ? `All (${allSongs.length})` : col.label;
            const active = collectionFilter === col.id;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => setCollectionFilter(col.id)}
                className={`btn-3d rounded-xl border-b-2 px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'border-cyan-700 bg-cyan-400 text-zinc-950'
                    : 'border-white/5 bg-white/[0.06] text-zinc-300 hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Vibrant Song Cards Grid */}
      {filteredSongs.length === 0 ? (
        <div className="glass-subtle rounded-2xl p-8 text-center text-sm text-zinc-400">
          No matching songs found — try clearing your search or create a Custom loop!
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filteredSongs.map((song) => {
            const card = state.cards[`song:${song.id}`];
            const isCustom = song.id.startsWith('custom-');
            const grad =
              COLLECTION_GRADIENT[song.collection ?? (song.mode === 'tab' ? 'riffs' : 'pop')] ??
              COLLECTION_GRADIENT.pop;
            const bestAcc = card?.bestAccuracy ?? 0;
            const stars = bestAcc >= 86 ? 3 : bestAcc >= 65 ? 2 : bestAcc > 0 ? 1 : 0;
            const usesBarre = song.chordsUsed.some((id) => hasEasySwap(id));

            return (
              <div
                key={song.id}
                onClick={() => setSelectedSongId(song.id)}
                className={`group relative flex cursor-pointer flex-col justify-between gap-3 rounded-3xl border bg-gradient-to-br p-4 transition hover:-translate-y-0.5 hover:border-white/30 ${grad}`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-black text-white group-hover:text-cyan-200">
                          {song.title}
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[9px] font-black uppercase ${
                            song.mode === 'tab'
                              ? 'bg-cyan-400/25 text-cyan-200'
                              : 'bg-amber-400/25 text-amber-200'
                          }`}
                        >
                          {song.mode === 'tab' ? 'TAB RIFF' : 'CHORDS'}
                        </span>
                      </div>
                      <div className="text-[11px] font-medium text-zinc-300/80">
                        {song.artist} · {song.bpm} BPM · {song.timeSignature}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {isCustom && (
                        <button
                          type="button"
                          aria-label={`Delete ${song.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteCustomSong(song.id);
                          }}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white transition group-hover:bg-emerald-400 group-hover:text-zinc-950">
                        <Play className="h-4 w-4 fill-current" />
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-zinc-200/80">{song.description}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-1">
                    {song.chordsUsed.slice(0, 5).map((cid) => (
                      <span
                        key={cid}
                        className="rounded-lg bg-black/35 px-2 py-0.5 text-[10px] font-black text-zinc-100"
                      >
                        {cid}
                      </span>
                    ))}
                    {usesBarre && state.settings.easyChordSwaps && (
                      <span className="rounded-lg bg-emerald-400/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                        Easy Swap
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {stars > 0 ? (
                      <>
                        {[1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            className={`h-3.5 w-3.5 ${
                              n <= stars ? 'fill-amber-400 text-amber-300' : 'text-white/20'
                            }`}
                          />
                        ))}
                      </>
                    ) : (
                      <span className="font-mono text-[10px] font-bold text-zinc-300/70">
                        Lv.{song.difficulty}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
