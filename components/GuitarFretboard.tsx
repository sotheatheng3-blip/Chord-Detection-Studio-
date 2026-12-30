'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, Volume2 } from 'lucide-react';
import {
  ChordQualityId,
  GUITAR_TUNINGS,
  GuitarTuning,
  GuitarVoicing,
  NotePreference,
  getChordName,
  getChordPitchClasses,
  getIntervalLabel,
  getNoteName,
} from '@/lib/musicTheory';

interface GuitarFretboardProps {
  root: number;
  quality: ChordQualityId;
  notePref: NotePreference;
  tuning: GuitarTuning;
  capo: number;
  voicings: GuitarVoicing[];
  voicingIndex: number;
  activeMidiNotes: number[];
  isManualMode: boolean;
  onChangeTuning: (tuning: GuitarTuning) => void;
  onChangeCapo: (capo: number) => void;
  onChangeVoicingIndex: (idx: number) => void;
  onPluckNote: (midi: number) => void;
  onStrumVoicing: () => void;
}

const TOTAL_FRETS = 12;
const FRET_MARKERS = [3, 5, 7, 9, 12];

export default function GuitarFretboard({
  root,
  quality,
  notePref,
  tuning,
  capo,
  voicings,
  voicingIndex,
  activeMidiNotes,
  isManualMode,
  onChangeTuning,
  onChangeCapo,
  onChangeVoicingIndex,
  onPluckNote,
  onStrumVoicing,
}: GuitarFretboardProps) {
  const [displayMode, setDisplayMode] = useState<'shape' | 'all'>('shape');

  const safeVoicingIndex = voicings.length > 0 ? voicingIndex % voicings.length : 0;
  const activeVoicing = voicings[safeVoicingIndex] ?? null;
  const chordPcs = getChordPitchClasses(root, quality);
  const chordName = getChordName(root, quality, notePref);

  // Display high E on top (index 5) down to low E on bottom (index 0)
  const stringOrder = [5, 4, 3, 2, 1, 0];
  const activeMidiSet = new Set(activeMidiNotes);

  // Compute chord box frets relative to baseFret
  const boxStartFret = activeVoicing ? activeVoicing.baseFret : 1;

  return (
    <div className="rounded-xl border border-[#2a2e37] bg-[#181a1f] p-5 sm:p-6">
      {/* Header Toolbar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="font-display text-lg font-semibold text-[#f1f2f5]">
            Guitar Fretboard
          </h2>
          <span className="text-xs text-[#6f7685]">
            {tuning.label}
            {capo > 0 ? ` · Capo ${capo}` : ''}
            {activeVoicing ? ` · ${activeVoicing.label}` : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Tuning Selector */}
          <label className="flex items-center gap-1.5 text-xs text-[#a0a6b3]">
            <span className="sr-only">Tuning</span>
            <select
              value={tuning.id}
              onChange={(e) => {
                const found = GUITAR_TUNINGS.find((t) => t.id === e.target.value);
                if (found) onChangeTuning(found);
              }}
              className="h-8 rounded-md border border-[#2a2e37] bg-[#111214] px-2.5 text-xs text-[#f1f2f5] focus:border-[#e5a13d] focus:outline-none cursor-pointer"
            >
              {GUITAR_TUNINGS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ({t.labels.join('')})
                </option>
              ))}
            </select>
          </label>

          {/* Capo Selector */}
          <label className="flex items-center gap-1.5 text-xs text-[#a0a6b3]">
            <span className="text-[#6f7685]">Capo</span>
            <select
              value={capo}
              onChange={(e) => onChangeCapo(Number(e.target.value))}
              className="h-8 rounded-md border border-[#2a2e37] bg-[#111214] px-2 font-mono text-xs text-[#f1f2f5] tabular-nums focus:border-[#e5a13d] focus:outline-none cursor-pointer"
            >
              {Array.from({ length: 10 }, (_, c) => (
                <option key={c} value={c}>
                  {c === 0 ? 'None' : `Fret ${c}`}
                </option>
              ))}
            </select>
          </label>

          {/* Mode Toggle */}
          <div className="flex items-center rounded-md bg-[#111214] p-0.5">
            <button
              type="button"
              onClick={() => setDisplayMode('shape')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                displayMode === 'shape'
                  ? 'bg-[#2a2e37] text-[#f1f2f5]'
                  : 'text-[#6f7685] hover:text-[#f1f2f5]'
              }`}
            >
              Chord Shape
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('all')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                displayMode === 'all'
                  ? 'bg-[#2a2e37] text-[#f1f2f5]'
                  : 'text-[#6f7685] hover:text-[#f1f2f5]'
              }`}
            >
              Full Neck
            </button>
          </div>

          {/* Voicing Cycler */}
          {voicings.length > 1 && !isManualMode && (
            <div className="flex items-center gap-1 rounded-md border border-[#2a2e37] bg-[#111214] px-1">
              <button
                type="button"
                onClick={() =>
                  onChangeVoicingIndex((safeVoicingIndex - 1 + voicings.length) % voicings.length)
                }
                className="flex h-7 w-7 items-center justify-center rounded text-[#a0a6b3] hover:text-white cursor-pointer"
                aria-label="Previous guitar voicing"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1 font-mono text-[11px] text-[#a0a6b3] tabular-nums whitespace-nowrap">
                {safeVoicingIndex + 1}/{voicings.length}
              </span>
              <button
                type="button"
                onClick={() => onChangeVoicingIndex((safeVoicingIndex + 1) % voicings.length)}
                className="flex h-7 w-7 items-center justify-center rounded text-[#a0a6b3] hover:text-white cursor-pointer"
                aria-label="Next guitar voicing"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onStrumVoicing}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#393f4b] bg-[#20232a] px-3 text-xs font-medium text-[#f1f2f5] transition-colors hover:border-[#e5a13d] hover:text-[#e5a13d] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Strum</span>
          </button>
        </div>
      </div>

      {/* Main Layout: Compact Chord Box + Full Horizontal Neck */}
      <div className="grid gap-6 lg:grid-cols-[176px_1fr] lg:items-center">
        {/* Classic Vertical Chord Box Diagram */}
        <div className="flex flex-col items-center justify-center rounded-lg bg-[#121418] px-4 py-4">
          <div className="mb-2 flex w-full items-baseline justify-between px-1">
            <span className="font-display text-base font-semibold text-[#f1f2f5]">
              {chordName}
            </span>
            <span className="font-mono text-[11px] text-[#6f7685] tabular-nums">
              {boxStartFret === 1 ? 'Open' : `fr ${boxStartFret}`}
            </span>
          </div>

          {activeVoicing ? (
            <svg
              viewBox="0 0 132 148"
              className="h-[146px] w-[132px] select-none"
              role="img"
              aria-label={`Guitar chord diagram for ${chordName}`}
            >
              {/* Open / Mute indicators */}
              {activeVoicing.frets.map((fret, sIdx) => {
                const x = 16 + sIdx * 20;
                if (fret === -1) {
                  return (
                    <text
                      key={`m-${sIdx}`}
                      x={x}
                      y={14}
                      textAnchor="middle"
                      fontSize="11"
                      fontFamily="var(--font-ibm-plex-mono)"
                      fill="#6f7685"
                    >
                      ×
                    </text>
                  );
                }
                if (fret === 0) {
                  return (
                    <circle
                      key={`o-${sIdx}`}
                      cx={x}
                      cy={10}
                      r={4.2}
                      fill="none"
                      stroke="#a0a6b3"
                      strokeWidth="1.5"
                    />
                  );
                }
                return null;
              })}

              {/* Nut or position marker */}
              {boxStartFret === 1 ? (
                <rect x={14} y={20} width={104} height={4} rx={1} fill="#d7dce4" />
              ) : (
                <line x1={14} y1={22} x2={118} y2={22} stroke="#4e5563" strokeWidth={1.5} />
              )}

              {/* 5 horizontal fret lines */}
              {[1, 2, 3, 4, 5].map((f) => (
                <line
                  key={`hf-${f}`}
                  x1={16}
                  y1={22 + f * 22}
                  x2={116}
                  y2={22 + f * 22}
                  stroke="#323742"
                  strokeWidth={1.2}
                />
              ))}

              {/* 6 vertical string lines */}
              {[0, 1, 2, 3, 4, 5].map((s) => (
                <line
                  key={`vs-${s}`}
                  x1={16 + s * 20}
                  y1={22}
                  x2={16 + s * 20}
                  y2={132}
                  stroke="#525866"
                  strokeWidth={1.8 - s * 0.17}
                />
              ))}

              {/* Active fretted finger dots */}
              {activeVoicing.frets.map((fret, sIdx) => {
                if (fret <= 0) return null;
                const relFret = fret - boxStartFret + 1;
                if (relFret < 1 || relFret > 5) return null;
                const x = 16 + sIdx * 20;
                const y = 22 + relFret * 22 - 11;
                const midi = tuning.midi[sIdx] + capo + fret;
                const pc = midi % 12;
                const isRoot = pc === root;
                return (
                  <g
                    key={`d-${sIdx}`}
                    className="cursor-pointer"
                    onClick={() => onPluckNote(midi)}
                  >
                    <circle
                      cx={x}
                      cy={y}
                      r={7.8}
                      fill={isRoot ? '#e5a13d' : '#5f97de'}
                    />
                    <text
                      x={x}
                      y={y + 3.2}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="600"
                      fontFamily="var(--font-ibm-plex-mono)"
                      fill={isRoot ? '#111214' : '#0f1621'}
                    >
                      {getNoteName(pc, notePref)}
                    </text>
                  </g>
                );
              })}

              {/* String labels along bottom */}
              {tuning.labels.map((lbl, idx) => (
                <text
                  key={`lbl-${idx}`}
                  x={16 + idx * 20}
                  y={145}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontFamily="var(--font-ibm-plex-mono)"
                  fill="#6f7685"
                >
                  {lbl}
                </text>
              ))}
            </svg>
          ) : (
            <div className="flex h-[146px] items-center justify-center text-xs text-[#6f7685]">
              Select a chord shape
            </div>
          )}
        </div>

        {/* Full Interactive Rosewood-Slate Fretboard */}
        <div className="studio-scroll overflow-x-auto pb-1">
          <div className="min-w-[760px] rounded-lg bg-[#1d1917] p-3">
            {/* Fret Numbers Row */}
            <div className="mb-1.5 grid grid-cols-[54px_repeat(12,minmax(0,1fr))] items-center">
              <div className="text-center font-mono text-[10px] text-[#7c746c]">Open</div>
              {Array.from({ length: TOTAL_FRETS }, (_, i) => {
                const fretNum = i + 1;
                const isMarker = FRET_MARKERS.includes(fretNum);
                return (
                  <div
                    key={fretNum}
                    className={`text-center font-mono text-[10px] tabular-nums ${
                      isMarker ? 'font-semibold text-[#c6b9ab]' : 'text-[#6e665e]'
                    }`}
                  >
                    {fretNum}
                  </div>
                );
              })}
            </div>

            {/* Strings Grid */}
            <div className="relative rounded-md bg-gradient-to-b from-[#241e1b] via-[#1f1a17] to-[#26201c] py-1.5">
              {/* Background fret inlay dots */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-[54px_repeat(12,minmax(0,1fr))]">
                <div />
                {Array.from({ length: TOTAL_FRETS }, (_, i) => {
                  const fretNum = i + 1;
                  const isSingle = [3, 5, 7, 9].includes(fretNum);
                  const isDouble = fretNum === 12;
                  return (
                    <div
                      key={`inlay-${fretNum}`}
                      className="flex flex-col items-center justify-center gap-12"
                    >
                      {isSingle && <span className="h-2.5 w-2.5 rounded-full bg-[#3f3630]/80" />}
                      {isDouble && (
                        <>
                          <span className="h-2.5 w-2.5 rounded-full bg-[#3f3630]/80" />
                          <span className="h-2.5 w-2.5 rounded-full bg-[#3f3630]/80" />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {stringOrder.map((sIdx) => {
                const openMidi = tuning.midi[sIdx] + capo;
                const stringLabel = tuning.labels[sIdx];
                const voicedFret = activeVoicing ? activeVoicing.frets[sIdx] : -1;
                // Slightly thicker strings on bass end
                const wireThickness = 1 + (5 - sIdx) * 0.42;

                return (
                  <div
                    key={`str-${sIdx}`}
                    className="relative grid h-9 grid-cols-[54px_repeat(12,minmax(0,1fr))] items-center"
                  >
                    {/* Continuous metallic guitar string line */}
                    <div
                      className="pointer-events-none absolute left-[54px] right-0 top-1/2 -translate-y-1/2 bg-[#8f8983]/60"
                      style={{ height: `${wireThickness}px` }}
                    />

                    {/* Open String / Nut cell */}
                    <div className="relative z-10 flex h-full items-center justify-center border-r-[3px] border-[#d2c8be]">
                      <button
                        type="button"
                        onClick={() => onPluckNote(openMidi)}
                        className="group flex h-7 w-10 items-center justify-center rounded-md transition-transform active:scale-95 cursor-pointer"
                        title={`Play open ${getNoteName(openMidi % 12, notePref)}`}
                      >
                        {(() => {
                          const pc = openMidi % 12;
                          const isManualHit = activeMidiSet.has(openMidi) && isManualMode;
                          const isVoicedOpen =
                            !isManualMode && displayMode === 'shape' && voicedFret === 0;
                          const isChordTone = !isManualMode && displayMode === 'all' && chordPcs.includes(pc);
                          const isRoot = pc === root;
                          const isMuted = !isManualMode && displayMode === 'shape' && voicedFret === -1;

                          if (isManualHit || isVoicedOpen || isChordTone) {
                            return (
                              <span
                                className={`flex h-6 min-w-[26px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-semibold ${
                                  isRoot && !isManualMode
                                    ? 'bg-[#e5a13d] text-[#111214]'
                                    : 'bg-[#5f97de] text-[#0f1621]'
                                }`}
                              >
                                {getNoteName(pc, notePref)}
                              </span>
                            );
                          }
                          if (isMuted) {
                            return (
                              <span className="font-mono text-xs text-[#6e665e] group-hover:text-[#d6cfc7]">
                                ×
                              </span>
                            );
                          }
                          return (
                            <span className="font-mono text-xs text-[#a3998e] group-hover:text-white">
                              {stringLabel}
                            </span>
                          );
                        })()}
                      </button>
                    </div>

                    {/* Frets 1..12 */}
                    {Array.from({ length: TOTAL_FRETS }, (_, fOffset) => {
                      const fretNum = fOffset + 1;
                      const midi = openMidi + fretNum;
                      const pc = midi % 12;
                      const isRoot = pc === root;
                      const interval = getIntervalLabel(pc, root, quality);
                      const isManualHit = isManualMode && activeMidiSet.has(midi);
                      const isShapeHit =
                        !isManualMode && displayMode === 'shape' && voicedFret === fretNum;
                      const isNeckHit =
                        !isManualMode && displayMode === 'all' && chordPcs.includes(pc);
                      const showMarker = isManualHit || isShapeHit || isNeckHit;
                      const isFaintGhost =
                        !isManualMode && displayMode === 'shape' && !isShapeHit && chordPcs.includes(pc);

                      return (
                        <button
                          key={`f-${sIdx}-${fretNum}`}
                          type="button"
                          onClick={() => onPluckNote(midi)}
                          className="group relative z-10 flex h-full w-full items-center justify-center border-r border-[#554c45]/80 transition-colors hover:bg-white/[0.04] cursor-pointer"
                          title={`${getNoteName(pc, notePref)} · Fret ${fretNum}`}
                        >
                          {showMarker ? (
                            <span
                              className={`flex h-6 min-w-[26px] items-center justify-center gap-0.5 rounded-full px-1.5 font-mono text-[10px] font-semibold shadow-sm transition-transform duration-150 group-hover:scale-105 ${
                                isRoot && !isManualMode
                                  ? 'bg-[#e5a13d] text-[#111214]'
                                  : 'bg-[#5f97de] text-[#0f1621]'
                              }`}
                            >
                              <span>{getNoteName(pc, notePref)}</span>
                              {!isManualMode && interval && displayMode === 'shape' && (
                                <span className="opacity-70">{interval}</span>
                              )}
                            </span>
                          ) : isFaintGhost ? (
                            <span className="h-2.5 w-2.5 rounded-full border border-[#5f97de]/45 bg-[#1d1917]/80 transition-transform group-hover:scale-125 group-hover:border-[#e5a13d]" />
                          ) : (
                            <span className="opacity-0 rounded-full bg-[#302b27] px-1.5 py-0.5 font-mono text-[10px] text-[#d6cfc7] transition-opacity group-hover:opacity-100">
                              {getNoteName(pc, notePref)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Concise dual-coded legend */}
      <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[#6f7685]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#e5a13d]" aria-hidden="true" />
          <span>Root (R)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#5f97de]" aria-hidden="true" />
          <span>Chord Tone (3 / 5 / 7 / 9)</span>
        </span>
        <span aria-hidden="true">·</span>
        <span>Click any fret to pluck and detect custom voicings</span>
      </div>
    </div>
  );
}
