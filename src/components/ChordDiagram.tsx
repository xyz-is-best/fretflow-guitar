import type { ChordDefinition, ChordNoteStatus } from '../types';
import { STANDARD_MIDI, pcToEnharmonic } from '../music/musicTheory';

interface ChordDiagramProps {
  chord: ChordDefinition;
  size?: 'sm' | 'md' | 'lg';
  leftHanded?: boolean;
  showFingers?: boolean;
  showNoteNames?: boolean;
  anchorStrings?: number[]; // stringIndex 0..5 to highlight with anchor ring
  noteStatuses?: ChordNoteStatus[]; // live mic energy per pitch class
  baseMidis?: [number, number, number, number, number, number];
  onPlayString?: (stringIndex: number, midi: number) => void;
  className?: string;
}

const SIZE_MAP = {
  sm: { w: 124, h: 146, padTop: 30, padBottom: 14, padX: 18, dotR: 8.5, fontSize: 10 },
  md: { w: 182, h: 214, padTop: 42, padBottom: 20, padX: 28, dotR: 12, fontSize: 12 },
  lg: { w: 248, h: 286, padTop: 54, padBottom: 26, padX: 38, dotR: 16, fontSize: 15 },
};

export function ChordDiagram({
  chord,
  size = 'md',
  leftHanded = false,
  showFingers = true,
  showNoteNames = false,
  anchorStrings = [],
  noteStatuses,
  baseMidis = STANDARD_MIDI,
  onPlayString,
  className = '',
}: ChordDiagramProps) {
  const cfg = SIZE_MAP[size];
  const fretCount = 4;
  const gridW = cfg.w - cfg.padX * 2;
  const gridH = cfg.h - cfg.padTop - cfg.padBottom;
  const colStep = gridW / 5;
  const rowStep = gridH / fretCount;

  const xForString = (stringIndex: number) => {
    const visualIdx = leftHanded ? 5 - stringIndex : stringIndex;
    return cfg.padX + visualIdx * colStep;
  };

  const statusByPc = new Map<number, ChordNoteStatus>();
  if (noteStatuses) {
    for (const ns of noteStatuses) {
      statusByPc.set(ns.pc, ns);
    }
  }

  const isNutVisible = chord.baseFret <= 1;

  const getDotColor = (pc: number, isAnchor: boolean) => {
    const live = statusByPc.get(pc);
    if (live) {
      if (live.status === 'strong') return '#10b981'; // emerald-500
      if (live.status === 'weak') return '#f59e0b'; // amber-500
      return '#f43f5e'; // rose-500
    }
    if (isAnchor) return '#38bdf8'; // sky-400
    if (pc === chord.rootPc) return '#f59e0b'; // root highlighted amber
    return '#e2e8f0';
  };

  return (
    <svg
      viewBox={`0 0 ${cfg.w} ${cfg.h}`}
      width={cfg.w}
      height={cfg.h}
      className={`select-none ${className}`}
      role="img"
      aria-label={`${chord.name} chord diagram`}
    >
      {/* Nut or top fret indicator */}
      {isNutVisible ? (
        <rect
          x={cfg.padX - 2}
          y={cfg.padTop - 5}
          width={gridW + 4}
          height={6}
          rx={3}
          fill="#e2e8f0"
        />
      ) : (
        <>
          <line
            x1={cfg.padX}
            y1={cfg.padTop}
            x2={cfg.padX + gridW}
            y2={cfg.padTop}
            stroke="#64748b"
            strokeWidth={2}
          />
          <text
            x={leftHanded ? cfg.padX + gridW + 8 : cfg.padX - 8}
            y={cfg.padTop + rowStep * 0.62}
            fill="#fbbf24"
            fontSize={cfg.fontSize}
            fontWeight="700"
            textAnchor={leftHanded ? 'start' : 'end'}
          >
            {chord.baseFret}fr
          </text>
        </>
      )}

      {/* Horizontal frets */}
      {Array.from({ length: fretCount + 1 }).map((_, f) => (
        <line
          key={`fret-${f}`}
          x1={cfg.padX}
          y1={cfg.padTop + f * rowStep}
          x2={cfg.padX + gridW}
          y2={cfg.padTop + f * rowStep}
          stroke={f === 0 ? '#64748b' : 'rgba(148,163,184,0.32)'}
          strokeWidth={1.5}
        />
      ))}

      {/* Vertical strings (thickness decreases low E -> high e) */}
      {Array.from({ length: 6 }).map((_, s) => {
        const x = xForString(s);
        const thickness = 2.8 - s * 0.32;
        const muted = chord.frets[s] < 0;
        const live = !muted ? statusByPc.get((baseMidis[s] + chord.frets[s]) % 12) : undefined;
        const strokeColor =
          live?.status === 'strong'
            ? '#34d399'
            : live?.status === 'weak'
            ? '#fbbf24'
            : muted
            ? 'rgba(148,163,184,0.22)'
            : 'rgba(203,213,225,0.52)';
        return (
          <line
            key={`str-${s}`}
            x1={x}
            y1={cfg.padTop}
            x2={x}
            y2={cfg.padTop + gridH}
            stroke={strokeColor}
            strokeWidth={thickness}
            className="transition-colors duration-150"
          />
        );
      })}

      {/* Open (O) and Mute (X) markers above nut */}
      {chord.frets.map((fret, s) => {
        const x = xForString(s);
        const y = cfg.padTop - (size === 'sm' ? 14 : 18);
        if (fret === -1) {
          const r = size === 'sm' ? 4 : 5;
          return (
            <g key={`mute-${s}`} stroke="#94a3b8" strokeWidth={1.8} strokeLinecap="round" opacity={0.75}>
              <line x1={x - r} y1={y - r} x2={x + r} y2={y + r} />
              <line x1={x + r} y1={y - r} x2={x - r} y2={y + r} />
            </g>
          );
        }
        if (fret === 0) {
          const pc = baseMidis[s] % 12;
          const live = statusByPc.get(pc);
          const stroke =
            live?.status === 'strong'
              ? '#10b981'
              : live?.status === 'weak'
              ? '#f59e0b'
              : live?.status === 'missing'
              ? '#f43f5e'
              : '#cbd5e1';
          return (
            <circle
              key={`open-${s}`}
              cx={x}
              cy={y}
              r={size === 'sm' ? 4.5 : 6}
              fill={live?.status === 'strong' ? 'rgba(16,185,129,0.22)' : 'none'}
              stroke={stroke}
              strokeWidth={1.9}
              className={onPlayString ? 'cursor-pointer' : undefined}
              onClick={() => onPlayString?.(s, baseMidis[s])}
            />
          );
        }
        return null;
      })}

      {/* Barre bars */}
      {chord.barres?.map((barre, i) => {
        const relFret = barre.fret - (isNutVisible ? 0 : chord.baseFret - 1);
        if (relFret < 1 || relFret > fretCount) return null;
        const y = cfg.padTop + (relFret - 0.5) * rowStep;
        const x1 = xForString(barre.fromString);
        const x2 = xForString(barre.toString);
        const left = Math.min(x1, x2);
        const width = Math.abs(x2 - x1);
        return (
          <rect
            key={`barre-${i}`}
            x={left - cfg.dotR * 0.9}
            y={y - cfg.dotR * 0.72}
            width={width + cfg.dotR * 1.8}
            height={cfg.dotR * 1.44}
            rx={cfg.dotR * 0.72}
            fill="rgba(245,158,11,0.34)"
            stroke="rgba(251,191,36,0.75)"
            strokeWidth={1.5}
          />
        );
      })}

      {/* Finger dots */}
      {chord.frets.map((fret, s) => {
        if (fret <= 0) return null;
        const relFret = fret - (isNutVisible ? 0 : chord.baseFret - 1);
        if (relFret < 1 || relFret > fretCount) return null;

        const x = xForString(s);
        const y = cfg.padTop + (relFret - 0.5) * rowStep;
        const midi = baseMidis[s] + fret;
        const pc = midi % 12;
        const finger = chord.fingers[s];
        const isAnchor = anchorStrings.includes(s);
        const fill = getDotColor(pc, isAnchor);
        const label = showNoteNames
          ? pcToEnharmonic(pc, chord.id)
          : showFingers && finger > 0
          ? `${finger}`
          : '';

        return (
          <g
            key={`dot-${s}`}
            className={onPlayString ? 'cursor-pointer' : undefined}
            onClick={() => onPlayString?.(s, midi)}
          >
            {isAnchor && (
              <circle
                cx={x}
                cy={y}
                r={cfg.dotR + 4.5}
                fill="none"
                stroke="#38bdf8"
                strokeWidth={2}
                strokeDasharray="4 2"
                opacity={0.9}
              />
            )}
            <circle cx={x} cy={y} r={cfg.dotR} fill={fill} className="transition-colors duration-150" />
            {label && (
              <text
                x={x}
                y={y + cfg.fontSize * 0.36}
                fill={fill === '#f43f5e' ? '#fff' : '#090b10'}
                fontSize={showNoteNames ? cfg.fontSize - 1.5 : cfg.fontSize}
                fontWeight="800"
                textAnchor="middle"
              >
                {label}
              </text>
            )}
          </g>
        );
      })}

      {/* String labels at bottom for md/lg */}
      {size !== 'sm' &&
        ['E', 'A', 'D', 'G', 'B', 'e'].map((lbl, s) => (
          <text
            key={`lbl-${s}`}
            x={xForString(s)}
            y={cfg.h - 4}
            fill="rgba(148,163,184,0.65)"
            fontSize={size === 'lg' ? 11 : 9.5}
            fontWeight="600"
            textAnchor="middle"
          >
            {lbl}
          </text>
        ))}
    </svg>
  );
}
