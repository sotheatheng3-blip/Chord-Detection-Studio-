'use client';

import { useState } from 'react';
import { Play, Trash2, Plus, ArrowUpRight } from 'lucide-react';
import {
  ChordQualityId,
  NotePreference,
  ProgressionSlot,
  getChordName,
  getDiatonicChords,
  getNoteName,
} from '@/lib/musicTheory';

export interface SavedProgression {
  id: string;
  name: string;
  keyRoot: number;
  mode: 'major' | 'minor';
  bpm: number;
  slots: ProgressionSlot[];
  savedAt: string;
}

interface ChordLibraryProps {
  keyRoot: number;
  keyMode: 'major' | 'minor';
  notePref: NotePreference;
  savedProgressions: SavedProgression[];
  onSelectDiatonicChord: (root: number, quality: ChordQualityId) => void;
  onAddDiatonicChord: (root: number, quality: ChordQualityId) => void;
  onLoadSaved: (saved: SavedProgression) => void;
  onDeleteSaved: (id: string) => void;
}

export default function ChordLibrary({
  keyRoot,
  keyMode,
  notePref,
  savedProgressions,
  onSelectDiatonicChord,
  onAddDiatonicChord,
  onLoadSaved,
  onDeleteSaved,
}: ChordLibraryProps) {
  const [useSevenths, setUseSevenths] = useState(false);
  const diatonic = getDiatonicChords(keyRoot, keyMode);
  const keyLabel = `${getNoteName(keyRoot, notePref)} ${keyMode === 'major' ? 'Major' : 'Minor'}`;

  return (
    <section id="library" className="mx-auto max-w-[1360px] px-5 pb-16 sm:px-8">
      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        {/* Diatonic Scale Chords Matrix */}
        <div className="rounded-xl border border-[#2a2e37] bg-[#181a1f] p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#f1f2f5]">
                Diatonic Chords in {keyLabel}
              </h2>
              <p className="mt-0.5 text-xs text-[#6f7685]">
                Click any degree to preview on guitar and piano, or add it to your progression.
              </p>
            </div>
            <div className="flex items-center rounded-md bg-[#111214] p-0.5">
              <button
                type="button"
                onClick={() => setUseSevenths(false)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  !useSevenths ? 'bg-[#2a2e37] text-[#f1f2f5]' : 'text-[#6f7685] hover:text-white'
                }`}
              >
                Triads
              </button>
              <button
                type="button"
                onClick={() => setUseSevenths(true)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  useSevenths ? 'bg-[#2a2e37] text-[#f1f2f5]' : 'text-[#6f7685] hover:text-white'
                }`}
              >
                7ths
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {diatonic.map((d) => {
              const quality = useSevenths ? d.seventhQuality : d.quality;
              const name = getChordName(d.root, quality, notePref);
              return (
                <div
                  key={d.degree}
                  className="group flex flex-col justify-between rounded-lg border border-[#2a2e37] bg-[#121418] p-3 transition-colors hover:border-[#3c4352]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-[#a0a6b3]">{d.roman}</span>
                    <button
                      type="button"
                      onClick={() => onAddDiatonicChord(d.root, quality)}
                      className="text-[#6f7685] hover:text-[#e5a13d] cursor-pointer"
                      aria-label={`Add ${name} to progression`}
                      title={`Add ${name} to progression`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectDiatonicChord(d.root, quality)}
                    className="my-2.5 text-left cursor-pointer"
                  >
                    <span className="block font-display text-xl font-semibold text-[#f1f2f5] group-hover:text-[#e5a13d]">
                      {name}
                    </span>
                    <span className="block text-[11px] text-[#6f7685]">{d.functionLabel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectDiatonicChord(d.root, quality)}
                    className="inline-flex items-center gap-1 text-[11px] text-[#a0a6b3] hover:text-white cursor-pointer"
                  >
                    <Play className="h-2.5 w-2.5 fill-current" />
                    <span>Hear</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Saved Progressions Library */}
        <div className="rounded-xl border border-[#2a2e37] bg-[#181a1f] p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="font-display text-lg font-semibold text-[#f1f2f5]">
              Saved Library
            </h2>
            <p className="mt-0.5 text-xs text-[#6f7685] tabular-nums">
              {savedProgressions.length} saved locally in your browser
            </p>
          </div>

          {savedProgressions.length === 0 ? (
            <div className="flex min-h-[128px] flex-col items-center justify-center rounded-lg border border-dashed border-[#343945] bg-[#121418] px-5 py-6 text-center">
              <p className="text-xs font-medium text-[#a0a6b3]">No saved progressions yet</p>
              <p className="mt-1 text-[11px] text-[#6f7685]">
                Click Save in the Progression Builder to store ideas for later sessions.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {savedProgressions.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#2a2e37] bg-[#121418] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#f1f2f5]">
                      {item.name}
                    </p>
                    <p className="truncate font-mono text-[11px] text-[#6f7685] tabular-nums">
                      {item.slots.map((s) => getChordName(s.root, s.quality, notePref)).join(' · ')}
                      {' · '}
                      {item.bpm} BPM
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoadSaved(item)}
                      className="inline-flex h-8 items-center gap-1 rounded-md bg-[#20232a] px-2.5 text-xs font-medium text-[#f1f2f5] hover:bg-[#2a2e37] cursor-pointer"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5 text-[#e5a13d]" />
                      <span>Load</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSaved(item.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-[#6f7685] hover:bg-[#20232a] hover:text-[#e57373] cursor-pointer"
                      aria-label={`Delete ${item.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
