import { STANDARD_MIDI, midiToFreq, pcToEnharmonic } from '../music/musicTheory';
import { synth } from '../audio/synth';

interface FretboardViewProps {
  frets?: number;
  highlightPcs?: number[]; // scale/chord pitch classes
  rootPc?: number;
  keyHint?: string;
  activeMidi?: number | null; // live detected mic note
  targetPos?: { stringIndex: number; fret: number } | null; // quiz or melody target
  fingerPattern?: Array<{ stringIndex: number; fret: number; finger: number }>; // optional Box 1 finger overlay
  leftHanded?: boolean;
  showNoteNames?: boolean;
  baseMidis?: [number, number, number, number, number, number];
  onNoteClick?: (stringIndex: number, fret: number, midi: number) => void;
  concertA4?: number;
}

const INLAY_FRETS = [3, 5, 7, 9, 12];

export function FretboardView({
  frets = 12,
  highlightPcs = [],
  rootPc,
  keyHint,
  activeMidi = null,
  targetPos = null,
  fingerPattern,
  leftHanded = false,
  showNoteNames = true,
  baseMidis = STANDARD_MIDI,
  onNoteClick,
  concertA4 = 440,
}: FretboardViewProps) {
  const stringLabels = ['e', 'B', 'G', 'D', 'A', 'E']; // top visual row = high e
  const fretCount = frets;
  const width = 790;
  const height = 216;
  const padLeft = 44;
  const padRight = 44; // symmetrical padding fixes left-handed open string circle clipping!
  const padTop = 22;
  const padBottom = 34;
  const boardW = width - padLeft - padRight;
  const boardH = height - padTop - padBottom;
  const fretW = boardW / fretCount;
  const stringH = boardH / 5;

  const highlightSet = new Set(highlightPcs);
  const patternMap = new Map<string, number>();
  if (fingerPattern) {
    for (const p of fingerPattern) {
      if (p.fret >= 0 && p.fret <= fretCount) {
        patternMap.set(`${p.stringIndex}:${p.fret}`, p.finger);
      }
    }
  }

  const handleTap = (stringIndex: number, fret: number) => {
    const midi = baseMidis[stringIndex] + fret;
    synth.playNote(midiToFreq(midi, concertA4), { durationSec: 1.5, volume: 0.55 });
    onNoteClick?.(stringIndex, fret, midi);
  };

  return (
    <div className="w-full overflow-x-auto pb-1">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[620px] select-none"
        role="img"
        aria-label="Interactive guitar fretboard"
      >
        {/* Rosewood neck backdrop */}
        <rect
          x={padLeft}
          y={padTop - 8}
          width={boardW}
          height={boardH + 16}
          rx={8}
          fill="#1b1815"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={1.5}
        />

        {/* Inlay dots */}
        {INLAY_FRETS.filter((f) => f <= fretCount).map((f) => {
          const x = leftHanded
            ? padLeft + (fretCount - f + 0.5) * fretW
            : padLeft + (f - 0.5) * fretW;
          if (f === 12) {
            return (
              <g key={`inlay-${f}`} fill="rgba(255,255,255,0.12)">
                <circle cx={x} cy={padTop + stringH * 1.5} r={5} />
                <circle cx={x} cy={padTop + stringH * 3.5} r={5} />
              </g>
            );
          }
          return (
            <circle
              key={`inlay-${f}`}
              cx={x}
              cy={padTop + boardH / 2}
              r={5}
              fill="rgba(255,255,255,0.12)"
            />
          );
        })}

        {/* Fret wires */}
        {Array.from({ length: fretCount + 1 }).map((_, idx) => {
          const x = padLeft + idx * fretW;
          const isNut = leftHanded ? idx === fretCount : idx === 0;
          return (
            <line
              key={`fw-${idx}`}
              x1={x}
              y1={padTop - 8}
              x2={x}
              y2={padTop + boardH + 8}
              stroke={isNut ? '#e2e8f0' : 'rgba(148,163,184,0.4)'}
              strokeWidth={isNut ? 6 : 2}
            />
          );
        })}

        {/* Fret numbers */}
        {Array.from({ length: fretCount }).map((_, idx) => {
          const f = idx + 1;
          const x = leftHanded
            ? padLeft + (fretCount - f + 0.5) * fretW
            : padLeft + (f - 0.5) * fretW;
          const isMarker = INLAY_FRETS.includes(f);
          return (
            <text
              key={`fn-${f}`}
              x={x}
              y={height - 8}
              fill={isMarker ? '#fbbf24' : 'rgba(148,163,184,0.6)'}
              fontSize={11}
              fontWeight={isMarker ? '700' : '500'}
              textAnchor="middle"
            >
              {f}
            </text>
          );
        })}

        {/* Strings (row 0 = high e, row 5 = low E) */}
        {[5, 4, 3, 2, 1, 0].map((stringIndex, row) => {
          const y = padTop + row * stringH;
          const thickness = 1.2 + row * 0.42;
          const openX = leftHanded ? padLeft + boardW + 23 : padLeft - 23;
          const openMidi = baseMidis[stringIndex];
          const openPc = openMidi % 12;
          return (
            <g key={`row-${stringIndex}`}>
              <line
                x1={padLeft}
                y1={y}
                x2={padLeft + boardW}
                y2={y}
                stroke="rgba(226,232,240,0.52)"
                strokeWidth={thickness}
              />
              {/* Open string tap target (generous hit circle outside nut on both left/right handed!) */}
              <g className="cursor-pointer" onClick={() => handleTap(stringIndex, 0)}>
                <circle
                  cx={openX}
                  cy={y}
                  r={14}
                  fill={
                    activeMidi === openMidi
                      ? '#10b981'
                      : highlightSet.has(openPc)
                      ? 'rgba(245,158,11,0.22)'
                      : 'rgba(255,255,255,0.06)'
                  }
                  stroke={
                    rootPc === openPc && highlightSet.has(openPc)
                      ? '#fbbf24'
                      : 'rgba(255,255,255,0.18)'
                  }
                  strokeWidth={1.5}
                />
                <text
                  x={openX}
                  y={y + 4}
                  fill={activeMidi === openMidi ? '#090b10' : '#e2e8f0'}
                  fontSize={11}
                  fontWeight="700"
                  textAnchor="middle"
                >
                  {stringLabels[row]}
                </text>
              </g>
            </g>
          );
        })}

        {/* Notes & interactive click cells */}
        {[5, 4, 3, 2, 1, 0].map((stringIndex, row) => {
          const y = padTop + row * stringH;
          return Array.from({ length: fretCount }).map((_, idx) => {
            const fret = idx + 1;
            const x = leftHanded
              ? padLeft + (fretCount - fret + 0.5) * fretW
              : padLeft + (fret - 0.5) * fretW;
            const midi = baseMidis[stringIndex] + fret;
            const pc = midi % 12;
            const isHighlighted = highlightSet.has(pc);
            const isRoot = rootPc !== undefined && pc === rootPc && isHighlighted;
            const isActive = activeMidi !== null && midi === activeMidi;
            const isTarget =
              targetPos !== null && targetPos.stringIndex === stringIndex && targetPos.fret === fret;
            const boxFinger = patternMap.get(`${stringIndex}:${fret}`);

            const showBubble = isActive || isTarget || boxFinger !== undefined || isHighlighted;

            return (
              <g
                key={`cell-${stringIndex}-${fret}`}
                className="cursor-pointer"
                onClick={() => handleTap(stringIndex, fret)}
              >
                <rect
                  x={x - fretW / 2}
                  y={y - stringH / 2}
                  width={fretW}
                  height={stringH}
                  fill="transparent"
                />
                {showBubble && (
                  <>
                    {(isActive || isTarget || boxFinger !== undefined) && (
                      <circle
                        cx={x}
                        cy={y}
                        r={15}
                        fill="none"
                        stroke={
                          isActive
                            ? '#34d399'
                            : isTarget
                            ? '#38bdf8'
                            : 'rgba(16,185,129,0.55)'
                        }
                        strokeWidth={isActive || isTarget ? 2.2 : 1.6}
                        opacity={0.9}
                      />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={isActive || isTarget || boxFinger !== undefined ? 12 : isRoot ? 11 : 9.5}
                      fill={
                        isActive
                          ? '#10b981'
                          : isTarget
                          ? '#38bdf8'
                          : boxFinger !== undefined
                          ? isRoot
                            ? '#f59e0b'
                            : '#10b981'
                          : isRoot
                          ? '#f59e0b'
                          : '#334155'
                      }
                      opacity={fingerPattern && boxFinger === undefined && !isActive && !isTarget ? 0.35 : 1}
                      stroke={isRoot && !isActive ? '#fef3c7' : 'rgba(255,255,255,0.2)'}
                      strokeWidth={isRoot ? 1.5 : 1}
                    />
                    {boxFinger !== undefined ? (
                      <text
                        x={x}
                        y={y + 3.5}
                        fill="#090b10"
                        fontSize={10.5}
                        fontWeight="900"
                        textAnchor="middle"
                      >
                        {boxFinger}
                      </text>
                    ) : (
                      showNoteNames && (
                        <text
                          x={x}
                          y={y + 3.5}
                          fill={isActive || isTarget || isRoot ? '#090b10' : '#f1f5f9'}
                          fontSize={9.5}
                          fontWeight="800"
                          textAnchor="middle"
                          opacity={fingerPattern && !isActive && !isTarget ? 0.55 : 1}
                        >
                          {pcToEnharmonic(pc, keyHint)}
                        </text>
                      )
                    )}
                  </>
                )}
              </g>
            );
          });
        })}
      </svg>
    </div>
  );
}
