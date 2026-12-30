'use client';

import { useState, useMemo } from 'react';
import { Play, Sparkles, Check, ImageDown, Printer } from 'lucide-react';
import {
  ChordQualityId,
  GuitarTuning,
  NotePreference,
  ProgressionSlot,
  findBestCapoForProgression,
  getChordName,
  getChordPitchClasses,
  getGuitarVoicings,
  getNoteName,
  getProgressionDifficulty,
  getRomanNumeral,
  isComplexChordQuality,
  isOpenFriendlyShape,
  simplifyChordQuality,
} from '@/lib/musicTheory';
import {
  ChordSheetExportData,
  buildChordDisplayInfo,
  downloadChordSheetPng,
} from '@/lib/chordSheetExport';

interface ChordOverviewProps {
  slots: ProgressionSlot[];
  keyRoot: number;
  keyMode: 'major' | 'minor';
  bpm: number;
  notePref: NotePreference;
  tuning: GuitarTuning;
  capo: number;
  simplifyMode: boolean;
  activeRoot: number;
  activeQuality: ChordQualityId;
  onToggleSimplify: () => void;
  onApplyCapo: (capo: number) => void;
  onSelectChord: (root: number, quality: ChordQualityId) => void;
  onPrintChordSheet?: (data: ChordSheetExportData) => void;
}

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_KEY_OFFSETS: Array<{ pc: number; x: number }> = [
  { pc: 1, x: 11.5 },
  { pc: 3, x: 28.5 },
  { pc: 6, x: 62.5 },
  { pc: 8, x: 79.5 },
  { pc: 10, x: 96.5 },
];

export function MiniPianoSvg({
  root,
  quality,
  className,
}: {
  root: number;
  quality: ChordQualityId;
  className?: string;
}) {
  const pcs = useMemo(() => new Set(getChordPitchClasses(root, quality)), [root, quality]);
  return (
    <svg
      viewBox="0 0 119 42"
      className={className ?? 'h-[38px] w-full max-w-[119px] select-none'}
      role="img"
      aria-label="Piano chord shape"
    >
      {WHITE_PCS.map((pc, idx) => {
        const active = pcs.has(pc);
        const isRoot = pc === root;
        return (
          <rect
            key={`w-${pc}`}
            x={idx * 17 + 0.5}
            y={0.5}
            width={16}
            height={41}
            rx={1.5}
            fill={active ? (isRoot ? '#e5a13d' : '#5f97de') : '#d9dce3'}
            stroke="#121418"
            strokeWidth={1}
          />
        );
      })}
      {BLACK_KEY_OFFSETS.map(({ pc, x }) => {
        const active = pcs.has(pc);
        const isRoot = pc === root;
        return (
          <rect
            key={`b-${pc}`}
            x={x}
            y={0.5}
            width={11}
            height={25}
            rx={1.2}
            fill={active ? (isRoot ? '#e5a13d' : '#5f97de') : '#1c1f26'}
            stroke="#0e1014"
            strokeWidth={1}
          />
        );
      })}
    </svg>
  );
}

export function MiniGuitarBoxSvg({
  root,
  quality,
  tuning,
  capo,
  label,
  className,
}: {
  root: number;
  quality: ChordQualityId;
  tuning: GuitarTuning;
  capo: number;
  label: string;
  className?: string;
}) {
  const voicing = getGuitarVoicings(root, quality, tuning, capo)[0];
  if (!voicing) {
    return (
      <div className="flex h-[82px] w-[76px] items-center justify-center rounded bg-[#181a1f] text-[10px] text-[#6f7685]">
        No shape
      </div>
    );
  }
  const baseFret = voicing.baseFret;

  return (
    <svg
      viewBox="0 0 80 86"
      className={className ?? 'h-[82px] w-[76px] shrink-0 select-none'}
      role="img"
      aria-label={`Guitar diagram for ${label}`}
    >
      {/* Open / Mute markers */}
      {voicing.frets.map((fret, sIdx) => {
        const x = 14 + sIdx * 10.5;
        if (fret === -1) {
          return (
            <text
              key={`xm-${sIdx}`}
              x={x}
              y={9}
              textAnchor="middle"
              fontSize="7.5"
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
              key={`xo-${sIdx}`}
              cx={x}
              cy={6.5}
              r={2.5}
              fill="none"
              stroke="#a0a6b3"
              strokeWidth="1.2"
            />
          );
        }
        return null;
      })}

      {/* Nut or base fret label */}
      {baseFret === 1 ? (
        <rect x={12} y={13} width={56} height={2.8} rx={0.8} fill="#d7dce4" />
      ) : (
        <>
          <line x1={12} y1={14} x2={68} y2={14} stroke="#4e5563" strokeWidth={1.2} />
          <text
            x={7}
            y={24}
            textAnchor="end"
            fontSize="7.5"
            fontFamily="var(--font-ibm-plex-mono)"
            fill="#a0a6b3"
          >
            {baseFret}
          </text>
        </>
      )}

      {/* Horizontal fret wires */}
      {[1, 2, 3, 4].map((f) => (
        <line
          key={`hf-${f}`}
          x1={14}
          y1={14 + f * 15}
          x2={66.5}
          y2={14 + f * 15}
          stroke="#2f3541"
          strokeWidth={1}
        />
      ))}

      {/* Vertical strings */}
      {[0, 1, 2, 3, 4, 5].map((s) => (
        <line
          key={`vs-${s}`}
          x1={14 + s * 10.5}
          y1={14}
          x2={14 + s * 10.5}
          y2={74}
          stroke="#525866"
          strokeWidth={1.15 - s * 0.08}
        />
      ))}

      {/* Finger dots */}
      {voicing.frets.map((fret, sIdx) => {
        if (fret <= 0) return null;
        const rel = fret - baseFret + 1;
        if (rel < 1 || rel > 4) return null;
        const x = 14 + sIdx * 10.5;
        const y = 14 + rel * 15 - 7.5;
        const pc = (tuning.midi[sIdx] + capo + fret) % 12;
        const isRoot = pc === root;
        return (
          <circle
            key={`fd-${sIdx}`}
            cx={x}
            cy={y}
            r={4.2}
            fill={isRoot ? '#e5a13d' : '#5f97de'}
          />
        );
      })}
    </svg>
  );
}

export default function ChordOverview({
  slots,
  keyRoot,
  keyMode,
  bpm,
  notePref,
  tuning,
  capo,
  simplifyMode,
  activeRoot,
  activeQuality,
  onToggleSimplify,
  onApplyCapo,
  onSelectChord,
  onPrintChordSheet,
}: ChordOverviewProps) {
  const [viewMode, setViewMode] = useState<'unique' | 'sequence'>('unique');
  const [instrumentDisplay, setInstrumentDisplay] = useState<'both' | 'guitar' | 'piano' | 'names'>('both');

  // Compute effective chord list (applying Simplify when enabled)
  const effectiveSlots = useMemo(
    () =>
      slots.map((s) => {
        const effQuality = simplifyMode ? simplifyChordQuality(s.quality) : s.quality;
        return {
          ...s,
          effectiveQuality: effQuality,
          wasSimplified: effQuality !== s.quality,
        };
      }),
    [slots, simplifyMode]
  );

  // Deduplicated overview items preserving order of appearance
  const items = useMemo(() => {
    if (viewMode === 'sequence') {
      return effectiveSlots.map((s, idx) => ({
        key: s.id,
        root: s.root,
        quality: s.effectiveQuality,
        originalQuality: s.quality,
        wasSimplified: s.wasSimplified,
        count: 1,
        badge: `${String(idx + 1).padStart(2, '0')} · ${getRomanNumeral(s.root, s.effectiveQuality, keyRoot, keyMode)}`,
      }));
    }

    const map = new Map<
      string,
      {
        key: string;
        root: number;
        quality: ChordQualityId;
        originalQuality: ChordQualityId;
        wasSimplified: boolean;
        count: number;
        badge: string;
      }
    >();
    for (const s of effectiveSlots) {
      const k = `${s.root}-${s.effectiveQuality}`;
      const existing = map.get(k);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(k, {
          key: k,
          root: s.root,
          quality: s.effectiveQuality,
          originalQuality: s.quality,
          wasSimplified: s.wasSimplified,
          count: 1,
          badge: getRomanNumeral(s.root, s.effectiveQuality, keyRoot, keyMode),
        });
      }
    }
    return Array.from(map.values());
  }, [effectiveSlots, viewMode, keyRoot, keyMode]);

  const complexCount = useMemo(
    () => slots.filter((s) => isComplexChordQuality(s.quality)).length,
    [slots]
  );

  const uniqueChordPairs = useMemo(() => {
    const map = new Map<string, { root: number; quality: ChordQualityId }>();
    for (const s of effectiveSlots) {
      map.set(`${s.root}-${s.effectiveQuality}`, {
        root: s.root,
        quality: s.effectiveQuality,
      });
    }
    return Array.from(map.values());
  }, [effectiveSlots]);

  const capoRec = useMemo(
    () => findBestCapoForProgression(uniqueChordPairs, tuning, notePref),
    [uniqueChordPairs, tuning, notePref]
  );

  const difficulty = useMemo(
    () => getProgressionDifficulty(uniqueChordPairs, capo, tuning),
    [uniqueChordPairs, capo, tuning]
  );

  const keyLabel = `${getNoteName(keyRoot, notePref)} ${keyMode === 'major' ? 'Major' : 'Minor'}`;
  const capoKeyRoot = ((keyRoot - capo) % 12 + 12) % 12;
  const capoKeyLabel = `${getNoteName(capoKeyRoot, notePref)} ${keyMode === 'major' ? 'Major' : 'Minor'}`;

  const buildSheetData = (): ChordSheetExportData => {
    const cards = items.map((item) => {
      const info = buildChordDisplayInfo(
        item.root,
        item.quality,
        item.originalQuality,
        capo,
        instrumentDisplay,
        notePref
      );
      const voicing = getGuitarVoicings(item.root, item.quality, tuning, capo)[0];
      return {
        displayName: info.displayName,
        originalName: info.originalName,
        secondaryLabel: info.secondaryLabel,
        badge: viewMode === 'unique' && item.count > 1 ? `${item.badge} · ×${item.count}` : item.badge,
        isOpenShape: isOpenFriendlyShape(voicing),
        soundingRoot: item.root,
        displayRoot: info.displayRoot,
        quality: item.quality,
        notes: info.notes,
      };
    });

    const sequenceLine = effectiveSlots.map((s) => {
      const info = buildChordDisplayInfo(
        s.root,
        s.effectiveQuality,
        s.quality,
        capo,
        instrumentDisplay,
        notePref
      );
      return info.displayName;
    });

    return {
      title: 'Progression Chord Sheet',
      subtitle: `${slots.length} bars · ${viewMode === 'unique' ? 'Unique voicings' : 'Full chord order'} · ${instrumentDisplay === 'names' ? 'NAMES ONLY' : instrumentDisplay.toUpperCase()} view`,
      keyLabel:
        capo > 0 && instrumentDisplay !== 'piano'
          ? `${keyLabel} → ${capoKeyLabel}`
          : keyLabel,
      bpm,
      capo,
      tuningLabel: tuning.label,
      instrumentMode: instrumentDisplay,
      simplified: simplifyMode,
      sequenceLine,
      cards,
      tuning,
      notePref,
    };
  };

  return (
    <section id="overview" className="mx-auto max-w-[1360px] px-5 pt-10 sm:px-8">
      <div className="rounded-xl border border-[#2a2e37] bg-[#181a1f] p-5 sm:p-6">
        {/* Header Row */}
        <div className="flex flex-col gap-4 border-b border-[#2a2e37] pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className="font-display text-xl font-semibold text-[#f1f2f5]">
                Chord Overview
              </h2>
              <span className="text-xs text-[#6f7685] tabular-nums">
                {uniqueChordPairs.length} unique · {slots.length} total · {keyLabel}
                {capo > 0 && instrumentDisplay !== 'piano' ? ` → plays ${capoKeyLabel} (Capo ${capo})` : ''} · {bpm} BPM
              </span>
            </div>
            <p className="mt-1 text-xs text-[#6f7685]">
              All guitar and piano voicings in your current progression at a glance. Click any card to preview and load it.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Simplify Chords Toggle */}
            <button
              type="button"
              onClick={onToggleSimplify}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                simplifyMode
                  ? 'border-[#e5a13d] bg-[#e5a13d]/15 text-[#e5a13d]'
                  : 'border-[#2a2e37] bg-[#111214] text-[#a0a6b3] hover:border-[#393f4b] hover:text-[#f1f2f5]'
              }`}
              title="Reduce 7ths, suspended, and extended chords to core open triads"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{simplifyMode ? 'Simplified Triads On' : 'Simplify Chords'}</span>
              {!simplifyMode && complexCount > 0 && (
                <span className="font-mono text-[10px] text-[#6f7685] tabular-nums">
                  ({complexCount})
                </span>
              )}
            </button>

            {/* Display Switch: Both / Guitar / Piano / Names Only */}
            <div className="flex items-center rounded-md bg-[#111214] p-0.5">
              {(
                [
                  { id: 'both', label: 'Both' },
                  { id: 'guitar', label: 'Guitar' },
                  { id: 'piano', label: 'Piano' },
                  { id: 'names', label: 'Names Only' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setInstrumentDisplay(opt.id)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    instrumentDisplay === opt.id
                      ? 'bg-[#2a2e37] text-[#e5a13d]'
                      : 'text-[#6f7685] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Unique vs Sequence Filter */}
            <div className="flex items-center rounded-md bg-[#111214] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('unique')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'unique'
                    ? 'bg-[#2a2e37] text-[#f1f2f5]'
                    : 'text-[#6f7685] hover:text-white'
                }`}
              >
                Unique Chords
              </button>
              <button
                type="button"
                onClick={() => setViewMode('sequence')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'sequence'
                    ? 'bg-[#2a2e37] text-[#f1f2f5]'
                    : 'text-[#6f7685] hover:text-white'
                }`}
              >
                Full Order
              </button>
            </div>

            {items.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => downloadChordSheetPng(buildSheetData())}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#111214] px-2.5 text-xs font-medium text-[#a0a6b3] hover:border-[#393f4b] hover:text-[#f1f2f5] whitespace-nowrap shrink-0 cursor-pointer"
                  title="Download high-resolution printable PNG chord sheet"
                >
                  <ImageDown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>PNG</span>
                </button>
                {onPrintChordSheet && (
                  <button
                    type="button"
                    onClick={() => onPrintChordSheet(buildSheetData())}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#111214] px-2.5 text-xs font-medium text-[#a0a6b3] hover:border-[#393f4b] hover:text-[#f1f2f5] whitespace-nowrap shrink-0 cursor-pointer"
                    title="Print or save as PDF chord sheet"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>PDF</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Summary Metrics & Easy Capo Suggestion Row */}
        {slots.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-b border-[#22262e] pb-4 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[#a0a6b3]">
              <span>
                Playability:{' '}
                <strong
                  className={
                    difficulty.level === 'Easy'
                      ? 'font-semibold text-[#49b07e]'
                      : difficulty.level === 'Intermediate'
                        ? 'font-semibold text-[#e5a13d]'
                        : 'font-semibold text-[#8db9f2]'
                  }
                >
                  {difficulty.level}
                </strong>{' '}
                <span className="text-[#6f7685]">({difficulty.detail})</span>
              </span>
              <span className="text-[#393f4b]" aria-hidden="true">·</span>
              <span className="tabular-nums">
                Active Capo:{' '}
                <strong className="font-semibold text-[#f1f2f5]">
                  {capo === 0 ? 'None (Open)' : `Fret ${capo}`}
                </strong>
              </span>
            </div>

            {capoRec && capoRec.capo !== capo && capoRec.openCount > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[#a0a6b3]">
                  Easier open shapes with{' '}
                  <strong className="font-semibold text-[#f1f2f5]">
                    {capoRec.capo === 0 ? 'no capo' : `Capo ${capoRec.capo}`}
                  </strong>
                  <span className="text-[#6f7685]">
                    {' '}
                    ({capoRec.openCount}/{capoRec.totalUnique} open: {capoRec.shapes.slice(0, 4).join(' · ')})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onApplyCapo(capoRec.capo)}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[#393f4b] bg-[#20232a] px-2.5 text-[11px] font-medium text-[#f1f2f5] hover:border-[#e5a13d] hover:text-[#e5a13d] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Check className="h-3 w-3" />
                  <span>{capoRec.capo === 0 ? 'Remove Capo' : `Use Capo ${capoRec.capo}`}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Overview Cards Grid */}
        {items.length === 0 ? (
          <div className="mt-5 flex min-h-[120px] flex-col items-center justify-center rounded-lg border border-dashed border-[#343945] bg-[#121418] px-6 py-8 text-center">
            <p className="text-sm font-medium text-[#f1f2f5]">No chords in your overview yet</p>
            <p className="mt-1 text-xs text-[#6f7685]">
              Build a progression or import an audio track to generate an instant guitar and piano chord sheet.
            </p>
          </div>
        ) : (
          <div
            className={`mt-5 grid ${
              instrumentDisplay === 'names'
                ? 'grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5'
                : 'grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4'
            }`}
          >
            {items.map((item) => {
              const soundingName = getChordName(item.root, item.quality, notePref);
              const originalName = getChordName(item.root, item.originalQuality, notePref);
              const capoShapeRoot = ((item.root - capo) % 12 + 12) % 12;
              const capoShapeName = getChordName(capoShapeRoot, item.quality, notePref);
              const showCapoAsPrimary = capo > 0 && instrumentDisplay !== 'piano';
              const displayName = showCapoAsPrimary ? capoShapeName : soundingName;
              const displayRoot = showCapoAsPrimary ? capoShapeRoot : item.root;
              const notes = getChordPitchClasses(displayRoot, item.quality).map((pc) =>
                getNoteName(pc, notePref)
              );
              const voicing = getGuitarVoicings(item.root, item.quality, tuning, capo)[0];
              const isOpen = isOpenFriendlyShape(voicing);
              const isCurrent =
                item.root === activeRoot && item.quality === activeQuality;

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectChord(item.root, item.quality)}
                  className={`group flex flex-col justify-between rounded-lg border p-4 text-left transition-colors duration-150 cursor-pointer ${
                    isCurrent
                      ? 'border-[#e5a13d] bg-[#e5a13d]/8'
                      : 'border-[#2a2e37] bg-[#121418] hover:border-[#3c4352]'
                  }`}
                >
                  {/* Top metadata line */}
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#6f7685]">
                    <span className="font-mono tabular-nums">
                      {item.badge}
                      {viewMode === 'unique' && item.count > 1 ? ` · ×${item.count}` : ''}
                    </span>
                    <span className={isOpen ? 'text-[#49b07e]' : 'text-[#8a92a1]'}>
                      {isOpen ? 'Open' : 'Barre'}
                    </span>
                  </div>

                  {/* Primary Chord Name (updates with Simplify, Capo shape & Transpose) */}
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span
                        className={`font-display text-2xl font-semibold tracking-tight ${
                          isCurrent ? 'text-[#e5a13d]' : 'text-[#f1f2f5] group-hover:text-[#e5a13d]'
                        }`}
                      >
                        {displayName}
                      </span>
                      {item.wasSimplified && (
                        <span className="font-mono text-[11px] text-[#6f7685] line-through">
                          {showCapoAsPrimary
                            ? getChordName(capoShapeRoot, item.originalQuality, notePref)
                            : originalName}
                        </span>
                      )}
                      {capo > 0 && (
                        <span className="font-mono text-[11px] text-[#98c1f5]">
                          {showCapoAsPrimary ? `sounds ${soundingName}` : `capo ${capoShapeName}`}
                        </span>
                      )}
                    </div>
                    <Play
                      className="h-3.5 w-3.5 text-[#565d6c] transition-colors group-hover:text-[#e5a13d]"
                      aria-hidden="true"
                    />
                  </div>

                  {/* Visual Diagrams: Both / Guitar only / Piano only */}
                  {instrumentDisplay !== 'names' && (
                    <div className="mt-3.5 border-t border-[#22262e] pt-3">
                      {instrumentDisplay === 'both' && (
                        <div className="flex items-center justify-between gap-3">
                          <MiniGuitarBoxSvg
                            root={item.root}
                            quality={item.quality}
                            tuning={tuning}
                            capo={capo}
                            label={displayName}
                          />
                          <div className="flex flex-1 flex-col items-end justify-between gap-2.5">
                            <MiniPianoSvg root={item.root} quality={item.quality} />
                            <span className="font-mono text-[11px] text-[#a0a6b3] tabular-nums">
                              {notes.join(' · ')}
                            </span>
                          </div>
                        </div>
                      )}

                      {instrumentDisplay === 'guitar' && (
                        <div className="flex flex-col items-center gap-2">
                          <MiniGuitarBoxSvg
                            root={item.root}
                            quality={item.quality}
                            tuning={tuning}
                            capo={capo}
                            label={displayName}
                            className="h-[112px] w-[104px] select-none"
                          />
                          <span className="font-mono text-[11px] text-[#a0a6b3] tabular-nums">
                            {notes.join(' · ')}
                          </span>
                        </div>
                      )}

                      {instrumentDisplay === 'piano' && (
                        <div className="flex flex-col gap-2.5">
                          <MiniPianoSvg
                            root={item.root}
                            quality={item.quality}
                            className="h-[58px] w-full select-none"
                          />
                          <span className="font-mono text-[11px] text-[#a0a6b3] tabular-nums">
                            {notes.join(' · ')}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
