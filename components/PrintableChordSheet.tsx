'use client';

import {
  ChordQualityId,
  GuitarTuning,
  getChordPitchClasses,
  getGuitarVoicings,
} from '@/lib/musicTheory';
import type { ChordSheetExportData } from '@/lib/chordSheetExport';

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_KEY_OFFSETS: Array<{ pc: number; x: number }> = [
  { pc: 1, x: 11.5 },
  { pc: 3, x: 28.5 },
  { pc: 6, x: 62.5 },
  { pc: 8, x: 79.5 },
  { pc: 10, x: 96.5 },
];

function PrintPianoSvg({ root, quality, large }: { root: number; quality: ChordQualityId; large?: boolean }) {
  const pcs = new Set(getChordPitchClasses(root, quality));
  return (
    <svg
      viewBox="0 0 119 42"
      className={large ? 'h-[52px] w-full' : 'h-[36px] w-[112px] shrink-0'}
      aria-label="Piano chord shape"
    >
      {WHITE_PCS.map((pc, idx) => {
        const active = pcs.has(pc);
        const isRoot = pc === root;
        return (
          <rect
            key={`pw-${pc}`}
            x={idx * 17 + 0.5}
            y={0.5}
            width={16}
            height={41}
            rx={1.5}
            fill={active ? (isRoot ? '#e5a13d' : '#5f97de') : '#ffffff'}
            stroke="#1f2937"
            strokeWidth={1}
          />
        );
      })}
      {BLACK_KEY_OFFSETS.map(({ pc, x }) => {
        const active = pcs.has(pc);
        const isRoot = pc === root;
        return (
          <rect
            key={`pb-${pc}`}
            x={x}
            y={0.5}
            width={11}
            height={25}
            rx={1.2}
            fill={active ? (isRoot ? '#c77d14' : '#2563eb') : '#1f2937'}
            stroke="#111827"
            strokeWidth={1}
          />
        );
      })}
    </svg>
  );
}

function PrintGuitarSvg({
  root,
  quality,
  tuning,
  capo,
  large,
}: {
  root: number;
  quality: ChordQualityId;
  tuning: GuitarTuning;
  capo: number;
  large?: boolean;
}) {
  const voicing = getGuitarVoicings(root, quality, tuning, capo)[0];
  if (!voicing) {
    return (
      <div className="flex h-[78px] w-[72px] items-center justify-center rounded border border-gray-200 bg-gray-50 text-[10px] text-gray-500">
        No shape
      </div>
    );
  }
  const baseFret = voicing.baseFret;
  return (
    <svg
      viewBox="0 0 80 86"
      className={large ? 'h-[104px] w-[96px] shrink-0' : 'h-[78px] w-[72px] shrink-0'}
      aria-label="Guitar chord diagram"
    >
      {voicing.frets.map((fret, sIdx) => {
        const x = 14 + sIdx * 10.5;
        if (fret === -1) {
          return (
            <text
              key={`pxm-${sIdx}`}
              x={x}
              y={9}
              textAnchor="middle"
              fontSize="8"
              fontFamily="monospace"
              fill="#6b7280"
            >
              ×
            </text>
          );
        }
        if (fret === 0) {
          return (
            <circle
              key={`pxo-${sIdx}`}
              cx={x}
              cy={6.5}
              r={2.5}
              fill="none"
              stroke="#374151"
              strokeWidth="1.2"
            />
          );
        }
        return null;
      })}
      {baseFret === 1 ? (
        <rect x={12} y={13} width={56} height={2.8} rx={0.6} fill="#111827" />
      ) : (
        <>
          <line x1={12} y1={14} x2={68} y2={14} stroke="#4b5563" strokeWidth={1.2} />
          <text
            x={7}
            y={24}
            textAnchor="end"
            fontSize="8"
            fontFamily="monospace"
            fill="#374151"
          >
            {baseFret}
          </text>
        </>
      )}
      {[1, 2, 3, 4].map((f) => (
        <line
          key={`phf-${f}`}
          x1={14}
          y1={14 + f * 15}
          x2={66.5}
          y2={14 + f * 15}
          stroke="#d1d5db"
          strokeWidth={1}
        />
      ))}
      {[0, 1, 2, 3, 4, 5].map((s) => (
        <line
          key={`pvs-${s}`}
          x1={14 + s * 10.5}
          y1={14}
          x2={14 + s * 10.5}
          y2={74}
          stroke="#6b7280"
          strokeWidth={1.15 - s * 0.08}
        />
      ))}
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
            key={`pfd-${sIdx}`}
            cx={x}
            cy={y}
            r={4.2}
            fill={isRoot ? '#c77d14' : '#2563eb'}
          />
        );
      })}
    </svg>
  );
}

/**
 * Hidden on screen, rendered crisply on white paper when printing / saving as PDF.
 */
export default function PrintableChordSheet({ data }: { data: ChordSheetExportData | null }) {
  if (!data) return null;

  return (
    <div id="printable-chord-sheet" className="hidden bg-white p-8 text-gray-900">
      {/* Accent rule */}
      <div className="mb-3 flex h-1.5 w-16">
        <div className="w-10 bg-gray-900" />
        <div className="w-6 bg-amber-600" />
      </div>

      {/* Header */}
      <div className="flex items-start justify-between border-b border-gray-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">{data.title}</h1>
          <p className="mt-1 text-xs text-gray-600">{data.subtitle}</p>
        </div>
        <div className="text-right font-mono text-xs text-gray-800">
          <p className="font-semibold">
            {data.keyLabel} · {data.bpm} BPM
          </p>
          <p className="mt-0.5 text-gray-500">
            {data.capo > 0 ? `Capo ${data.capo}` : 'No Capo'} · {data.tuningLabel}
            {data.simplified ? ' · Simplified' : ''}
          </p>
        </div>
      </div>

      {/* Sequence barline */}
      {data.sequenceLine.length > 0 && (
        <div className="mt-4 rounded-md border border-gray-200 bg-gray-50 px-4 py-3">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-gray-500">
            Chord Sequence
          </p>
          <p className="mt-1 font-mono text-xs font-semibold leading-relaxed text-gray-900">
            {data.sequenceLine.join('  |  ')}
          </p>
        </div>
      )}

      {/* Chord Cards Grid */}
      <div
        className={`mt-5 grid ${
          data.instrumentMode === 'names' ? 'grid-cols-5 gap-2.5' : 'grid-cols-4 gap-3'
        }`}
      >
        {data.cards.map((card, idx) => (
          <div
            key={`${card.badge}-${card.displayName}-${idx}`}
            className="break-inside-avoid rounded-md border border-gray-300 bg-white p-3"
          >
            <div className="flex items-center justify-between font-mono text-[10px] text-gray-500">
              <span>{card.badge}</span>
              <span className={card.isOpenShape ? 'text-emerald-700' : 'text-gray-500'}>
                {card.isOpenShape ? 'Open' : 'Barre'}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
              <span className="text-xl font-bold text-gray-900">{card.displayName}</span>
              {card.originalName && (
                <span className="font-mono text-[10px] text-gray-400 line-through">
                  {card.originalName}
                </span>
              )}
              {card.secondaryLabel && (
                <span className="font-mono text-[10px] text-blue-700">{card.secondaryLabel}</span>
              )}
            </div>

            {data.instrumentMode !== 'names' && (
              <div className="mt-2 border-t border-gray-100 pt-2">
                {data.instrumentMode === 'both' && (
                  <div className="flex items-center justify-between gap-2">
                    <PrintGuitarSvg
                      root={card.soundingRoot}
                      quality={card.quality}
                      tuning={data.tuning}
                      capo={data.capo}
                    />
                    <div className="flex flex-1 flex-col items-end gap-2">
                      <PrintPianoSvg root={card.soundingRoot} quality={card.quality} />
                      <span className="font-mono text-[10px] text-gray-600">
                        {card.notes.join(' · ')}
                      </span>
                    </div>
                  </div>
                )}

                {data.instrumentMode === 'guitar' && (
                  <div className="flex flex-col items-center gap-1.5">
                    <PrintGuitarSvg
                      root={card.soundingRoot}
                      quality={card.quality}
                      tuning={data.tuning}
                      capo={data.capo}
                      large
                    />
                    <span className="font-mono text-[10px] text-gray-600">
                      {card.notes.join(' · ')}
                    </span>
                  </div>
                )}

                {data.instrumentMode === 'piano' && (
                  <div className="flex flex-col gap-1.5">
                    <PrintPianoSvg root={card.soundingRoot} quality={card.quality} large />
                    <span className="font-mono text-[10px] text-gray-600">
                      {card.notes.join(' · ')}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Footer */}
      <div className="mt-6 flex items-center justify-between border-t border-gray-200 pt-3 font-mono text-[10px] text-gray-400">
        <span>Fret &amp; Ivory · Printable Chord Sheet</span>
        <span>
          {data.cards.length} chords · {new Date().toLocaleDateString()}
        </span>
      </div>
    </div>
  );
}
