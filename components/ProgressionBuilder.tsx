'use client';

import { useState, useRef } from 'react';
import {
  Play,
  Square,
  Repeat,
  Plus,
  Trash2,
  Copy,
  Download,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Save,
  Check,
  Wand2,
  Loader2,
  Clock,
  Sparkles,
} from 'lucide-react';
import {
  ChordQualityId,
  NotePreference,
  PROGRESSION_PRESETS,
  ProgressionSlot,
  getChordName,
  getNoteName,
  getRomanNumeral,
  getSuggestedNextChords,
  isComplexChordQuality,
  parseChordSymbol,
  simplifyChordQuality,
  createSlotId,
} from '@/lib/musicTheory';
import { triggerMidiDownload } from '@/lib/midiExport';

export interface AiSuggestionResponse {
  harmonicSummary: string;
  capoTip: string;
  suggestions: Array<{
    title: string;
    style: string;
    chords: string[];
    whyItWorks: string;
  }>;
}

interface ProgressionBuilderProps {
  slots: ProgressionSlot[];
  activeSlotIndex: number | null;
  isPlaying: boolean;
  loop: boolean;
  metronome: boolean;
  bpm: number;
  keyRoot: number;
  keyMode: 'major' | 'minor';
  notePref: NotePreference;
  currentRoot: number;
  currentQuality: ChordQualityId;
  simplifyMode: boolean;
  onToggleSimplify: () => void;
  onApplySimplifyPermanent: () => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  onToggleMetronome: () => void;
  onChangeBpm: (bpm: number) => void;
  onChangeKey: (root: number, mode: 'major' | 'minor') => void;
  onSelectSlot: (index: number) => void;
  onAddChord: (root: number, quality: ChordQualityId, beats?: number) => void;
  onRemoveSlot: (id: string) => void;
  onDuplicateSlot: (index: number) => void;
  onMoveSlot: (from: number, to: number) => void;
  onUpdateSlotBeats: (id: string, beats: number) => void;
  onTransposeAll: (semitones: number) => void;
  onLoadSlots: (slots: ProgressionSlot[], keyRoot?: number, mode?: 'major' | 'minor', bpm?: number) => void;
  onSaveProgression: (name: string) => void;
  onClearAll: () => void;
  onPreviewChordSequence: (chords: Array<{ root: number; quality: ChordQualityId }>) => void;
}

export default function ProgressionBuilder({
  slots,
  activeSlotIndex,
  isPlaying,
  loop,
  metronome,
  bpm,
  keyRoot,
  keyMode,
  notePref,
  currentRoot,
  currentQuality,
  simplifyMode,
  onToggleSimplify,
  onApplySimplifyPermanent,
  onTogglePlay,
  onStop,
  onToggleLoop,
  onToggleMetronome,
  onChangeBpm,
  onChangeKey,
  onSelectSlot,
  onAddChord,
  onRemoveSlot,
  onDuplicateSlot,
  onMoveSlot,
  onUpdateSlotBeats,
  onTransposeAll,
  onLoadSlots,
  onSaveProgression,
  onClearAll,
  onPreviewChordSequence,
}: ProgressionBuilderProps) {
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [copiedChart, setCopiedChart] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiSuggestionResponse | null>(null);
  const tapTimesRef = useRef<number[]>([]);

  const totalBeats = slots.reduce((s, slot) => s + slot.beats, 0);
  const lastChord =
    slots.length > 0
      ? { root: slots[slots.length - 1].root, quality: slots[slots.length - 1].quality }
      : { root: currentRoot, quality: currentQuality };
  const nextSuggestions = getSuggestedNextChords(lastChord, keyRoot, keyMode);

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const avgMs = sum / (recent.length - 1);
      const computed = Math.round(60000 / avgMs);
      onChangeBpm(Math.max(50, Math.min(200, computed)));
    }
  };

  const hasComplexSlots = slots.some((s) => isComplexChordQuality(s.quality));
  const exportSlots = simplifyMode
    ? slots.map((s) => ({ ...s, quality: simplifyChordQuality(s.quality) }))
    : slots;

  const handleCopyChart = async () => {
    const header = `${getNoteName(keyRoot, notePref)} ${keyMode === 'major' ? 'Major' : 'Minor'} · ${bpm} BPM${simplifyMode ? ' · Simplified' : ''}`;
    const body = exportSlots
      .map((s) => `${getChordName(s.root, s.quality, notePref)}(${s.beats}b)`)
      .join(' | ');
    try {
      await navigator.clipboard.writeText(`${header}\n${body}`);
      setCopiedChart(true);
      setTimeout(() => setCopiedChart(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = saveName.trim();
    if (!trimmed || slots.length === 0) return;
    onSaveProgression(trimmed);
    setSaveName('');
    setSaveOpen(false);
  };

  const handleSuggestWithAi = async () => {
    if (slots.length === 0) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const chords = slots.map((s) => getChordName(s.root, s.quality, notePref));
      const res = await fetch('/api/analyze-progression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyName: getNoteName(keyRoot, notePref),
          mode: keyMode,
          bpm,
          chords,
          context: 'Build creative matching variations and bridge progressions.',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate suggestions.');
      }
      setAiResult(data as AiSuggestionResponse);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach analysis service.');
    } finally {
      setAiLoading(false);
    }
  };

  const applyAiProgression = (chordSymbols: string[]) => {
    const parsed: ProgressionSlot[] = [];
    for (const sym of chordSymbols) {
      const p = parseChordSymbol(sym);
      if (p) {
        parsed.push({
          id: createSlotId(),
          root: p.root,
          quality: p.quality,
          beats: 4,
        });
      }
    }
    if (parsed.length > 0) {
      onLoadSlots(parsed);
    }
  };

  return (
    <section id="progression" className="mx-auto max-w-[1360px] px-5 py-10 sm:px-8">
      <div className="rounded-xl border border-[#2a2e37] bg-[#181a1f] p-5 sm:p-6">
        {/* Title & Key Controls */}
        <div className="flex flex-col gap-4 border-b border-[#2a2e37] pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#f1f2f5]">
              Chord Progression Builder
            </h2>
            <p className="mt-1 text-xs text-[#6f7685] tabular-nums">
              {slots.length} {slots.length === 1 ? 'chord' : 'chords'} · {totalBeats} beats ·{' '}
              {Math.max(1, Math.round(totalBeats / 4))} {totalBeats <= 4 ? 'bar' : 'bars'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Key Selector */}
            <div className="flex items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#111214] px-2.5 py-1 text-xs">
              <span className="text-[#6f7685]">Key</span>
              <select
                value={keyRoot}
                onChange={(e) => onChangeKey(Number(e.target.value), keyMode)}
                className="bg-transparent font-medium text-[#f1f2f5] focus:outline-none cursor-pointer"
                aria-label="Key root"
              >
                {Array.from({ length: 12 }, (_, pc) => (
                  <option key={pc} value={pc} className="bg-[#181a1f]">
                    {getNoteName(pc, notePref)}
                  </option>
                ))}
              </select>
              <select
                value={keyMode}
                onChange={(e) =>
                  onChangeKey(keyRoot, e.target.value === 'minor' ? 'minor' : 'major')
                }
                className="bg-transparent text-[#a0a6b3] focus:outline-none cursor-pointer"
                aria-label="Key mode"
              >
                <option value="major" className="bg-[#181a1f]">Major</option>
                <option value="minor" className="bg-[#181a1f]">Minor</option>
              </select>
            </div>

            {/* Transpose buttons */}
            <div className="flex items-center rounded-md border border-[#2a2e37] bg-[#111214] px-1">
              <span className="px-1.5 text-[11px] text-[#6f7685] inline-flex items-center gap-1">
                <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                Transpose
              </span>
              <button
                type="button"
                onClick={() => onTransposeAll(-1)}
                className="h-7 w-7 rounded text-xs font-mono text-[#a0a6b3] hover:bg-[#20232a] hover:text-white cursor-pointer"
                title="Transpose down 1 semitone"
              >
                −1
              </button>
              <button
                type="button"
                onClick={() => onTransposeAll(1)}
                className="h-7 w-7 rounded text-xs font-mono text-[#a0a6b3] hover:bg-[#20232a] hover:text-white cursor-pointer"
                title="Transpose up 1 semitone"
              >
                +1
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopyChart}
              disabled={slots.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#111214] px-3 text-xs font-medium text-[#a0a6b3] hover:text-[#f1f2f5] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedChart ? (
                <Check className="h-3.5 w-3.5 text-[#49b07e]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedChart ? 'Copied' : 'Copy Chart'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSimplify}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                simplifyMode
                  ? 'border-[#e5a13d] bg-[#e5a13d]/15 text-[#e5a13d]'
                  : 'border-[#2a2e37] bg-[#111214] text-[#a0a6b3] hover:border-[#393f4b] hover:text-[#f1f2f5]'
              }`}
              title="Toggle simplified triad view for this progression"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{simplifyMode ? 'Simplified' : 'Simplify'}</span>
            </button>

            {simplifyMode && hasComplexSlots && (
              <button
                type="button"
                onClick={onApplySimplifyPermanent}
                className="inline-flex h-8 items-center rounded-md border border-[#393f4b] bg-[#20232a] px-2.5 text-xs font-medium text-[#f1f2f5] hover:border-[#e5a13d] hover:text-[#e5a13d] whitespace-nowrap shrink-0 cursor-pointer"
                title="Replace extended chords permanently with their simplified triads"
              >
                Convert to Triads
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                triggerMidiDownload(
                  exportSlots,
                  bpm,
                  `fret-ivory-${getNoteName(keyRoot, 'sharp').replace('#', 's')}-${bpm}bpm.mid`
                )
              }
              disabled={slots.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#111214] px-3 text-xs font-medium text-[#a0a6b3] hover:text-[#f1f2f5] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export MIDI</span>
            </button>

            <button
              type="button"
              onClick={() => setSaveOpen((v) => !v)}
              disabled={slots.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#393f4b] bg-[#20232a] px-3 text-xs font-medium text-[#f1f2f5] hover:border-[#e5a13d] hover:text-[#e5a13d] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save</span>
            </button>
          </div>
        </div>

        {/* Inline Save Form */}
        {saveOpen && (
          <form
            onSubmit={handleSaveSubmit}
            className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-[#111214] p-3"
          >
            <input
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="Name this progression (e.g., Acoustic Verse)"
              className="h-9 flex-1 min-w-[200px] rounded-md border border-[#2a2e37] bg-[#181a1f] px-3 text-xs text-[#f1f2f5] placeholder-[#6f7685] focus:border-[#e5a13d] focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="h-9 rounded-md bg-[#e5a13d] px-4 text-xs font-semibold text-[#111214] hover:bg-[#f0b254] cursor-pointer"
            >
              Save to Library
            </button>
            <button
              type="button"
              onClick={() => setSaveOpen(false)}
              className="h-9 rounded-md px-3 text-xs text-[#a0a6b3] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </form>
        )}

        {/* Transport Deck */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={slots.length === 0}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#e5a13d] px-5 text-sm font-semibold text-[#111214] transition-colors hover:bg-[#f0b254] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPlaying ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Play Progression</span>
                </>
              )}
            </button>

            {isPlaying && (
              <button
                type="button"
                onClick={onStop}
                className="sr-only"
              >
                Reset playback
              </button>
            )}

            <button
              type="button"
              onClick={onToggleLoop}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                loop
                  ? 'border-[#e5a13d]/70 bg-[#e5a13d]/12 text-[#e5a13d]'
                  : 'border-[#2a2e37] bg-[#111214] text-[#a0a6b3] hover:text-[#f1f2f5]'
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
              <span>Loop</span>
            </button>

            <button
              type="button"
              onClick={onToggleMetronome}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                metronome
                  ? 'border-[#5f97de]/70 bg-[#5f97de]/15 text-[#98c1f5]'
                  : 'border-[#2a2e37] bg-[#111214] text-[#a0a6b3] hover:text-[#f1f2f5]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Click</span>
            </button>

            <div className="flex items-center gap-3 rounded-lg bg-[#111214] px-3.5 py-2">
              <span className="text-xs text-[#6f7685]">Tempo</span>
              <input
                type="range"
                min={50}
                max={200}
                value={bpm}
                onChange={(e) => onChangeBpm(Number(e.target.value))}
                className="studio-slider w-24"
                aria-label="Tempo BPM"
              />
              <span className="w-16 font-mono text-xs font-semibold text-[#f1f2f5] tabular-nums">
                {bpm} BPM
              </span>
              <button
                type="button"
                onClick={handleTapTempo}
                className="rounded border border-[#2a2e37] px-2 py-0.5 text-[11px] font-medium text-[#a0a6b3] hover:border-[#393f4b] hover:text-white cursor-pointer"
              >
                Tap
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onAddChord(currentRoot, currentQuality, 4)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#20232a] px-3.5 text-xs font-medium text-[#f1f2f5] hover:bg-[#2a2e37] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-[#e5a13d]" />
              <span>Add {getChordName(currentRoot, currentQuality, notePref)}</span>
            </button>

            <button
              type="button"
              onClick={handleSuggestWithAi}
              disabled={aiLoading || slots.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#393f4b] bg-[#14161a] px-3.5 text-xs font-medium text-[#c5d7f2] transition-colors hover:border-[#5f97de] hover:text-white disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {aiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5 text-[#5f97de]" />
              )}
              <span>{aiLoading ? 'Analyzing...' : 'Suggest Variations'}</span>
            </button>

            {slots.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="h-9 rounded-md px-2.5 text-xs text-[#6f7685] hover:text-[#e57373] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Chord Timeline Strip */}
        <div className="mt-6">
          {slots.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#343945] bg-[#121418] px-6 py-10 text-center">
              <p className="text-sm font-medium text-[#f1f2f5]">Your progression timeline is empty</p>
              <p className="mt-1 text-xs text-[#6f7685]">
                Add the active chord above, load a preset below, or import an audio track to detect one automatically.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {slots.map((slot, idx) => {
                const isActive = activeSlotIndex === idx;
                const effQuality = simplifyMode ? simplifyChordQuality(slot.quality) : slot.quality;
                const wasSimplified = effQuality !== slot.quality;
                const chordName = getChordName(slot.root, effQuality, notePref);
                const originalName = getChordName(slot.root, slot.quality, notePref);
                const roman = getRomanNumeral(slot.root, effQuality, keyRoot, keyMode);

                return (
                  <div
                    key={slot.id}
                    className={`group flex flex-col justify-between rounded-lg border p-3.5 transition-colors duration-150 ${
                      isActive
                        ? 'border-[#e5a13d] bg-[#e5a13d]/10'
                        : 'border-[#2a2e37] bg-[#121418] hover:border-[#3c4352]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#6f7685] tabular-nums">
                        {String(idx + 1).padStart(2, '0')} · {roman}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveSlot(slot.id)}
                        className="text-[#565d6c] opacity-0 transition-opacity hover:text-[#e57373] group-hover:opacity-100 cursor-pointer"
                        aria-label={`Remove ${chordName}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectSlot(idx)}
                      className="my-3 flex flex-wrap items-baseline gap-2 text-left cursor-pointer"
                    >
                      <span
                        className={`font-display text-2xl font-semibold tracking-tight ${
                          isActive ? 'text-[#e5a13d]' : 'text-[#f1f2f5]'
                        }`}
                      >
                        {chordName}
                      </span>
                      {wasSimplified && (
                        <span className="font-mono text-[11px] text-[#6f7685] line-through">
                          {originalName}
                        </span>
                      )}
                    </button>

                    <div className="flex items-center justify-between gap-1 border-t border-[#22262e] pt-2.5">
                      <select
                        value={slot.beats}
                        onChange={(e) => onUpdateSlotBeats(slot.id, Number(e.target.value))}
                        className="bg-transparent font-mono text-[11px] text-[#a0a6b3] tabular-nums focus:outline-none cursor-pointer"
                        aria-label="Beats duration"
                      >
                        <option value={1} className="bg-[#181a1f]">1 beat</option>
                        <option value={2} className="bg-[#181a1f]">2 beats</option>
                        <option value={4} className="bg-[#181a1f]">4 beats</option>
                        <option value={8} className="bg-[#181a1f]">8 beats</option>
                      </select>

                      <div className="flex items-center gap-0.5 text-[#6f7685]">
                        <button
                          type="button"
                          onClick={() => onMoveSlot(idx, idx - 1)}
                          disabled={idx === 0}
                          className="rounded p-1 hover:bg-[#20232a] hover:text-white disabled:opacity-25 cursor-pointer"
                          aria-label="Move chord left"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveSlot(idx, idx + 1)}
                          disabled={idx === slots.length - 1}
                          className="rounded p-1 hover:bg-[#20232a] hover:text-white disabled:opacity-25 cursor-pointer"
                          aria-label="Move chord right"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateSlot(idx)}
                          className="rounded p-1 hover:bg-[#20232a] hover:text-white cursor-pointer"
                          aria-label="Duplicate chord"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Diatonic Next-Chord Suggestions & Presets */}
        <div className="mt-6 grid gap-5 border-t border-[#2a2e37] pt-5 lg:grid-cols-2">
          <div>
            <p className="mb-2.5 text-xs font-medium text-[#6f7685]">
              Suggested next chords after {getChordName(lastChord.root, lastChord.quality, notePref)}
            </p>
            <div className="flex flex-wrap gap-2">
              {nextSuggestions.map((sug, i) => {
                const label = getChordName(sug.root, sug.quality, notePref);
                return (
                  <button
                    key={`${label}-${i}`}
                    type="button"
                    onClick={() => onAddChord(sug.root, sug.quality, 4)}
                    title={sug.reason}
                    className="group inline-flex items-baseline gap-2 rounded-md border border-[#2a2e37] bg-[#121418] px-3 py-2 text-left transition-colors hover:border-[#e5a13d] cursor-pointer"
                  >
                    <span className="font-display text-sm font-semibold text-[#f1f2f5] group-hover:text-[#e5a13d]">
                      + {label}
                    </span>
                    <span className="text-[11px] text-[#6f7685]">{sug.reason}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2.5 text-xs font-medium text-[#6f7685]">Quick-load progressions</p>
            <div className="flex flex-wrap gap-2">
              {PROGRESSION_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onLoadSlots(
                      preset.chords.map((c) => ({
                        id: createSlotId(),
                        root: c.root,
                        quality: c.quality,
                        beats: c.beats,
                      })),
                      preset.keyRoot,
                      preset.mode,
                      preset.bpm
                    )
                  }
                  className="rounded-md bg-[#121418] px-3 py-2 text-left transition-colors hover:bg-[#20232a] cursor-pointer"
                >
                  <span className="block text-xs font-medium text-[#f1f2f5]">{preset.name}</span>
                  <span className="block text-[11px] text-[#6f7685]">{preset.style}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* AI Reharmonization Results */}
        {aiError && (
          <p className="mt-5 border-t border-[#2a2e37] pt-4 text-xs text-[#e57373]">
            {aiError}
          </p>
        )}

        {aiResult && (
          <div className="mt-6 border-t border-[#2a2e37] pt-5">
            <div className="mb-4 flex flex-col gap-1">
              <h3 className="font-display text-base font-semibold text-[#f1f2f5]">
                Suggested Harmonic Variations
              </h3>
              <p className="text-xs text-[#a0a6b3]">
                {aiResult.harmonicSummary} {aiResult.capoTip ? `· ${aiResult.capoTip}` : ''}
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {aiResult.suggestions.map((sug, i) => (
                <div
                  key={`${sug.title}-${i}`}
                  className="flex flex-col justify-between rounded-lg border border-[#2a2e37] bg-[#121418] p-4"
                >
                  <div>
                    <p className="text-xs text-[#6f7685]">{sug.style}</p>
                    <h4 className="mt-0.5 font-display text-base font-semibold text-[#f1f2f5]">
                      {sug.title}
                    </h4>
                    <p className="mt-2.5 font-mono text-sm font-medium text-[#e5a13d]">
                      {sug.chords.join('  ·  ')}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-[#a0a6b3]">
                      {sug.whyItWorks}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2 pt-3 border-t border-[#22262e]">
                    <button
                      type="button"
                      onClick={() => {
                        const seq = sug.chords
                          .map((c) => parseChordSymbol(c))
                          .filter((x): x is NonNullable<typeof x> => x !== null);
                        onPreviewChordSequence(seq);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#20232a] px-3 text-xs font-medium text-[#f1f2f5] hover:bg-[#2a2e37] cursor-pointer"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => applyAiProgression(sug.chords)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#393f4b] px-3 text-xs font-medium text-[#a0a6b3] hover:border-[#e5a13d] hover:text-[#e5a13d] cursor-pointer"
                    >
                      <span>Load into Builder</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
