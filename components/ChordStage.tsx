'use client';

import { motion } from 'motion/react';
import {
  Play,
  Plus,
  Mic,
  MicOff,
  Music,
  Waves,
  Sparkles,
} from 'lucide-react';
import ChordVolumeControl from './ChordVolumeControl';
import {
  CHORD_QUALITIES,
  ChordQualityId,
  NotePreference,
  QUALITY_MAP,
  getChordName,
  getChordPitchClasses,
  getNoteName,
  getRomanNumeral,
  simplifyChordQuality,
} from '@/lib/musicTheory';
import {
  ARP_PATTERNS,
  ARP_RATES,
  ArpPatternId,
  ArpRateId,
  InstrumentTimbre,
  PlayStyle,
} from '@/lib/audioEngine';

interface ChordStageProps {
  root: number;
  quality: ChordQualityId;
  bass?: number;
  notePref: NotePreference;
  keyRoot: number;
  keyMode: 'major' | 'minor';
  timbre: InstrumentTimbre;
  playStyle: PlayStyle;
  arpPattern: ArpPatternId;
  arpRate: ArpRateId;
  volume: number;
  soundMuted: boolean;
  isManualMode: boolean;
  isMicActive: boolean;
  micLevel: number;
  micError: string | null;
  activePlaybackSource: 'none' | 'progression' | 'audio';
  simplifyMode: boolean;
  originalQuality?: ChordQualityId;
  onSelectRoot: (root: number) => void;
  onSelectQuality: (quality: ChordQualityId) => void;
  onToggleNotePref: () => void;
  onToggleSimplify: () => void;
  onChangeTimbre: (timbre: InstrumentTimbre) => void;
  onChangePlayStyle: (style: PlayStyle) => void;
  onChangeArpPattern: (pattern: ArpPatternId) => void;
  onChangeArpRate: (rate: ArpRateId) => void;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
  onPlayChord: (
    styleOverride?: PlayStyle,
    patternOverride?: ArpPatternId,
    rateOverride?: ArpRateId
  ) => void;
  onAddToProgression: () => void;
  onToggleMic: () => void;
  onClearManual: () => void;
}

const TIMBRES: Array<{ id: InstrumentTimbre; label: string }> = [
  { id: 'piano', label: 'Grand Piano' },
  { id: 'guitar', label: 'Acoustic Guitar' },
  { id: 'epiano', label: 'Electric Keys' },
  { id: 'synth', label: 'Warm Synth' },
];

const STYLES: Array<{ id: PlayStyle; label: string }> = [
  { id: 'strum-down', label: 'Strum' },
  { id: 'block', label: 'Block' },
  { id: 'arpeggio', label: 'Arpeggio' },
];

export default function ChordStage({
  root,
  quality,
  bass,
  notePref,
  keyRoot,
  keyMode,
  timbre,
  playStyle,
  arpPattern,
  arpRate,
  volume,
  soundMuted,
  isManualMode,
  isMicActive,
  micLevel,
  micError,
  activePlaybackSource,
  simplifyMode,
  originalQuality,
  onSelectRoot,
  onSelectQuality,
  onToggleNotePref,
  onToggleSimplify,
  onChangeTimbre,
  onChangePlayStyle,
  onChangeArpPattern,
  onChangeArpRate,
  onChangeVolume,
  onToggleMute,
  onPlayChord,
  onAddToProgression,
  onToggleMic,
  onClearManual,
}: ChordStageProps) {
  const qualityObj = QUALITY_MAP[quality];
  const chordName = getChordName(root, quality, notePref, bass);
  const wasSimplified =
    simplifyMode && originalQuality !== undefined && originalQuality !== quality;
  const originalChordName = wasSimplified
    ? getChordName(root, originalQuality, notePref, bass)
    : null;
  const canSimplifyActive = simplifyChordQuality(quality) !== quality;
  const pitchClasses = getChordPitchClasses(root, quality);
  const noteSpelling = pitchClasses.map((pc) => getNoteName(pc, notePref));
  const roman = getRomanNumeral(root, quality, keyRoot, keyMode);
  const keyLabel = `${getNoteName(keyRoot, notePref)} ${keyMode === 'major' ? 'Major' : 'Minor'}`;

  const sourceHint =
    isMicActive
      ? 'Listening to microphone'
      : activePlaybackSource === 'audio'
        ? 'Synced with imported audio'
        : activePlaybackSource === 'progression'
          ? 'Synced with progression'
          : isManualMode
            ? 'Identified from your played notes'
            : `Degree ${roman} in ${keyLabel}`;

  return (
    <section
      id="explorer"
      className="border-b border-[#2a2e37] bg-[#181a1f]"
    >
      <div className="mx-auto max-w-[1360px] px-5 py-7 sm:px-8 sm:py-8">
        {/* Main Focal Row: Active Chord Readout + Audio Feedback Controls */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-[#a0a6b3]">
              <span>{sourceHint}</span>
              <span aria-hidden="true">·</span>
              <span>{qualityObj.label}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#6f7685]">{qualityObj.description}</span>
              {isManualMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onClearManual}
                    className="font-medium text-[#e5a13d] hover:underline cursor-pointer"
                  >
                    Exit manual detect
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
              <motion.h1
                key={chordName}
                initial={{ opacity: 0.55, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="font-display text-5xl font-semibold tracking-tight text-[#f1f2f5] sm:text-6xl tabular-nums"
              >
                {chordName}
              </motion.h1>

              {originalChordName && (
                <span className="font-mono text-sm text-[#6f7685]">
                  simplified from <span className="line-through">{originalChordName}</span>
                </span>
              )}

              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2 font-mono text-sm text-[#f1f2f5] tabular-nums">
                  {noteSpelling.map((n, idx) => (
                    <span key={`${n}-${idx}`} className="inline-flex items-baseline gap-1">
                      <span className={idx === 0 ? 'font-semibold text-[#e5a13d]' : 'text-[#8db9f2]'}>
                        {n}
                      </span>
                      <span className="text-[11px] text-[#6f7685]">{qualityObj.degrees[idx]}</span>
                      {idx < noteSpelling.length - 1 && (
                        <span className="ml-1 text-[#393f4b]" aria-hidden="true">
                          /
                        </span>
                      )}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-[#6f7685]">
                  {canSimplifyActive && !simplifyMode
                    ? `Click Simplify for easy ${getChordName(root, simplifyChordQuality(quality), notePref)} triad voicing`
                    : 'Click piano keys or guitar frets to identify chords live'}
                </p>
              </div>
            </div>
          </div>

          {/* Right Audio Feedback Action Strip */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onPlayChord()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#f1f2f5] px-5 py-2.5 text-sm font-semibold text-[#111214] transition-transform duration-150 hover:bg-white active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>Play {chordName}</span>
            </button>

            <button
              type="button"
              onClick={onAddToProgression}
              className="inline-flex items-center gap-2 rounded-lg border border-[#393f4b] bg-[#20232a] px-4 py-2.5 text-sm font-medium text-[#f1f2f5] transition-colors duration-150 hover:border-[#e5a13d] hover:text-[#e5a13d] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add to Progression</span>
            </button>

            <button
              type="button"
              onClick={onToggleMic}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                isMicActive
                  ? 'border-[#e5a13d] bg-[#e5a13d]/15 text-[#e5a13d]'
                  : 'border-[#2a2e37] bg-[#14161a] text-[#a0a6b3] hover:border-[#393f4b] hover:text-[#f1f2f5]'
              }`}
              title="Use microphone to detect chords played on an acoustic instrument"
            >
              {isMicActive ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isMicActive ? 'Stop Mic' : 'Mic Detect'}</span>
            </button>
          </div>
        </div>

        {/* Live Microphone Feedback Bar */}
        {isMicActive && (
          <div className="mt-4 flex items-center gap-3 border-t border-[#2a2e37] pt-3 text-xs text-[#a0a6b3]">
            <Waves className="h-3.5 w-3.5 text-[#e5a13d]" aria-hidden="true" />
            <span className="whitespace-nowrap">Input level</span>
            <div className="h-1.5 w-44 overflow-hidden rounded-full bg-[#2a2e37]">
              <div
                className="h-full rounded-full bg-[#e5a13d] transition-transform duration-75 origin-left"
                style={{ transform: `scaleX(${Math.max(0.03, micLevel)})` }}
              />
            </div>
            <span className="text-[#6f7685]">
              Play steady chords near your microphone for live chord readout
            </span>
          </div>
        )}
        {micError && (
          <p className="mt-3 text-xs text-[#e57373]">{micError}</p>
        )}

        {/* Sound & Voicing Toolbar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#2a2e37] pt-5">
          <div className="flex flex-wrap items-center gap-4">
            {/* Timbre selector */}
            <div className="flex items-center gap-1 rounded-lg bg-[#111214] p-1">
              {TIMBRES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeTimbre(t.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    timbre === t.id
                      ? 'bg-[#2a2e37] text-[#f1f2f5]'
                      : 'text-[#6f7685] hover:text-[#f1f2f5]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Playback articulation */}
            <div className="flex items-center gap-1 rounded-lg bg-[#111214] p-1">
              {STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onChangePlayStyle(s.id);
                    onPlayChord(s.id);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    playStyle === s.id
                      ? 'bg-[#2a2e37] text-[#e5a13d]'
                      : 'text-[#6f7685] hover:text-[#f1f2f5]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onToggleSimplify}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                simplifyMode
                  ? 'border-[#e5a13d] bg-[#e5a13d]/15 text-[#e5a13d]'
                  : 'border-[#2a2e37] bg-[#111214] text-[#a0a6b3] hover:border-[#393f4b] hover:text-[#f1f2f5]'
              }`}
              title="Simplify extended, 7th, and suspended chords down to core triads"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{simplifyMode ? 'Simplify On' : 'Simplify'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleNotePref}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#a0a6b3] transition-colors hover:text-[#f1f2f5] whitespace-nowrap shrink-0 cursor-pointer"
              title="Toggle sharp or flat note spelling"
            >
              <Music className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Spelling: {notePref === 'sharp' ? 'Sharps (♯)' : 'Flats (♭)'}</span>
            </button>

            <ChordVolumeControl
              volume={volume}
              muted={soundMuted}
              onChangeVolume={onChangeVolume}
              onToggleMute={onToggleMute}
              label="Chord Sound"
            />
          </div>
        </div>

        {/* Fingerpicking Arpeggiator Pattern & Rate Strip (visible when Arpeggio mode is active) */}
        {playStyle === 'arpeggio' && (
          <div className="mt-4 flex flex-col gap-3 rounded-lg border border-[#2a2e37] bg-[#121418] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-[#8a92a1]">
                Fingerpick Pattern
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {ARP_PATTERNS.map((pat) => {
                  const active = arpPattern === pat.id;
                  return (
                    <button
                      key={pat.id}
                      type="button"
                      onClick={() => {
                        onChangeArpPattern(pat.id);
                        onPlayChord('arpeggio', pat.id, arpRate);
                      }}
                      title={pat.hint}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'border-[#e5a13d] bg-[#e5a13d]/15 text-[#e5a13d]'
                          : 'border-[#2a2e37] bg-[#181a1f] text-[#a0a6b3] hover:border-[#3c4352] hover:text-[#f1f2f5]'
                      }`}
                    >
                      {pat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] text-[#6f7685] hidden xl:inline">
                {ARP_PATTERNS.find((p) => p.id === arpPattern)?.hint}
              </span>
              <div className="flex items-center gap-1 rounded-md bg-[#181a1f] p-0.5 border border-[#2a2e37]">
                <span className="px-2 text-[10.5px] text-[#6f7685]">Feel</span>
                {ARP_RATES.map((rate) => {
                  const active = arpRate === rate.id;
                  return (
                    <button
                      key={rate.id}
                      type="button"
                      onClick={() => {
                        onChangeArpRate(rate.id);
                        onPlayChord('arpeggio', arpPattern, rate.id);
                      }}
                      className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#2a2e37] text-[#e5a13d]'
                          : 'text-[#8a92a1] hover:text-[#f1f2f5]'
                      }`}
                    >
                      {rate.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Root & Chord Quality Selectors */}
        <div className="mt-5 grid gap-4 border-t border-[#2a2e37] pt-5 lg:grid-cols-[auto_1fr] lg:items-start lg:gap-8">
          <div>
            <p className="mb-2 text-xs font-medium text-[#6f7685]">Root Note</p>
            <div className="grid grid-cols-6 gap-1 sm:grid-cols-12 lg:grid-cols-6">
              {Array.from({ length: 12 }, (_, pc) => {
                const label = getNoteName(pc, notePref);
                const active = pc === root && !isManualMode;
                return (
                  <button
                    key={pc}
                    type="button"
                    onClick={() => onSelectRoot(pc)}
                    className={`h-9 min-w-[42px] rounded-md font-display text-sm font-medium transition-colors duration-150 cursor-pointer ${
                      active
                        ? 'bg-[#e5a13d] text-[#111214]'
                        : 'bg-[#111214] text-[#c7ccd6] hover:bg-[#232730] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-[#6f7685]">Chord Quality</p>
            <div className="flex flex-wrap gap-1.5">
              {CHORD_QUALITIES.map((q) => {
                const active = q.id === quality && !isManualMode;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onSelectQuality(q.id)}
                    className={`h-9 rounded-md px-3 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#2a394e] text-[#98c1f5] ring-1 ring-inset ring-[#5f97de]/60'
                        : 'bg-[#111214] text-[#a0a6b3] hover:bg-[#232730] hover:text-[#f1f2f5]'
                    }`}
                  >
                    {q.symbol === '' ? 'Major' : q.symbol}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
