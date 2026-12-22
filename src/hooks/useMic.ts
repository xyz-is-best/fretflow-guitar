import { useEffect, useMemo, useState } from 'react';
import type { ChordDefinition } from '../types';
import { audioEngine, type MicSnapshot } from '../audio/audioEngine';
import { useApp } from '../store/appStore';
import { getEffectiveBaseMidis } from '../music/musicTheory';

const EMPTY_SNAPSHOT: MicSnapshot = {
  status: 'idle',
  errorMessage: null,
  rms: 0,
  rmsDb: -96,
  isDucked: false,
  sampleRate: 48000,
  pitch: null,
  chordFrame: null,
};

export function useMic(
  options: {
    enabled?: boolean;
    chordDetection?: boolean;
    pitchDetection?: boolean;
    candidateChords?: ChordDefinition[];
  } = {}
) {
  const { state } = useApp();
  const enabled = options.enabled ?? true;
  const [snapshot, setSnapshot] = useState<MicSnapshot>(() => ({
    ...EMPTY_SNAPSHOT,
    status: audioEngine.status,
    errorMessage: audioEngine.errorMessage,
  }));

  const baseMidis = useMemo(
    () =>
      getEffectiveBaseMidis(
        state.settings.tuningId,
        state.settings.capoFret,
        state.settings.concertPitchHz
      ),
    [state.settings.tuningId, state.settings.capoFret, state.settings.concertPitchHz]
  );

  useEffect(() => {
    if (!enabled) return;
    audioEngine.configure({
      noiseGate: state.settings.noiseGate,
      concertA4: state.settings.concertPitchHz,
      chordDetection: options.chordDetection ?? false,
      pitchDetection: options.pitchDetection ?? !(options.chordDetection ?? false),
      candidateChords: options.candidateChords,
      baseMidis,
    });
  }, [
    enabled,
    state.settings.noiseGate,
    state.settings.concertPitchHz,
    options.chordDetection,
    options.pitchDetection,
    options.candidateChords,
    baseMidis,
  ]);

  useEffect(() => {
    if (!enabled) return;
    const unsubscribe = audioEngine.subscribe((next) => {
      setSnapshot(next);
    });
    return () => {
      unsubscribe();
    };
  }, [enabled]);

  return {
    ...snapshot,
    start: () => audioEngine.start(),
    stop: () => audioEngine.stop(),
    calibrate: () => audioEngine.calibrateNoiseFloor(),
    isSecureOrigin: audioEngine.isSecureOrigin(),
    isSupported: audioEngine.isSupported(),
  };
}
