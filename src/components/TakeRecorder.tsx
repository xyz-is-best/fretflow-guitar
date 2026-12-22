import { useEffect, useRef, useState } from 'react';
import { Circle, Square, Play, Trash2 } from 'lucide-react';

/**
 * Lightweight, 100% local self-listen take recorder (max 15s, stored strictly in RAM).
 * Helps acoustic beginners hear string buzz, muted strings, and uneven strums
 * that are hard to notice while focusing on fretting fingers.
 */
export function TakeRecorder() {
  const [supported] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      !!navigator.mediaDevices?.getUserMedia
  );
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  if (!supported) return null;

  const stopRecording = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const startRecording = async () => {
    setErr(null);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      streamRef.current = stream;
      chunksRef.current = [];
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        setAudioUrl(URL.createObjectURL(blob));
      };

      rec.start();
      setSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= 15) {
            stopRecording();
            return 15;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setErr('Allow mic access to record a quick playback check.');
    }
  };

  const clearTake = () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setSeconds(0);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2 text-xs">
      {!recording ? (
        <button
          type="button"
          onClick={() => void startRecording()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 font-semibold text-zinc-100 hover:bg-white/15"
        >
          <Circle className="h-3 w-3 fill-rose-400 text-rose-400" />
          Hear Yourself (15s)
        </button>
      ) : (
        <button
          type="button"
          onClick={stopRecording}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-2.5 py-1.5 font-bold text-white"
        >
          <Square className="h-3 w-3 fill-current" />
          Stop ({15 - seconds}s)
        </button>
      )}

      {audioUrl && !recording && (
        <div className="flex items-center gap-2">
          <audio controls src={audioUrl} className="h-7 max-w-[200px]" />
          <button
            type="button"
            onClick={clearTake}
            aria-label="Discard recording"
            className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {!audioUrl && !recording && !err && (
        <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
          <Play className="h-3 w-3" /> Private in-RAM check for buzz &amp; tone
        </span>
      )}
      {err && <span className="text-[11px] text-rose-300">{err}</span>}
    </div>
  );
}
