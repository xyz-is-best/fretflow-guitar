import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import type {
  AppState,
  NavTab,
  PracticeSessionLog,
  Sm2Card,
  SongItem,
  UserSettings,
} from '../types';
import { reviewSm2Card, todayIsoDate } from './sm2';
import { APP_DEFAULTS } from '../config/defaults';

const STORAGE_KEY = 'fretflow_state_v1';

const DEFAULT_SETTINGS: UserSettings = APP_DEFAULTS;

function createDefaultState(): AppState {
  return {
    settings: DEFAULT_SETTINGS,
    cards: {},
    transitions: {},
    sessions: [],
    completedLessons: [],
    xp: 0,
    streakDays: 0,
    lastPracticeDate: null,
    dailyMinutesToday: 0,
    dailyDate: todayIsoDate(),
    customSongs: [],
    calibratedNoiseFloor: 0.009,
  };
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const base = createDefaultState();
    const today = todayIsoDate();
    return {
      ...base,
      ...parsed,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      cards: parsed.cards ?? {},
      transitions: parsed.transitions ?? {},
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons : [],
      customSongs: Array.isArray(parsed.customSongs) ? parsed.customSongs : [],
      dailyDate: today,
      dailyMinutesToday: parsed.dailyDate === today ? parsed.dailyMinutesToday ?? 0 : 0,
    };
  } catch {
    return createDefaultState();
  }
}

export interface NavigationIntent {
  tab: NavTab;
  payload?: Record<string, string>;
  nonce: number;
}

interface AppContextValue {
  state: AppState;
  activeTab: NavTab;
  navIntent: NavigationIntent | null;
  navigate: (tab: NavTab, payload?: Record<string, string>) => void;
  clearNavIntent: () => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  recordChordReview: (chordId: string, accuracyPct: number, durationSec?: number) => void;
  recordTransitionResult: (
    fromId: string,
    toId: string,
    changesPerMin: number,
    accuracyPct: number,
    durationSec?: number
  ) => void;
  recordSongResult: (songId: string, accuracyPct: number, bpm: number, durationSec: number) => void;
  logSession: (entry: {
    activity: string;
    durationSec: number;
    accuracy: number;
    xpEarned?: number;
    bpm?: number;
  }) => void;
  completeLesson: (lessonId: string) => void;
  completeNode: (nodeId: string, stars: number, xpReward: number, label: string, accuracy: number) => void;
  addCustomSong: (song: SongItem) => void;
  deleteCustomSong: (songId: string) => void;
  setCalibratedNoiseFloor: (value: number) => void;
  exportBackupJson: () => string;
  importBackupJson: (json: string) => boolean;
  resetAllProgress: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function computeNextStreak(prevDate: string | null, prevStreak: number, today: string): number {
  if (!prevDate) return 1;
  if (prevDate === today) return Math.max(1, prevStreak);
  const dPrev = new Date(`${prevDate}T00:00:00`);
  const dToday = new Date(`${today}T00:00:00`);
  const diffDays = Math.round((dToday.getTime() - dPrev.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays === 1) return prevStreak + 1;
  return 1;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(() => loadState());
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof window === 'undefined') return 'today';
    const hash = window.location.hash.replace('#', '') as NavTab;
    return ['today', 'tuner', 'chords', 'play', 'lab', 'progress'].includes(hash) ? hash : 'today';
  });
  const [navIntent, setNavIntent] = useState<NavigationIntent | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage full or unavailable
    }
  }, [state]);

  // Sync browser/Android Back button via hash navigation
  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.replace('#', '') as NavTab;
      if (['today', 'tuner', 'chords', 'play', 'lab', 'progress'].includes(hash)) {
        setActiveTab(hash);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((tab: NavTab, payload?: Record<string, string>) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined' && window.location.hash !== `#${tab}`) {
      window.history.pushState(null, '', `#${tab}`);
    }
    if (payload) {
      setNavIntent({ tab, payload, nonce: Date.now() });
    } else {
      setNavIntent(null);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const clearNavIntent = useCallback(() => {
    setNavIntent(null);
  }, []);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const logSession = useCallback(
    (entry: {
      activity: string;
      durationSec: number;
      accuracy: number;
      xpEarned?: number;
      bpm?: number;
    }) => {
      const today = todayIsoDate();
      const xpEarned = entry.xpEarned ?? Math.max(10, Math.round(entry.accuracy * 0.4 + entry.durationSec * 0.25));
      const newLog: PracticeSessionLog = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date: today,
        timestamp: Date.now(),
        durationSec: Math.max(1, Math.round(entry.durationSec)),
        activity: entry.activity,
        accuracy: Math.max(0, Math.min(100, Math.round(entry.accuracy))),
        xpEarned,
        bpm: entry.bpm,
      };
      setState((prev) => {
        const prevMinutes = prev.dailyDate === today ? prev.dailyMinutesToday : 0;
        return {
          ...prev,
          xp: prev.xp + xpEarned,
          streakDays: computeNextStreak(prev.lastPracticeDate, prev.streakDays, today),
          lastPracticeDate: today,
          dailyDate: today,
          dailyMinutesToday: Number((prevMinutes + newLog.durationSec / 60).toFixed(2)),
          sessions: [newLog, ...prev.sessions].slice(0, 120),
        };
      });
    },
    []
  );

  const recordChordReview = useCallback(
    (chordId: string, accuracyPct: number, durationSec = 45) => {
      setState((prev) => {
        const key = `chord:${chordId}`;
        const updated: Sm2Card = reviewSm2Card(prev.cards[key], key, 'chord', accuracyPct);
        return {
          ...prev,
          cards: { ...prev.cards, [key]: updated },
        };
      });
      logSession({
        activity: `Chord: ${chordId}`,
        durationSec: Math.max(10, durationSec),
        accuracy: accuracyPct,
      });
    },
    [logSession]
  );

  const recordTransitionResult = useCallback(
    (fromId: string, toId: string, changesPerMin: number, accuracyPct: number, durationSec = 60) => {
      const key = `${fromId}->${toId}`;
      setState((prev) => {
        const old = prev.transitions[key];
        const attempts = (old?.attempts ?? 0) + 1;
        const avgAccuracy = old
          ? Math.round((old.avgAccuracy * old.attempts + accuracyPct) / attempts)
          : Math.round(accuracyPct);
        const bestChanges = Math.max(old?.bestChangesPerMin ?? 0, changesPerMin);
        const nextCard = reviewSm2Card(
          prev.cards[`trans:${key}`],
          `trans:${key}`,
          'transition',
          accuracyPct
        );
        nextCard.bestOneMinChanges = Math.max(nextCard.bestOneMinChanges ?? 0, bestChanges);
        return {
          ...prev,
          transitions: {
            ...prev.transitions,
            [key]: {
              key,
              fromId,
              toId,
              bestChangesPerMin: bestChanges,
              lastChangesPerMin: changesPerMin,
              avgAccuracy,
              attempts,
              lastPracticed: Date.now(),
            },
          },
          cards: {
            ...prev.cards,
            [`trans:${key}`]: nextCard,
          },
        };
      });
      logSession({
        activity: `Changes: ${fromId} ↔ ${toId} (${changesPerMin}/min)`,
        durationSec: Math.max(10, durationSec),
        accuracy: accuracyPct,
      });
    },
    [logSession]
  );

  const recordSongResult = useCallback(
    (songId: string, accuracyPct: number, bpm: number, durationSec: number) => {
      setState((prev) => {
        const key = `song:${songId}`;
        return {
          ...prev,
          cards: {
            ...prev.cards,
            [key]: reviewSm2Card(prev.cards[key], key, 'song', accuracyPct),
          },
        };
      });
      logSession({
        activity: `Song: ${songId}`,
        durationSec: Math.max(20, durationSec),
        accuracy: accuracyPct,
        bpm,
      });
    },
    [logSession]
  );

  const completeLesson = useCallback((lessonId: string) => {
    setState((prev) =>
      prev.completedLessons.includes(lessonId)
        ? prev
        : { ...prev, completedLessons: [...prev.completedLessons, lessonId] }
    );
  }, []);

  const completeNode = useCallback(
    (nodeId: string, stars: number, xpReward: number, label: string, accuracy: number) => {
      setState((prev) => {
        const prevStars = prev.nodeStars?.[nodeId] ?? 0;
        return {
          ...prev,
          completedLessons: prev.completedLessons.includes(nodeId)
            ? prev.completedLessons
            : [...prev.completedLessons, nodeId],
          nodeStars: {
            ...(prev.nodeStars ?? {}),
            [nodeId]: Math.max(prevStars, Math.max(1, Math.min(3, stars))),
          },
        };
      });
      logSession({
        activity: label,
        durationSec: 120,
        accuracy,
        xpEarned: xpReward,
      });
    },
    [logSession]
  );

  const addCustomSong = useCallback((song: SongItem) => {
    setState((prev) => ({
      ...prev,
      customSongs: [song, ...prev.customSongs.filter((s) => s.id !== song.id)],
    }));
  }, []);

  const deleteCustomSong = useCallback((songId: string) => {
    setState((prev) => ({
      ...prev,
      customSongs: prev.customSongs.filter((s) => s.id !== songId),
    }));
  }, []);

  const setCalibratedNoiseFloor = useCallback((value: number) => {
    setState((prev) => ({
      ...prev,
      calibratedNoiseFloor: value,
      settings: { ...prev.settings, noiseGate: value },
    }));
  }, []);

  const exportBackupJson = useCallback(() => JSON.stringify(state, null, 2), [state]);

  const importBackupJson = useCallback((json: string): boolean => {
    try {
      const parsed = JSON.parse(json) as Partial<AppState>;
      if (!parsed || typeof parsed !== 'object' || !parsed.settings || typeof parsed.settings !== 'object') {
        return false;
      }
      const base = createDefaultState();
      const s = parsed.settings;
      const safeDailyGoal = [5, 10, 15, 20].includes(Number(s.dailyGoalMinutes))
        ? (Number(s.dailyGoalMinutes) as 5 | 10 | 15 | 20)
        : DEFAULT_SETTINGS.dailyGoalMinutes;
      setState({
        ...base,
        ...parsed,
        settings: {
          ...DEFAULT_SETTINGS,
          ...s,
          dailyGoalMinutes: safeDailyGoal,
          handedness: s.handedness === 'left' ? 'left' : 'right',
          capoFret: Math.max(0, Math.min(11, Number(s.capoFret) || 0)),
          noiseGate: Math.max(0.004, Math.min(0.05, Number(s.noiseGate) || DEFAULT_SETTINGS.noiseGate)),
          concertPitchHz: Math.max(430, Math.min(448, Number(s.concertPitchHz) || 440)),
        },
        cards: parsed.cards && typeof parsed.cards === 'object' ? parsed.cards : {},
        transitions:
          parsed.transitions && typeof parsed.transitions === 'object' ? parsed.transitions : {},
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons : [],
        customSongs: Array.isArray(parsed.customSongs) ? parsed.customSongs : [],
        xp: Math.max(0, Number(parsed.xp) || 0),
        streakDays: Math.max(0, Number(parsed.streakDays) || 0),
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  const resetAllProgress = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState(createDefaultState());
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      activeTab,
      navIntent,
      navigate,
      clearNavIntent,
      updateSettings,
      recordChordReview,
      recordTransitionResult,
      recordSongResult,
      logSession,
      completeLesson,
      completeNode,
      addCustomSong,
      deleteCustomSong,
      setCalibratedNoiseFloor,
      exportBackupJson,
      importBackupJson,
      resetAllProgress,
    }),
    [
      state,
      activeTab,
      navIntent,
      navigate,
      clearNavIntent,
      updateSettings,
      recordChordReview,
      recordTransitionResult,
      recordSongResult,
      logSession,
      completeLesson,
      completeNode,
      addCustomSong,
      deleteCustomSong,
      setCalibratedNoiseFloor,
      exportBackupJson,
      importBackupJson,
      resetAllProgress,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
