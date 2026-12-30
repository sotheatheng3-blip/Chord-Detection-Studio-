'use client';

import { Minus, Plus, Volume2, VolumeX } from 'lucide-react';

interface ChordVolumeControlProps {
  volume: number; // 0..1
  muted: boolean;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
  compact?: boolean;
  label?: string;
  showSlider?: boolean;
}

export default function ChordVolumeControl({
  volume,
  muted,
  onChangeVolume,
  onToggleMute,
  compact = false,
  label = 'Chord Sound',
  showSlider = true,
}: ChordVolumeControlProps) {
  const effectivePct = muted ? 0 : Math.round(volume * 100);
  const isSilent = muted || volume <= 0.005;

  const stepVolume = (delta: number) => {
    const base = muted ? 0 : volume;
    const next = Math.max(0, Math.min(1, Math.round((base + delta) * 20) / 20));
    onChangeVolume(next);
  };

  return (
    <div
      className={`inline-flex items-center rounded-md border border-[#2a2e37] bg-[#111214] whitespace-nowrap shrink-0 ${
        compact ? 'h-8 gap-0.5 px-1' : 'h-9 gap-1 px-1.5'
      }`}
      role="group"
      aria-label={`${label} volume control`}
    >
      {/* Sound On / Off Toggle */}
      <button
        type="button"
        onClick={onToggleMute}
        aria-pressed={!isSilent}
        aria-label={isSilent ? `Turn ${label} on` : `Turn ${label} off`}
        title={isSilent ? `Turn ${label} on` : `Turn ${label} off`}
        className={`inline-flex items-center gap-1 rounded px-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          compact ? 'h-6' : 'h-7'
        } ${
          isSilent
            ? 'bg-[#2a2e37]/80 text-[#e57373] hover:text-[#f59a9a]'
            : 'text-[#e5a13d] hover:bg-[#1e2128]'
        }`}
      >
        {isSilent ? (
          <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span className={compact ? 'sr-only xl:not-sr-only' : ''}>
          {isSilent ? 'Off' : 'On'}
        </span>
      </button>

      <span className="h-3.5 w-px bg-[#2a2e37]" aria-hidden="true" />

      {/* Volume Down */}
      <button
        type="button"
        onClick={() => stepVolume(-0.1)}
        disabled={effectivePct <= 0}
        aria-label="Volume down"
        title="Volume down 10%"
        className={`inline-flex items-center justify-center rounded text-[#a0a6b3] hover:bg-[#20232a] hover:text-[#f1f2f5] disabled:opacity-35 cursor-pointer shrink-0 ${
          compact ? 'h-6 w-6' : 'h-7 w-6'
        }`}
      >
        <Minus className="h-3 w-3" aria-hidden="true" />
      </button>

      {showSlider && (
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={effectivePct}
          onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
          aria-label={`${label} volume`}
          className={`studio-slider cursor-pointer ${compact ? 'w-14 sm:w-16' : 'w-16 sm:w-20'}`}
        />
      )}

      {/* Volume Up */}
      <button
        type="button"
        onClick={() => stepVolume(0.1)}
        disabled={effectivePct >= 100}
        aria-label="Volume up"
        title="Volume up 10%"
        className={`inline-flex items-center justify-center rounded text-[#a0a6b3] hover:bg-[#20232a] hover:text-[#f1f2f5] disabled:opacity-35 cursor-pointer shrink-0 ${
          compact ? 'h-6 w-6' : 'h-7 w-6'
        }`}
      >
        <Plus className="h-3 w-3" aria-hidden="true" />
      </button>

      <span className="min-w-[30px] pr-1 text-right font-mono text-[10.5px] text-[#8a92a1] tabular-nums">
        {effectivePct}%
      </span>
    </div>
  );
}
