'use client';

import { Volume2, RotateCcw } from 'lucide-react';
import {
  ChordQualityId,
  NotePreference,
  QUALITY_MAP,
  getIntervalLabel,
  getNoteName,
} from '@/lib/musicTheory';

interface PianoKeyboardProps {
  root: number;
  quality: ChordQualityId;
  notePref: NotePreference;
  activeMidiNotes: number[];
  inversion: number;
  spread: 'close' | 'open';
  isManualMode: boolean;
  onChangeInversion: (inv: number) => void;
  onChangeSpread: (spread: 'close' | 'open') => void;
  onKeyPress: (midi: number) => void;
  onPlayVoicing: () => void;
  onResetManual: () => void;
}

const BLACK_PCS = new Set([1, 3, 6, 8, 10]);

// Computer keyboard mapping starting from C4 (MIDI 60)
const KEY_HINT_BY_MIDI: Record<number, string> = {
  60: 'A',
  61: 'W',
  62: 'S',
  63: 'E',
  64: 'D',
  65: 'F',
  66: 'T',
  67: 'G',
  68: 'Y',
  69: 'H',
  70: 'U',
  71: 'J',
  72: 'K',
  73: 'O',
  74: 'L',
};

// Range C3 (48) through E5 (76) = 17 white keys
const START_MIDI = 48;
const END_MIDI = 76;

export default function PianoKeyboard({
  root,
  quality,
  notePref,
  activeMidiNotes,
  inversion,
  spread,
  isManualMode,
  onChangeInversion,
  onChangeSpread,
  onKeyPress,
  onPlayVoicing,
  onResetManual,
}: PianoKeyboardProps) {
  const maxInversions = QUALITY_MAP[quality].intervals.length;
  const activeSet = new Set(activeMidiNotes);

  const whiteKeys: number[] = [];
  for (let m = START_MIDI; m <= END_MIDI; m++) {
    if (!BLACK_PCS.has(m % 12)) whiteKeys.push(m);
  }

  // Compute black key X percentages aligned precisely between adjacent white keys
  const blackKeys: Array<{ midi: number; leftPercent: number }> = [];
  whiteKeys.forEach((whiteMidi, idx) => {
    const nextMidi = whiteMidi + 1;
    if (nextMidi <= END_MIDI && BLACK_PCS.has(nextMidi % 12)) {
      const pct = ((idx + 1) / whiteKeys.length) * 100;
      blackKeys.push({ midi: nextMidi, leftPercent: pct });
    }
  });

  const inversionLabels = ['Root', '1st', '2nd', '3rd', '4th'];

  return (
    <div className="rounded-xl border border-[#2a2e37] bg-[#181a1f] p-5 sm:p-6">
      {/* Header Toolbar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="font-display text-lg font-semibold text-[#f1f2f5]">
            Piano Keyboard
          </h2>
          <span className="text-xs text-[#6f7685]">
            C3 – E5 · {spread === 'open' ? 'Open drop-2 voicing' : 'Close voicing'} ·{' '}
            {inversion === 0 ? 'Root position' : `${inversionLabels[inversion] ?? `${inversion}th`} inversion`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Inversion buttons */}
          <div className="flex items-center rounded-md bg-[#111214] p-0.5">
            {Array.from({ length: Math.min(maxInversions, 4) }, (_, inv) => (
              <button
                key={inv}
                type="button"
                onClick={() => onChangeInversion(inv)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  inversion === inv && !isManualMode
                    ? 'bg-[#2a2e37] text-[#e5a13d]'
                    : 'text-[#6f7685] hover:text-[#f1f2f5]'
                }`}
              >
                {inversionLabels[inv]}
              </button>
            ))}
          </div>

          {/* Voicing Spread */}
          <div className="flex items-center rounded-md bg-[#111214] p-0.5">
            <button
              type="button"
              onClick={() => onChangeSpread('close')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                spread === 'close'
                  ? 'bg-[#2a2e37] text-[#f1f2f5]'
                  : 'text-[#6f7685] hover:text-[#f1f2f5]'
              }`}
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => onChangeSpread('open')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                spread === 'open'
                  ? 'bg-[#2a2e37] text-[#f1f2f5]'
                  : 'text-[#6f7685] hover:text-[#f1f2f5]'
              }`}
            >
              Open
            </button>
          </div>

          {isManualMode && (
            <button
              type="button"
              onClick={onResetManual}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#111214] px-3 text-xs font-medium text-[#a0a6b3] hover:text-[#f1f2f5] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}

          <button
            type="button"
            onClick={onPlayVoicing}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#393f4b] bg-[#20232a] px-3 text-xs font-medium text-[#f1f2f5] transition-colors hover:border-[#e5a13d] hover:text-[#e5a13d] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Play Keys</span>
          </button>
        </div>
      </div>

      {/* Interactive Keybed */}
      <div className="studio-scroll overflow-x-auto pb-1">
        <div className="relative mx-auto h-[176px] min-w-[700px] select-none rounded-lg bg-[#0c0d10] p-2 pt-2.5 shadow-inner sm:h-[192px]">
          <div className="relative h-full w-full">
            {/* White Keys */}
            <div className="flex h-full w-full gap-[2px]">
              {whiteKeys.map((midi) => {
                const pc = midi % 12;
                const octave = Math.floor(midi / 12) - 1;
                const isActive = activeSet.has(midi);
                const isRoot = pc === root;
                const interval = !isManualMode ? getIntervalLabel(pc, root, quality) : null;
                const hint = KEY_HINT_BY_MIDI[midi];

                return (
                  <button
                    key={midi}
                    type="button"
                    onMouseDown={() => onKeyPress(midi)}
                    aria-label={`Piano key ${getNoteName(pc, notePref)}${octave}`}
                    className={`relative flex h-full flex-1 flex-col items-center justify-end rounded-b-md pb-2.5 transition-transform duration-100 active:translate-y-[2px] cursor-pointer ${
                      isActive
                        ? isRoot && !isManualMode
                          ? 'bg-[#f4cf91] text-[#111214] shadow-[inset_0_-3px_0_#d89128]'
                          : 'bg-[#bfd8f8] text-[#0f1621] shadow-[inset_0_-3px_0_#4d85ce]'
                        : 'bg-gradient-to-b from-[#e9eaee] to-[#dcdde3] text-[#4d5360] hover:from-[#f6f6f9] hover:to-[#e6e7ed] shadow-[inset_0_-3px_0_#b7bcc7]'
                    }`}
                  >
                    {isActive && (
                      <span
                        className={`mb-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-semibold ${
                          isRoot && !isManualMode
                            ? 'bg-[#e5a13d] text-[#111214]'
                            : 'bg-[#457ec7] text-white'
                        }`}
                      >
                        {!isManualMode && interval ? interval : getNoteName(pc, notePref)}
                      </span>
                    )}
                    <span className="font-mono text-[10px] font-medium leading-none">
                      {pc === 0 ? `C${octave}` : getNoteName(pc, notePref)}
                    </span>
                    {hint && (
                      <span className="mt-1 font-mono text-[9px] text-[#7c8391]">
                        {hint}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Black Keys */}
            {blackKeys.map(({ midi, leftPercent }) => {
              const pc = midi % 12;
              const octave = Math.floor(midi / 12) - 1;
              const isActive = activeSet.has(midi);
              const isRoot = pc === root;
              const interval = !isManualMode ? getIntervalLabel(pc, root, quality) : null;
              const hint = KEY_HINT_BY_MIDI[midi];

              return (
                <button
                  key={midi}
                  type="button"
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    onKeyPress(midi);
                  }}
                  aria-label={`Piano key ${getNoteName(pc, notePref)}${octave}`}
                  style={{
                    left: `${leftPercent}%`,
                    width: `${(100 / whiteKeys.length) * 0.62}%`,
                  }}
                  className={`absolute top-0 z-20 flex h-[60%] -translate-x-1/2 flex-col items-center justify-end rounded-b-[5px] pb-2 transition-transform duration-100 active:translate-y-[2px] cursor-pointer ${
                    isActive
                      ? isRoot && !isManualMode
                        ? 'bg-gradient-to-b from-[#e5a13d] to-[#c98423] text-[#111214] shadow-[0_3px_6px_rgba(0,0,0,0.5)]'
                        : 'bg-gradient-to-b from-[#5f97de] to-[#3f75bc] text-white shadow-[0_3px_6px_rgba(0,0,0,0.5)]'
                      : 'bg-gradient-to-b from-[#2b2e36] via-[#1c1e24] to-[#131519] text-[#8d94a3] hover:from-[#353944] hover:to-[#1a1c22] shadow-[0_4px_6px_rgba(0,0,0,0.55),inset_0_-2px_0_#0b0c0e]'
                  }`}
                >
                  {isActive && (
                    <span className="mb-1 font-mono text-[9px] font-semibold">
                      {!isManualMode && interval ? interval : getNoteName(pc, notePref)}
                    </span>
                  )}
                  {hint && !isActive && (
                    <span className="font-mono text-[9px] text-[#687080]">{hint}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer note */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6f7685]">
        <span>
          Keyboard shortcuts: A–L for white keys, W / E / T / Y / U / O for sharps
        </span>
        <span className="tabular-nums">
          {activeMidiNotes.length} {activeMidiNotes.length === 1 ? 'note' : 'notes'} active
        </span>
      </div>
    </div>
  );
}
