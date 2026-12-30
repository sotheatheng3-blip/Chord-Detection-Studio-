'use client';

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Upload,
  Play,
  Pause,
  Loader2,
  ArrowUpRight,
  Wand2,
  FileAudio,
  Sparkles,
  Copy,
  Check,
  Download,
  Guitar,
  Mic,
  Square,
  Link2,
  Plus,
  X,
  Trash2,
  Scissors,
  Merge,
  RotateCcw,
  ImageDown,
  Printer,
  Pencil,
  Youtube,
  ChevronLeft,
  ChevronRight,
  ArrowLeftToLine,
} from 'lucide-react';
import {
  AnalyzedChordSegment,
  AudioAnalysisResult,
  DEMO_TRACKS,
  DemoTrackSpec,
  analyzeAudioBuffer,
  buildAnalysisResultFromChords,
  formatTime,
  matchChordToChroma,
  renderDemoTrackBuffer,
} from '@/lib/audioAnalyzer';
import {
  YouTubeChordAnalysisResponse,
  extractYouTubeVideoId,
} from '@/lib/youtube';
import YouTubeSyncPlayer from './YouTubeSyncPlayer';
import ChordVolumeControl from './ChordVolumeControl';
import {
  CHORD_QUALITIES,
  ChordQualityId,
  GUITAR_TUNINGS,
  GuitarTuning,
  NotePreference,
  ProgressionSlot,
  createSlotId,
  findBestCapoForProgression,
  getChordName,
  getChordPitchClasses,
  getGuitarVoicings,
  getNoteName,
  getPianoChordMidi,
  getProgressionDifficulty,
  getRomanNumeral,
  isOpenFriendlyShape,
  parseChordSymbol,
  simplifyChordQuality,
} from '@/lib/musicTheory';
import { audioEngine } from '@/lib/audioEngine';
import { triggerMidiDownload } from '@/lib/midiExport';
import { MiniGuitarBoxSvg, MiniPianoSvg } from './ChordOverview';
import GuitarFretboard from './GuitarFretboard';
import type { AiSuggestionResponse } from './ProgressionBuilder';
import {
  ChordSheetExportData,
  buildChordDisplayInfo,
  downloadChordSheetPng,
} from '@/lib/chordSheetExport';

interface AudioImporterProps {
  notePref: NotePreference;
  simplifyMode: boolean;
  tuning: GuitarTuning;
  capo: number;
  onChangeTuning: (tuning: GuitarTuning) => void;
  onChangeCapo: (capo: number) => void;
  onToggleSimplify: () => void;
  onSyncChord: (root: number, quality: ChordQualityId, active: boolean) => void;
  onPluckGuitarNote: (midi: number) => void;
  onSendToBuilder: (
    slots: ProgressionSlot[],
    keyRoot: number,
    keyMode: 'major' | 'minor',
    bpm: number
  ) => void;
  onPreviewChordSequence: (chords: Array<{ root: number; quality: ChordQualityId }>) => void;
  isActive?: boolean;
  onPrintChordSheet?: (data: ChordSheetExportData) => void;
  volume: number;
  soundMuted: boolean;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
}

type ImportSourceTab = 'files' | 'record' | 'url' | 'youtube' | 'demo';

interface YouTubeTrackMeta {
  videoId: string;
  title: string;
  author: string;
  summary: string;
  sourceLabel: string;
  suggestedCapo: number;
}

interface ImportedTrackEntry {
  id: string;
  source: 'file' | 'mic' | 'url' | 'youtube' | 'demo';
  result: AudioAnalysisResult;
  originalSegments: AnalyzedChordSegment[];
  hasEdits: boolean;
  transpose: number;
  youtube?: YouTubeTrackMeta;
}

const ACCEPTED_AUDIO_EXTENSIONS =
  'audio/*,video/mp4,video/webm,.mp3,.wav,.m4a,.aac,.ogg,.flac,.webm,.opus,.aiff,.aif,.mp4,.mov';

export default function AudioImporter({
  notePref,
  simplifyMode,
  tuning,
  capo,
  onChangeTuning,
  onChangeCapo,
  onToggleSimplify,
  onSyncChord,
  onPluckGuitarNote,
  onSendToBuilder,
  onPreviewChordSequence,
  isActive = true,
  onPrintChordSheet,
  volume,
  soundMuted,
  onChangeVolume,
  onToggleMute,
}: AudioImporterProps) {
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisLabel, setAnalysisLabel] = useState('Decoding audio...');
  const [error, setError] = useState<string | null>(null);

  // Multi-track imported library
  const [tracks, setTracks] = useState<ImportedTrackEntry[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [importPanelOpen, setImportPanelOpen] = useState(true);
  const [importTab, setImportTab] = useState<ImportSourceTab>('files');

  // Direct Audio URL & YouTube import state
  const [audioUrl, setAudioUrl] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [showYouTubeVideo, setShowYouTubeVideo] = useState(true);
  const [ytVideoPlaying, setYtVideoPlaying] = useState(false);
  const [ytSeekRequest, setYtSeekRequest] = useState<{ timeSec: number; nonce: number } | null>(null);
  const [chimeWithVideo, setChimeWithVideo] = useState(false);

  // Microphone recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [recordingLevel, setRecordingLevel] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [liveChroma, setLiveChroma] = useState<number[]>(new Array(12).fill(0));
  const [liveDetected, setLiveDetected] = useState<{
    root: number;
    quality: ChordQualityId;
    confidence: number;
  } | null>(null);
  const [activeSegIdx, setActiveSegIdx] = useState<number>(-1);

  // Full Chord Overview & Fretboard option state inside Audio Import
  const [overviewMode, setOverviewMode] = useState<'unique' | 'sequence'>('unique');
  const [overviewInstrument, setOverviewInstrument] = useState<'both' | 'guitar' | 'piano' | 'names'>('both');
  const [showFretboard, setShowFretboard] = useState(false);
  const [fretboardVoicingIdx, setFretboardVoicingIdx] = useState(0);
  const [copiedChart, setCopiedChart] = useState(false);

  // Waveform & chord timeline scroll/zoom state
  const [autoScroll, setAutoScroll] = useState(true);
  const [timelineZoom, setTimelineZoom] = useState<number>(2);
  const [timelineViewportW, setTimelineViewportW] = useState<number>(720);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuggestions, setAiSuggestions] = useState<AiSuggestionResponse | null>(null);

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) ?? tracks[0] ?? null,
    [tracks, activeTrackId]
  );
  const result = activeTrack?.result ?? null;
  const transpose = activeTrack?.transpose ?? 0;

  const setTranspose = useCallback(
    (updater: number | ((prev: number) => number)) => {
      const targetId = activeTrack?.id;
      if (!targetId) return;
      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== targetId) return t;
          const next = typeof updater === 'function' ? updater(t.transpose) : updater;
          return { ...t, transpose: next };
        })
      );
    },
    [activeTrack?.id]
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const barStripScrollRef = useRef<HTMLDivElement | null>(null);
  const barButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const ytSeekNonceRef = useRef<number>(0);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const liveAnalyserRef = useRef<AnalyserNode | null>(null);
  const liveFreqDataRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const liveSmoothedRef = useRef<number[]>(new Array(12).fill(0));
  const lastLiveChromaUpdateRef = useRef<number>(0);
  const lastLiveDetectUpdateRef = useRef<number>(0);
  const lastLiveDetectedKeyRef = useRef<string>('');
  const suggestReqIdRef = useRef<number>(0);
  const startedAtCtxRef = useRef<number>(0);
  const offsetSecRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const lastSegRef = useRef<number>(-1);
  const transposeRef = useRef<number>(transpose);
  const simplifyModeRef = useRef<boolean>(simplifyMode);
  const notePrefRef = useRef<NotePreference>(notePref);

  // Microphone recording refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordCtxRef = useRef<AudioContext | null>(null);
  const recordRafRef = useRef<number | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);
  const recordCancelledRef = useRef<boolean>(false);

  useEffect(() => {
    transposeRef.current = transpose;
  }, [transpose]);

  useEffect(() => {
    simplifyModeRef.current = simplifyMode;
  }, [simplifyMode]);

  useEffect(() => {
    notePrefRef.current = notePref;
  }, [notePref]);

  const stopAudioPlayback = useCallback(
    (preserveTime = false) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (sourceNodeRef.current) {
        try {
          sourceNodeRef.current.onended = null;
          sourceNodeRef.current.stop();
        } catch {
          // Already ended
        }
        sourceNodeRef.current.disconnect();
        sourceNodeRef.current = null;
      }
      if (liveAnalyserRef.current) {
        try {
          liveAnalyserRef.current.disconnect();
        } catch {
          // Already disconnected
        }
        liveAnalyserRef.current = null;
      }
      liveFreqDataRef.current = null;
      lastLiveDetectedKeyRef.current = '';
      setIsPlaying(false);
      if (!preserveTime) {
        liveSmoothedRef.current.fill(0);
        setLiveDetected(null);
        onSyncChord(0, 'maj', false);
      }
    },
    [onSyncChord]
  );

  const cleanupRecordingHardware = useCallback(() => {
    if (recordRafRef.current !== null) {
      cancelAnimationFrame(recordRafRef.current);
      recordRafRef.current = null;
    }
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (recordCtxRef.current) {
      if (recordCtxRef.current.state !== 'closed') {
        recordCtxRef.current.close().catch(() => {});
      }
      recordCtxRef.current = null;
    }
    setRecordingLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      stopAudioPlayback();
      recordCancelledRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      cleanupRecordingHardware();
    };
  }, [stopAudioPlayback, cleanupRecordingHardware]);

  // Track visible width of the scrollable waveform container
  const hasResult = Boolean(result);
  useEffect(() => {
    if (!isActive || !hasResult) return;
    const el = timelineScrollRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.round(el.clientWidth);
      if (next > 0) setTimelineViewportW(next);
    };

    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [isActive, hasResult]);

  const timelineContentW = Math.max(
    timelineViewportW,
    Math.min(6400, Math.round(timelineViewportW * timelineZoom))
  );

  // Draw waveform canvas with playhead and segment dividers
  useEffect(() => {
    if (!isActive) return;
    const canvas = canvasRef.current;
    if (!canvas || !result || result.duration <= 0 || result.waveformPeaks.length === 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = timelineContentW;
    const h = 108;
    if (w <= 0) return;

    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Subtle segment boundaries
    ctx.strokeStyle = '#2a2e37';
    ctx.lineWidth = 1;
    result.segments.forEach((seg) => {
      const x = (seg.startTime / result.duration) * w;
      if (x > 2 && x < w - 2) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    });

    // Waveform bars
    const peaks = result.waveformPeaks;
    const barStep = w / peaks.length;
    const barWidth = Math.max(1.5, barStep - 1.2);
    const midY = h / 2;
    const playRatio = result.duration > 0 ? currentTime / result.duration : 0;

    peaks.forEach((peak, idx) => {
      const ratio = idx / peaks.length;
      const barH = Math.max(4, peak * (h * 0.78));
      ctx.fillStyle = ratio <= playRatio ? '#e5a13d' : '#404654';
      ctx.fillRect(idx * barStep, midY - barH / 2, barWidth, barH);
    });

    // Playhead cursor
    const playX = Math.max(0, Math.min(w, playRatio * w));
    ctx.strokeStyle = '#f1f2f5';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(playX, 0);
    ctx.lineTo(playX, h);
    ctx.stroke();
  }, [result, currentTime, isActive, timelineContentW]);

  // Automatic horizontal scroll-to-left keeping the active playhead & chord synced on screen
  useEffect(() => {
    if (!isActive || !autoScroll || !result || result.duration <= 0) return;
    const scroller = timelineScrollRef.current;
    if (!scroller) return;
    const maxScroll = Math.max(0, timelineContentW - scroller.clientWidth);
    if (maxScroll <= 0) return;
    const playRatio = Math.max(0, Math.min(1, currentTime / result.duration));
    const playX = playRatio * timelineContentW;
    // Pin active playhead near the left quarter so upcoming chords scroll in smoothly from the right
    const anchorX = scroller.clientWidth * 0.24;
    const targetLeft = Math.max(0, Math.min(maxScroll, playX - anchorX));
    if (Math.abs(scroller.scrollLeft - targetLeft) > 2) {
      scroller.scrollLeft = targetLeft;
    }
  }, [currentTime, result, autoScroll, isActive, timelineContentW]);

  // Smoothly auto-scroll the chord bar strip so the active chord glides to the left edge
  useEffect(() => {
    if (!isActive || !autoScroll || activeSegIdx < 0) return;
    const strip = barStripScrollRef.current;
    const btn = barButtonRefs.current[activeSegIdx];
    if (!strip || !btn) return;
    const targetLeft = Math.max(0, btn.offsetLeft - 12);
    strip.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }, [activeSegIdx, autoScroll, isActive]);

  const handleScrollTimeline = useCallback((direction: 'left' | 'right') => {
    const scroller = timelineScrollRef.current;
    if (scroller) {
      const delta = Math.max(180, Math.round(scroller.clientWidth * 0.55));
      scroller.scrollBy({
        left: direction === 'left' ? -delta : delta,
        behavior: 'smooth',
      });
    }
    const strip = barStripScrollRef.current;
    if (strip) {
      const barDelta = Math.max(180, Math.round(strip.clientWidth * 0.55));
      strip.scrollBy({
        left: direction === 'left' ? -barDelta : barDelta,
        behavior: 'smooth',
      });
    }
  }, []);

  const effectiveKeyRoot = result ? ((result.keyRoot + transpose) % 12 + 12) % 12 : 0;

  const effectiveSegments = useMemo(() => {
    if (!result) return [];
    return result.segments.map((seg) => {
      const transposedRoot = ((seg.root + transpose) % 12 + 12) % 12;
      const effQuality = simplifyMode ? simplifyChordQuality(seg.quality) : seg.quality;
      return {
        ...seg,
        root: transposedRoot,
        originalRoot: seg.root,
        effQuality,
        wasSimplified: effQuality !== seg.quality,
      };
    });
  }, [result, simplifyMode, transpose]);

  const uniqueAudioChords = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        root: number;
        quality: ChordQualityId;
        originalQuality: ChordQualityId;
        wasSimplified: boolean;
        count: number;
        firstStartTime: number;
        firstSegIdx: number;
      }
    >();
    effectiveSegments.forEach((seg, idx) => {
      const k = `${seg.root}-${seg.effQuality}`;
      const existing = map.get(k);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(k, {
          key: k,
          root: seg.root,
          quality: seg.effQuality,
          originalQuality: seg.quality,
          wasSimplified: seg.wasSimplified,
          count: 1,
          firstStartTime: seg.startTime,
          firstSegIdx: idx,
        });
      }
    });
    return Array.from(map.values());
  }, [effectiveSegments]);

  const capoRec = useMemo(() => {
    if (uniqueAudioChords.length === 0) return null;
    return findBestCapoForProgression(
      uniqueAudioChords.map((c) => ({ root: c.root, quality: c.quality })),
      tuning,
      notePref
    );
  }, [uniqueAudioChords, tuning, notePref]);

  const difficulty = useMemo(() => {
    if (uniqueAudioChords.length === 0) return null;
    return getProgressionDifficulty(
      uniqueAudioChords.map((c) => ({ root: c.root, quality: c.quality })),
      capo,
      tuning
    );
  }, [uniqueAudioChords, capo, tuning]);

  const activeSeg =
    activeSegIdx >= 0 && effectiveSegments[activeSegIdx]
      ? effectiveSegments[activeSegIdx]
      : effectiveSegments[0] ?? null;

  const activeGuitarVoicings = useMemo(() => {
    if (!activeSeg) return [];
    return getGuitarVoicings(activeSeg.root, activeSeg.effQuality, tuning, capo);
  }, [activeSeg, tuning, capo]);

  const activeGuitarMidi = useMemo(() => {
    if (!activeSeg) return [];
    return getPianoChordMidi(activeSeg.root, activeSeg.effQuality, 0, 'close', 3);
  }, [activeSeg]);

  const startPlaybackFrom = useCallback(
    (analysis: AudioAnalysisResult, startSec: number) => {
      stopAudioPlayback(true);
      if (!analysis.audioBuffer || analysis.duration <= 0.05) return;
      const ctx = audioEngine.getContext();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createBufferSource();
      source.buffer = analysis.audioBuffer;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0.72;
      const gain = ctx.createGain();
      gain.gain.value = 0.85;
      // Route source -> analyser -> gain -> master so live FFT still reads frequencies when muted
      source.connect(analyser);
      analyser.connect(gain);
      gain.connect(audioEngine.getMasterOutput());

      liveAnalyserRef.current = analyser;
      const freqData = new Float32Array(new ArrayBuffer(analyser.frequencyBinCount * 4));
      liveFreqDataRef.current = freqData;
      liveSmoothedRef.current.fill(0);
      lastLiveChromaUpdateRef.current = 0;
      lastLiveDetectUpdateRef.current = 0;
      lastLiveDetectedKeyRef.current = '';

      const sampleRate = ctx.sampleRate;
      const binHz = sampleRate / analyser.fftSize;
      const minBin = Math.max(1, Math.floor(75 / binHz));
      const maxBin = Math.min(analyser.frequencyBinCount - 1, Math.ceil(1200 / binHz));

      const safeStart = Math.max(0, Math.min(analysis.duration - 0.05, startSec));
      offsetSecRef.current = safeStart;
      startedAtCtxRef.current = ctx.currentTime;
      lastSegRef.current = -1;

      source.onended = () => {
        if (sourceNodeRef.current === source) {
          stopAudioPlayback();
          setCurrentTime(0);
          offsetSecRef.current = 0;
          setActiveSegIdx(-1);
        }
      };

      sourceNodeRef.current = source;
      source.start(0, safeStart);
      setIsPlaying(true);

      const tick = () => {
        if (!sourceNodeRef.current) return;
        const elapsed = ctx.currentTime - startedAtCtxRef.current;
        const pos = Math.min(analysis.duration, offsetSecRef.current + elapsed);
        setCurrentTime(pos);

        // Locate matching chord segment
        const sIdx = analysis.segments.findIndex((s) => pos >= s.startTime && pos < s.endTime);
        if (sIdx !== -1 && sIdx !== lastSegRef.current) {
          lastSegRef.current = sIdx;
          setActiveSegIdx(sIdx);
          setFretboardVoicingIdx(0);
          const seg = analysis.segments[sIdx];
          const tRoot = ((seg.root + transposeRef.current) % 12 + 12) % 12;
          const effQ = simplifyModeRef.current ? simplifyChordQuality(seg.quality) : seg.quality;
          onSyncChord(tRoot, effQ, true);
        }

        // Real-time FFT frequency analysis -> 12-bin chromagram & live chord detection
        const liveNode = liveAnalyserRef.current;
        const liveBuf = liveFreqDataRef.current;
        const nowMs = performance.now();
        if (liveNode && liveBuf && nowMs - lastLiveChromaUpdateRef.current >= 55) {
          lastLiveChromaUpdateRef.current = nowMs;
          liveNode.getFloatFrequencyData(liveBuf);
          const raw = new Array<number>(12).fill(0);
          let rawMax = 0;
          for (let b = minBin; b <= maxBin; b++) {
            const db = liveBuf[b];
            if (db <= -82 || !Number.isFinite(db)) continue;
            const linear = Math.pow(10, (db + 82) / 36) - 1;
            if (linear <= 0) continue;
            const freq = b * binHz;
            const midi = 69 + 12 * Math.log2(freq / 440);
            const pc = ((Math.round(midi) % 12) + 12) % 12;
            // Emphasize fundamental guitar/piano chord register (150–520 Hz)
            const weight = freq >= 150 && freq <= 520 ? 1.15 : 0.85;
            raw[pc] += linear * weight;
          }
          for (let pc = 0; pc < 12; pc++) {
            if (raw[pc] > rawMax) rawMax = raw[pc];
          }
          const smoothed = liveSmoothedRef.current;
          let smoothedMax = 0;
          let smoothedSum = 0;
          for (let pc = 0; pc < 12; pc++) {
            const normVal = rawMax > 0.001 ? raw[pc] / rawMax : 0;
            smoothed[pc] = smoothed[pc] * 0.72 + normVal * 0.28;
            if (smoothed[pc] > smoothedMax) smoothedMax = smoothed[pc];
            smoothedSum += smoothed[pc];
          }
          const displayChroma =
            smoothedMax > 0.02
              ? smoothed.map((v) => Math.max(0, Math.min(1, v / smoothedMax)))
              : new Array<number>(12).fill(0);
          setLiveChroma(displayChroma);

          if (nowMs - lastLiveDetectUpdateRef.current >= 140) {
            lastLiveDetectUpdateRef.current = nowMs;
            if (rawMax > 0.025 && smoothedSum > 0.45) {
              const effKeyRoot =
                ((analysis.keyRoot + transposeRef.current) % 12 + 12) % 12;
              const matched = matchChordToChroma(
                displayChroma,
                effKeyRoot,
                analysis.keyMode
              );
              const tRoot =
                ((matched.root + transposeRef.current) % 12 + 12) % 12;
              const effQ = simplifyModeRef.current
                ? simplifyChordQuality(matched.quality)
                : matched.quality;
              const nextKey = `${tRoot}:${effQ}:${Math.round(matched.confidence * 20)}`;
              if (nextKey !== lastLiveDetectedKeyRef.current) {
                lastLiveDetectedKeyRef.current = nextKey;
                setLiveDetected({
                  root: tRoot,
                  quality: effQ,
                  confidence: matched.confidence,
                });
              }
            } else if (lastLiveDetectedKeyRef.current !== 'none') {
              lastLiveDetectedKeyRef.current = 'none';
              setLiveDetected(null);
            }
          }
        }

        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [onSyncChord, stopAudioPlayback]
  );

  const handleTogglePlay = () => {
    if (!result) return;
    if (isPlaying) {
      offsetSecRef.current = currentTime;
      stopAudioPlayback(true);
      onSyncChord(0, 'maj', false);
    } else {
      startPlaybackFrom(result, currentTime >= result.duration - 0.1 ? 0 : currentTime);
    }
  };

  const handleSeek = (timeSec: number, previewChord = false) => {
    if (!result) return;
    const clamped = Math.max(0, Math.min(result.duration, timeSec));
    setCurrentTime(clamped);
    offsetSecRef.current = clamped;
    const sIdx = result.segments.findIndex((s) => clamped >= s.startTime && clamped < s.endTime);
    if (sIdx !== -1) {
      setActiveSegIdx(sIdx);
      setFretboardVoicingIdx(0);
      const seg = result.segments[sIdx];
      const tRoot = ((seg.root + transpose) % 12 + 12) % 12;
      const effQ = simplifyMode ? simplifyChordQuality(seg.quality) : seg.quality;
      onSyncChord(tRoot, effQ, true);
      setLiveChroma(seg.chroma);
      if (previewChord && !isPlaying) {
        const vs = getGuitarVoicings(tRoot, effQ, tuning, capo);
        const first = vs[0];
        if (first) {
          const midis: number[] = [];
          first.frets.forEach((f, si) => {
            if (f >= 0) midis.push(tuning.midi[si] + capo + f);
          });
          audioEngine.playChord(midis, { timbre: 'guitar', style: 'strum-down', duration: 1.9 });
        } else {
          audioEngine.playChord(getPianoChordMidi(tRoot, effQ, 0, 'close', 3), {
            timbre: 'piano',
            style: 'strum-down',
            duration: 1.9,
          });
        }
      }
    }
    if (isPlaying) {
      startPlaybackFrom(result, clamped);
    } else if (activeTrack?.youtube && showYouTubeVideo && ytVideoPlaying) {
      ytSeekNonceRef.current += 1;
      setYtSeekRequest({ timeSec: clamped, nonce: ytSeekNonceRef.current });
    }
  };

  const lastYtSegRef = useRef<number>(-1);
  const chimeWithVideoRef = useRef<boolean>(chimeWithVideo);
  const soundMutedRef = useRef<boolean>(soundMuted);
  const tuningRef = useRef<GuitarTuning>(tuning);
  const capoRef = useRef<number>(capo);

  useEffect(() => {
    chimeWithVideoRef.current = chimeWithVideo;
  }, [chimeWithVideo]);

  useEffect(() => {
    soundMutedRef.current = soundMuted;
  }, [soundMuted]);

  useEffect(() => {
    tuningRef.current = tuning;
  }, [tuning]);

  useEffect(() => {
    capoRef.current = capo;
  }, [capo]);

  const handleYouTubeVideoPlayingChange = useCallback(
    (playing: boolean) => {
      setYtVideoPlaying(playing);
      if (playing) {
        stopAudioPlayback(true);
        lastYtSegRef.current = -1;
      }
    },
    [stopAudioPlayback]
  );

  const handleYouTubeTimeSync = useCallback(
    (chartTimeSec: number) => {
      if (!result || result.segments.length === 0) return;
      setCurrentTime(chartTimeSec);
      offsetSecRef.current = chartTimeSec;

      const sIdx = result.segments.findIndex(
        (s) => chartTimeSec >= s.startTime && chartTimeSec < s.endTime
      );
      if (sIdx !== -1 && sIdx !== lastYtSegRef.current) {
        lastYtSegRef.current = sIdx;
        setActiveSegIdx(sIdx);
        setFretboardVoicingIdx(0);
        const seg = result.segments[sIdx];
        const tRoot = ((seg.root + transposeRef.current) % 12 + 12) % 12;
        const effQ = simplifyModeRef.current ? simplifyChordQuality(seg.quality) : seg.quality;
        onSyncChord(tRoot, effQ, true);
        setLiveChroma(seg.chroma);

        if (chimeWithVideoRef.current && !soundMutedRef.current) {
          const vs = getGuitarVoicings(tRoot, effQ, tuningRef.current, capoRef.current);
          const first = vs[0];
          if (first) {
            const midis: number[] = [];
            first.frets.forEach((f, si) => {
              if (f >= 0) midis.push(tuningRef.current.midi[si] + capoRef.current + f);
            });
            audioEngine.playChord(midis, {
              timbre: 'guitar',
              style: 'strum-down',
              duration: 1.4,
              velocity: 0.55,
            });
          } else {
            audioEngine.playChord(getPianoChordMidi(tRoot, effQ, 0, 'close', 3), {
              timbre: 'piano',
              style: 'strum-down',
              duration: 1.4,
              velocity: 0.55,
            });
          }
        }
      }
    },
    [result, onSyncChord]
  );

  const activateTrack = useCallback(
    (entry: ImportedTrackEntry) => {
      suggestReqIdRef.current += 1;
      stopAudioPlayback();
      setActiveTrackId(entry.id);
      setAiLoading(false);
      setAiSuggestions(null);
      setAiError(null);
      setLiveDetected(null);
      setCurrentTime(0);
      offsetSecRef.current = 0;
      setFretboardVoicingIdx(0);
      if (entry.result.segments.length > 0) {
        setActiveSegIdx(0);
        setLiveChroma(entry.result.segments[0].chroma);
        const tRoot = ((entry.result.segments[0].root + entry.transpose) % 12 + 12) % 12;
        const firstQ = simplifyModeRef.current
          ? simplifyChordQuality(entry.result.segments[0].quality)
          : entry.result.segments[0].quality;
        onSyncChord(tRoot, firstQ, true);
      } else {
        setActiveSegIdx(-1);
        setLiveChroma(new Array(12).fill(0));
      }
    },
    [onSyncChord, stopAudioPlayback]
  );

  const registerAnalyzedTrack = useCallback(
    (
      analyzed: AudioAnalysisResult,
      source: ImportedTrackEntry['source'],
      makeActive = true,
      youtube?: YouTubeTrackMeta
    ) => {
      const entry: ImportedTrackEntry = {
        id: `trk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        source,
        result: analyzed,
        originalSegments: analyzed.segments.map((s) => ({ ...s, chroma: [...s.chroma] })),
        hasEdits: false,
        transpose: 0,
        youtube,
      };
      setTracks((prev) => [...prev, entry]);
      if (makeActive) {
        activateTrack(entry);
        setImportPanelOpen(false);
        if (youtube) {
          setShowYouTubeVideo(true);
        }
      }
      return entry;
    },
    [activateTrack]
  );

  const handleRemoveTrack = (id: string) => {
    const next = tracks.filter((t) => t.id !== id);
    setTracks(next);
    if (activeTrack?.id === id) {
      stopAudioPlayback();
      if (next.length > 0) {
        const fallback = next[next.length - 1];
        activateTrack(fallback);
      } else {
        suggestReqIdRef.current += 1;
        setActiveTrackId(null);
        setImportPanelOpen(true);
        setCurrentTime(0);
        setActiveSegIdx(-1);
        setShowFretboard(false);
        setLiveDetected(null);
        setAiLoading(false);
        setAiSuggestions(null);
        setAiError(null);
      }
    }
  };

  const fetchMatchingSuggestions = useCallback(
    async (
      analysis: AudioAnalysisResult,
      keyTranspose = 0,
      customSegments?: Array<{ root: number; effQuality: ChordQualityId }>
    ) => {
      const segs =
        customSegments ??
        analysis.segments.map((s) => ({
          root: ((s.root + keyTranspose) % 12 + 12) % 12,
          effQuality: simplifyModeRef.current ? simplifyChordQuality(s.quality) : s.quality,
        }));
      if (segs.length === 0) return;

      const reqId = ++suggestReqIdRef.current;
      setAiLoading(true);
      setAiError(null);
      try {
        const keyRoot = ((analysis.keyRoot + keyTranspose) % 12 + 12) % 12;
        const pref = notePrefRef.current;
        const seqNames = segs.slice(0, 16).map((s) => getChordName(s.root, s.effQuality, pref));
        const res = await fetch('/api/analyze-progression', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            keyName: getNoteName(keyRoot, pref),
            mode: analysis.keyMode,
            bpm: analysis.bpm,
            chords: seqNames,
            context: `Analyzed from imported song "${analysis.fileName}". Suggest matching playable progressions and harmonies.`,
          }),
        });
        const data = await res.json();
        if (suggestReqIdRef.current !== reqId) return;
        if (!res.ok) throw new Error(data.error || 'Could not generate suggestions.');
        setAiSuggestions(data as AiSuggestionResponse);
      } catch (err) {
        if (suggestReqIdRef.current !== reqId) return;
        setAiError(err instanceof Error ? err.message : 'Unable to reach suggestion service.');
      } finally {
        if (suggestReqIdRef.current === reqId) {
          setAiLoading(false);
        }
      }
    },
    []
  );

  const decodeAudioBufferSafe = async (arrayBuf: ArrayBuffer): Promise<AudioBuffer> => {
    if (arrayBuf.byteLength === 0) {
      throw new Error('The audio file is empty.');
    }
    const ctx = audioEngine.getContext();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    return await ctx.decodeAudioData(arrayBuf.slice(0));
  };

  const processAudioFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setError(null);
    setAiSuggestions(null);
    setAiError(null);
    stopAudioPlayback();
    setAnalyzing(true);

    let successCount = 0;
    const failedNames: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file || file.size === 0) {
        failedNames.push(file?.name || 'empty file');
        continue;
      }
      setAnalysisLabel(
        files.length > 1
          ? `Analyzing ${i + 1} of ${files.length}: ${file.name}...`
          : `Decoding ${file.name}...`
      );
      try {
        const arrayBuf = await file.arrayBuffer();
        const audioBuffer = await decodeAudioBufferSafe(arrayBuf);
        await new Promise((r) => setTimeout(r, 25));
        const analyzed = analyzeAudioBuffer(audioBuffer, file.name);
        const isFirst = successCount === 0;
        registerAnalyzedTrack(analyzed, 'file', isFirst);
        if (isFirst) {
          void fetchMatchingSuggestions(analyzed, 0);
        }
        successCount += 1;
      } catch {
        failedNames.push(file.name);
      }
    }

    setAnalyzing(false);
    if (failedNames.length > 0) {
      setError(
        `Could not decode ${failedNames.join(', ')}. Try MP3, WAV, M4A, AAC, OGG, FLAC, WebM, or MP4 audio.`
      );
    }
  };

  const handleImportFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = audioUrl.trim();
    if (!trimmed) {
      setError('Paste a direct audio file link (e.g. .mp3, .wav, .ogg, or .m4a).');
      return;
    }

    if (extractYouTubeVideoId(trimmed)) {
      setImportTab('youtube');
      setYoutubeUrl(trimmed);
      setAudioUrl('');
      await analyzeYouTubeUrl(trimmed);
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Invalid protocol');
      }
    } catch {
      setError('Please enter a valid http:// or https:// direct audio URL.');
      return;
    }

    setError(null);
    stopAudioPlayback();
    setAnalyzing(true);
    setAnalysisLabel('Downloading audio from URL...');

    try {
      const res = await fetch(parsed.toString());
      if (!res.ok) {
        setError(`Could not download audio (HTTP ${res.status}). Check the link and try again.`);
        return;
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('application/json') || contentType.includes('text/plain')) {
        setError(
          'That URL returned a webpage instead of an audio file. Paste a direct link ending in .mp3, .wav, .ogg, .m4a, or .webm.'
        );
        return;
      }
      const arrayBuf = await res.arrayBuffer();
      setAnalysisLabel('Decoding & detecting chords...');
      const audioBuffer = await decodeAudioBufferSafe(arrayBuf);
      const rawName = parsed.pathname.split('/').pop() || 'Imported URL Audio';
      let safeName = rawName;
      try {
        safeName = decodeURIComponent(rawName);
      } catch {
        safeName = rawName;
      }
      const analyzed = analyzeAudioBuffer(audioBuffer, safeName);
      registerAnalyzedTrack(analyzed, 'url', true);
      setAudioUrl('');
    } catch {
      setError(
        'Could not load audio from that URL. Make sure it points directly to an audio file and allows cross-origin access (CORS), or download it and drop it into Upload Files.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const analyzeYouTubeUrl = async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    const videoId = extractYouTubeVideoId(trimmed);
    if (!videoId) {
      setError(
        'Please enter a valid YouTube video URL (youtube.com/watch?v=..., youtu.be/..., or music.youtube.com).'
      );
      return;
    }

    setError(null);
    setAiSuggestions(null);
    setAiError(null);
    stopAudioPlayback();
    setAnalyzing(true);
    setAnalysisLabel('Identifying YouTube video & detecting chords...');

    try {
      const res = await fetch('/api/analyze-youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });

      const data = (await res.json()) as Partial<YouTubeChordAnalysisResponse> & {
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || 'Could not analyze that YouTube video right now.');
        return;
      }

      if (!data.videoId || !Array.isArray(data.bars) || data.bars.length === 0) {
        setError('No playable chord sequence was detected for that YouTube video.');
        return;
      }

      setAnalysisLabel('Synthesizing synced guide track & chord overview...');
      const analyzed = await buildAnalysisResultFromChords({
        title: data.title || `YouTube Video (${videoId})`,
        keyRoot: typeof data.keyRoot === 'number' ? data.keyRoot : 0,
        keyMode: data.keyMode === 'minor' ? 'minor' : 'major',
        bpm: typeof data.bpm === 'number' ? data.bpm : 100,
        style: data.style || 'acoustic',
        bars: data.bars.map((b) => ({
          root: b.root,
          quality: b.quality,
          beats: b.beats,
          section: b.section,
        })),
      });

      registerAnalyzedTrack(analyzed, 'youtube', true, {
        videoId: data.videoId,
        title: data.title || analyzed.fileName,
        author: data.author || 'YouTube',
        summary: data.summary || '',
        sourceLabel: data.sourceLabel || 'Guide audio preview',
        suggestedCapo: typeof data.suggestedCapo === 'number' ? data.suggestedCapo : 0,
      });
      setYoutubeUrl('');
    } catch {
      setError(
        'Could not connect to the YouTube chord analyzer. Check your link and try again, or record the song audio directly.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleImportFromYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = youtubeUrl.trim();
    if (!trimmed) {
      setError('Paste a YouTube video link (youtube.com/watch?v=... or youtu.be/...).');
      return;
    }
    await analyzeYouTubeUrl(trimmed);
  };

  const handleStartRecording = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('Audio recording (MediaRecorder) is not supported in this browser.');
      return;
    }
    setError(null);
    stopAudioPlayback();
    recordCancelledRef.current = false;
    recordChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      // Live level meter via Web Audio Analyser
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const rCtx = new AudioCtx();
        recordCtxRef.current = rCtx;
        if (rCtx.state === 'suspended') {
          rCtx.resume().catch(() => {});
        }
        const src = rCtx.createMediaStreamSource(stream);
        const analyser = rCtx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const timeData = new Uint8Array(analyser.fftSize);

        const updateMeter = () => {
          if (!recordCtxRef.current || recordCtxRef.current.state === 'closed') return;
          analyser.getByteTimeDomainData(timeData);
          let sumSq = 0;
          for (let i = 0; i < timeData.length; i++) {
            const v = (timeData[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / timeData.length);
          setRecordingLevel(Math.min(1, rms * 3.8));
          recordRafRef.current = requestAnimationFrame(updateMeter);
        };
        recordRafRef.current = requestAnimationFrame(updateMeter);
      }

      const mimeOptions = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? mimeOptions.find((m) => {
              try {
                return MediaRecorder.isTypeSupported(m);
              } catch {
                return false;
              }
            })
          : undefined;

      let recorder: MediaRecorder;
      try {
        recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onerror = () => {
        recordCancelledRef.current = true;
        cleanupRecordingHardware();
        setIsRecording(false);
        setRecordingSec(0);
        setError('A microphone recording error occurred. Please check your input device and try again.');
      };

      recorder.onstop = async () => {
        const wasCancelled = recordCancelledRef.current;
        const mimeType = recorder.mimeType || 'audio/webm';
        const chunks = [...recordChunksRef.current];
        recordChunksRef.current = [];
        cleanupRecordingHardware();
        setIsRecording(false);
        setRecordingSec(0);

        if (wasCancelled || chunks.length === 0) return;

        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 256) {
          setError('Recording was too short or empty. Please record at least 1–2 seconds of audio.');
          return;
        }

        setAnalyzing(true);
        setAnalysisLabel('Analyzing recorded audio...');
        try {
          const arrayBuf = await blob.arrayBuffer();
          const audioBuffer = await decodeAudioBufferSafe(arrayBuf);
          const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const analyzed = analyzeAudioBuffer(audioBuffer, `Mic Recording ${stamp}`);
          registerAnalyzedTrack(analyzed, 'mic', true);
        } catch {
          setError('Could not decode the recorded audio clip. Please try recording for at least 2 seconds.');
        } finally {
          setAnalyzing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(200);
      recordStartRef.current = Date.now();
      setIsRecording(true);
      setRecordingSec(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSec(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 250);
    } catch (err) {
      cleanupRecordingHardware();
      setIsRecording(false);
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError('Microphone permission was denied. Allow microphone access in your browser to record.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setError('No microphone was found on this device.');
      } else if (name === 'NotReadableError') {
        setError('Your microphone is busy in another app. Close it and try again.');
      } else {
        setError('Microphone access was denied or unavailable.');
      }
    }
  };

  const handleStopRecording = (cancel = false) => {
    recordCancelledRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecordingHardware();
      setIsRecording(false);
      setRecordingSec(0);
    }
  };

  const handleLoadDemo = async (spec: DemoTrackSpec) => {
    setError(null);
    setAiSuggestions(null);
    setAiError(null);
    stopAudioPlayback();
    setAnalyzing(true);
    setAnalysisLabel(`Synthesizing & analyzing "${spec.title}"...`);

    try {
      const buf = await renderDemoTrackBuffer(spec);
      const analyzed = analyzeAudioBuffer(buf, `${spec.title}.wav`);
      registerAnalyzedTrack(analyzed, 'demo', true);
    } catch {
      setError('Unable to synthesize demo audio in this browser.');
    } finally {
      setAnalyzing(false);
    }
  };

  // --- Editable Bar Timeline Actions (Edit, Split, Merge, Delete, Reset) ---
  const commitSegments = (nextSegments: AnalyzedChordSegment[], markEdited: boolean) => {
    if (!activeTrack) return;
    const targetId = activeTrack.id;
    setTracks((prev) =>
      prev.map((t) =>
        t.id === targetId
          ? {
              ...t,
              hasEdits: markEdited,
              result: {
                ...t.result,
                segments: nextSegments,
              },
            }
          : t
      )
    );
  };

  const selectedEditIdx =
    result && result.segments.length > 0
      ? activeSegIdx >= 0 && activeSegIdx < result.segments.length
        ? activeSegIdx
        : 0
      : -1;

  const handleEditSegment = (idx: number, nextTransposedRoot: number, nextQuality: ChordQualityId) => {
    if (!result || !result.segments[idx]) return;
    const concertRoot = ((nextTransposedRoot - transpose) % 12 + 12) % 12;
    const next = result.segments.map((s, i) =>
      i === idx ? { ...s, root: concertRoot, quality: nextQuality, confidence: 1 } : s
    );
    commitSegments(next, true);
    setActiveSegIdx(idx);
    const effQ = simplifyMode ? simplifyChordQuality(nextQuality) : nextQuality;
    onSyncChord(nextTransposedRoot, effQ, true);
    audioEngine.playChord(getPianoChordMidi(nextTransposedRoot, effQ, 0, 'close', 3), {
      timbre: 'piano',
      style: 'strum-down',
      duration: 1.5,
    });
  };

  const handleSplitSegment = (idx: number) => {
    if (!result || !result.segments[idx]) return;
    const seg = result.segments[idx];
    const span = seg.endTime - seg.startTime;
    if (span < 0.4) return;
    const splitAt =
      currentTime > seg.startTime + 0.2 && currentTime < seg.endTime - 0.2
        ? currentTime
        : (seg.startTime + seg.endTime) / 2;
    const stamp = Date.now();
    const left: AnalyzedChordSegment = {
      ...seg,
      id: `${seg.id}-a-${stamp}`,
      endTime: splitAt,
    };
    const right: AnalyzedChordSegment = {
      ...seg,
      id: `${seg.id}-b-${stamp}`,
      startTime: splitAt,
    };
    const next = [...result.segments];
    next.splice(idx, 1, left, right);
    commitSegments(next, true);
    setActiveSegIdx(idx + 1);
    setCurrentTime(splitAt);
    offsetSecRef.current = splitAt;
  };

  const handleMergeSegment = (idx: number, direction: 'left' | 'right') => {
    if (!result || result.segments.length <= 1) return;
    const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= result.segments.length) return;
    const curr = result.segments[idx];
    const neighbor = result.segments[targetIdx];
    const merged: AnalyzedChordSegment = {
      ...curr,
      id: `seg-m-${Date.now()}`,
      startTime: Math.min(curr.startTime, neighbor.startTime),
      endTime: Math.max(curr.endTime, neighbor.endTime),
      chroma: curr.chroma.map((v, i) => (v + (neighbor.chroma[i] ?? 0)) / 2),
    };
    const next = [...result.segments];
    const removeStart = Math.min(idx, targetIdx);
    next.splice(removeStart, 2, merged);
    commitSegments(next, true);
    setActiveSegIdx(removeStart);
  };

  const handleDeleteSegment = (idx: number) => {
    if (!result || result.segments.length <= 1) return;
    const curr = result.segments[idx];
    const next = result.segments.filter((_, i) => i !== idx);
    if (idx > 0) {
      next[idx - 1] = { ...next[idx - 1], endTime: curr.endTime };
      setActiveSegIdx(idx - 1);
    } else {
      next[0] = { ...next[0], startTime: curr.startTime };
      setActiveSegIdx(0);
    }
    commitSegments(next, true);
  };

  const handleResetSegmentEdits = () => {
    if (!activeTrack) return;
    const restored = activeTrack.originalSegments.map((s) => ({ ...s, chroma: [...s.chroma] }));
    commitSegments(restored, false);
    setActiveSegIdx(0);
  };

  const buildAudioSheetData = (): ChordSheetExportData | null => {
    if (!result) return null;
    const keyName = `${getNoteName(effectiveKeyRoot, notePref)} ${result.keyMode === 'major' ? 'Major' : 'Minor'}`;
    const capoKeyName = `${getNoteName(((effectiveKeyRoot - capo) % 12 + 12) % 12, notePref)} ${result.keyMode === 'major' ? 'Major' : 'Minor'}`;
    const cards = overviewItems.map((item) => {
      const info = buildChordDisplayInfo(
        item.root,
        item.quality,
        item.originalQuality,
        capo,
        overviewInstrument,
        notePref
      );
      const voicing = getGuitarVoicings(item.root, item.quality, tuning, capo)[0];
      return {
        displayName: info.displayName,
        originalName: info.originalName,
        secondaryLabel: info.secondaryLabel,
        badge: item.meta,
        isOpenShape: isOpenFriendlyShape(voicing),
        soundingRoot: item.root,
        displayRoot: info.displayRoot,
        quality: item.quality,
        notes: info.notes,
      };
    });
    const sequenceLine = effectiveSegments.map((seg) =>
      buildChordDisplayInfo(
        seg.root,
        seg.effQuality,
        seg.quality,
        capo,
        overviewInstrument,
        notePref
      ).displayName
    );
    return {
      title: result.fileName.replace(/\.[^/.]+$/, ''),
      subtitle: `${effectiveSegments.length} bars · ${formatTime(result.duration)} · ${overviewMode === 'unique' ? 'Unique voicings' : 'Full song order'}${transpose !== 0 ? ` · Transpose ${transpose > 0 ? `+${transpose}` : transpose}` : ''}`,
      keyLabel:
        capo > 0 && overviewInstrument !== 'piano'
          ? `${keyName} → ${capoKeyName}`
          : keyName,
      bpm: result.bpm,
      capo,
      tuningLabel: tuning.label,
      instrumentMode: overviewInstrument,
      simplified: simplifyMode,
      sequenceLine,
      cards,
      tuning,
      notePref,
    };
  };

  const buildAudioSlots = (): ProgressionSlot[] => {
    if (!result || effectiveSegments.length === 0) return [];
    const beatDur = 60 / result.bpm;
    return effectiveSegments.slice(0, 16).map((seg) => {
      const rawBeats = Math.round((seg.endTime - seg.startTime) / beatDur);
      const snappedBeats = rawBeats <= 1 ? 1 : rawBeats <= 2 ? 2 : rawBeats <= 6 ? 4 : 8;
      return {
        id: createSlotId(),
        root: seg.root,
        quality: seg.effQuality,
        beats: snappedBeats,
      };
    });
  };

  const handleSendToBuilder = () => {
    if (!result || effectiveSegments.length === 0) return;
    const slots = buildAudioSlots();
    onSendToBuilder(slots, effectiveKeyRoot, result.keyMode, result.bpm);
    const el = document.getElementById('progression');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCopyAudioChart = async () => {
    if (!result) return;
    const keyName = `${getNoteName(effectiveKeyRoot, notePref)} ${result.keyMode === 'major' ? 'Major' : 'Minor'}`;
    const capoKeyName =
      capo > 0
        ? ` → plays ${getNoteName(((effectiveKeyRoot - capo) % 12 + 12) % 12, notePref)} ${result.keyMode === 'major' ? 'Major' : 'Minor'} (Capo ${capo})`
        : '';
    const transposeLine = transpose !== 0 ? ` · Transpose ${transpose > 0 ? `+${transpose}` : transpose}` : '';
    const header = `${result.fileName} · Key: ${keyName}${capoKeyName}${transposeLine} · ${result.bpm} BPM${simplifyMode ? ' · Simplified' : ''}`;
    const chordsLine = effectiveSegments
      .map((seg) => {
        const sounding = getChordName(seg.root, seg.effQuality, notePref);
        if (capo > 0 && overviewInstrument !== 'piano') {
          const shapeRoot = ((seg.root - capo) % 12 + 12) % 12;
          return `${getChordName(shapeRoot, seg.effQuality, notePref)} (sounds ${sounding})`;
        }
        return sounding;
      })
      .join(' | ');
    try {
      await navigator.clipboard.writeText(`${header}\n${chordsLine}`);
      setCopiedChart(true);
      setTimeout(() => setCopiedChart(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleExportAudioMidi = () => {
    if (!result) return;
    const slots = buildAudioSlots();
    if (slots.length === 0) return;
    const safeName = result.fileName.replace(/\.[^/.]+$/, '').replace(/[^a-z0-9-_]+/gi, '-');
    triggerMidiDownload(slots, result.bpm, `${safeName || 'song'}-chords.mid`);
  };

  const handleSuggestMatching = async () => {
    if (!result || result.segments.length === 0) return;
    await fetchMatchingSuggestions(result, transpose, effectiveSegments);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!result || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    handleSeek(ratio * result.duration, true);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      void processAudioFiles(e.dataTransfer.files);
    }
  };

  const overviewItems =
    overviewMode === 'unique'
      ? uniqueAudioChords.map((u) => ({
          key: u.key,
          root: u.root,
          quality: u.quality,
          originalQuality: u.originalQuality,
          wasSimplified: u.wasSimplified,
          meta: `${getRomanNumeral(u.root, u.quality, effectiveKeyRoot, result?.keyMode ?? 'major')}${u.count > 1 ? ` · ×${u.count}` : ''}`,
          seekTime: u.firstStartTime,
          isActive:
            activeSeg !== null &&
            activeSeg.root === u.root &&
            activeSeg.effQuality === u.quality,
        }))
      : effectiveSegments.map((s, idx) => ({
          key: s.id,
          root: s.root,
          quality: s.effQuality,
          originalQuality: s.quality,
          wasSimplified: s.wasSimplified,
          meta: s.section
            ? `${String(idx + 1).padStart(2, '0')} · ${s.section} · ${formatTime(s.startTime)}–${formatTime(s.endTime)}`
            : `${String(idx + 1).padStart(2, '0')} · ${formatTime(s.startTime)}–${formatTime(s.endTime)}`,
          seekTime: s.startTime,
          isActive: idx === activeSegIdx,
        }));

  return (
    <section id="audio-import" className="mx-auto max-w-[1360px] px-5 pt-8 pb-10 sm:px-8">
      <div className="rounded-xl border border-[#2a2e37] bg-[#181a1f] p-5 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-[#2a2e37] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#f1f2f5]">
              Audio Import &amp; Automatic Chord Detection
            </h2>
            <p className="mt-1 text-xs text-[#6f7685]">
              Import a song for automatic key, tempo, full chord overview, capo finder, and optional synced guitar fretboard.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tracks.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setImportPanelOpen((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    importPanelOpen
                      ? 'border-[#e5a13d] bg-[#e5a13d]/15 text-[#e5a13d]'
                      : 'border-[#2a2e37] bg-[#111214] text-[#f1f2f5] hover:border-[#e5a13d]'
                  }`}
                >
                  {importPanelOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  <span>{importPanelOpen ? 'Close Import' : 'Import Audio'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopAudioPlayback();
                    setTracks([]);
                    suggestReqIdRef.current += 1;
                    setActiveTrackId(null);
                    setImportPanelOpen(true);
                    setAiLoading(false);
                    setAiSuggestions(null);
                    setAiError(null);
                    setLiveDetected(null);
                    setCurrentTime(0);
                    setActiveSegIdx(-1);
                    setShowFretboard(false);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 px-2 text-xs text-[#6f7685] hover:text-[#f1f2f5] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear All</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Hidden Multi-File Input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_AUDIO_EXTENSIONS}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void processAudioFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />

        {/* Imported Tracks Library Switcher */}
        {tracks.length > 0 && (
          <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
            {tracks.map((trk) => {
              const isSelected = activeTrack?.id === trk.id;
              const effKey = ((trk.result.keyRoot + trk.transpose) % 12 + 12) % 12;
              return (
                <div
                  key={trk.id}
                  className={`group flex items-center gap-2 rounded-lg border px-3 py-1.5 transition-colors shrink-0 ${
                    isSelected
                      ? 'border-[#e5a13d] bg-[#e5a13d]/10 text-[#f1f2f5]'
                      : 'border-[#2a2e37] bg-[#121418] text-[#a0a6b3] hover:border-[#3c4352] hover:text-[#f1f2f5]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => activateTrack(trk)}
                    className="flex items-center gap-2 text-left cursor-pointer"
                  >
                    {trk.source === 'mic' ? (
                      <Mic className="h-3.5 w-3.5 text-[#e5a13d] shrink-0" aria-hidden="true" />
                    ) : trk.source === 'youtube' ? (
                      <Youtube className="h-3.5 w-3.5 text-[#e57373] shrink-0" aria-hidden="true" />
                    ) : trk.source === 'url' ? (
                      <Link2 className="h-3.5 w-3.5 text-[#5f97de] shrink-0" aria-hidden="true" />
                    ) : (
                      <FileAudio className="h-3.5 w-3.5 text-[#e5a13d] shrink-0" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <span className="block max-w-[160px] truncate text-xs font-medium leading-tight">
                        {trk.result.fileName}
                      </span>
                      <span className="block font-mono text-[10px] text-[#6f7685] tabular-nums leading-tight">
                        {getNoteName(effKey, notePref)}
                        {trk.result.keyMode === 'minor' ? 'm' : ''} · {trk.result.bpm} BPM ·{' '}
                        {formatTime(trk.result.duration)}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveTrack(trk.id)}
                    aria-label={`Remove ${trk.result.fileName}`}
                    className="rounded p-0.5 text-[#565d6c] hover:bg-[#2a2e37] hover:text-[#f1f2f5] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setImportPanelOpen(true)}
              className="inline-flex h-[42px] items-center gap-1.5 rounded-lg border border-dashed border-[#343945] px-3 text-xs font-medium text-[#a0a6b3] hover:border-[#e5a13d] hover:text-[#e5a13d] shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Audio</span>
            </button>
          </div>
        )}

        {/* Multi-Source Audio Import Drawer (Files / Mic Record / URL / Demo Library) */}
        {(importPanelOpen || !result) && (
          <div className="mt-5 rounded-xl border border-[#2a2e37] bg-[#121418] p-4 sm:p-5">
            {/* Import Source Tabs */}
            <div className="mb-4 flex flex-wrap items-center gap-1 border-b border-[#22262e] pb-3">
              {(
                [
                  { id: 'files', label: 'Upload Files', icon: Upload },
                  { id: 'youtube', label: 'YouTube Video', icon: Youtube },
                  { id: 'record', label: 'Record Audio', icon: Mic },
                  { id: 'url', label: 'From URL', icon: Link2 },
                  { id: 'demo', label: `Demo Library (${DEMO_TRACKS.length})`, icon: FileAudio },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setError(null);
                    setImportTab(id);
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    importTab === id
                      ? 'bg-[#2a2e37] text-[#e5a13d]'
                      : 'text-[#8a92a1] hover:bg-[#1a1d24] hover:text-[#f1f2f5]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {importTab === 'files' && (
              <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                  }}
                  className={`flex min-h-[184px] flex-col items-center justify-center rounded-lg border border-dashed px-6 py-8 text-center transition-colors cursor-pointer ${
                    dragging
                      ? 'border-[#e5a13d] bg-[#e5a13d]/8'
                      : 'border-[#393f4b] bg-[#16181e] hover:border-[#6f7685]'
                  }`}
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-7 w-7 animate-spin text-[#e5a13d]" />
                      <p className="mt-3 text-sm font-medium text-[#f1f2f5]">{analysisLabel}</p>
                    </>
                  ) : (
                    <>
                      <Upload className="h-7 w-7 text-[#a0a6b3]" aria-hidden="true" />
                      <p className="mt-3 text-sm font-medium text-[#f1f2f5]">
                        Drop one or more audio files here, or click to browse
                      </p>
                      <p className="mt-1 text-xs text-[#6f7685]">
                        MP3, WAV, M4A, AAC, OGG, FLAC, WebM, Opus, AIFF, MP4/MOV · Multi-file supported
                      </p>
                    </>
                  )}
                </div>

                <div className="flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-medium text-[#a0a6b3]">Quick demo tracks</p>
                    <p className="mt-1 text-xs text-[#6f7685]">
                      Test the FFT chord detector instantly, or browse all {DEMO_TRACKS.length} in Demo Library.
                    </p>
                    <div className="mt-3 flex flex-col gap-2">
                      {DEMO_TRACKS.slice(0, 3).map((track) => (
                        <button
                          key={track.id}
                          type="button"
                          disabled={analyzing}
                          onClick={() => void handleLoadDemo(track)}
                          className="flex items-center justify-between rounded-lg border border-[#2a2e37] bg-[#181a1f] px-3.5 py-2 text-left transition-colors hover:border-[#e5a13d] disabled:opacity-50 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileAudio className="h-4 w-4 text-[#e5a13d] shrink-0" aria-hidden="true" />
                            <div className="min-w-0">
                              <span className="block truncate text-sm font-medium text-[#f1f2f5]">
                                {track.title}
                              </span>
                              <span className="block truncate text-[11px] text-[#6f7685]">
                                {track.subtitle}
                              </span>
                            </div>
                          </div>
                          <span className="ml-3 text-xs font-medium text-[#a0a6b3] whitespace-nowrap">
                            Load
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {importTab === 'record' && (
              <div className="flex flex-col items-center justify-center rounded-lg border border-[#2a2e37] bg-[#16181e] px-6 py-8 text-center">
                {analyzing ? (
                  <>
                    <Loader2 className="h-7 w-7 animate-spin text-[#e5a13d]" />
                    <p className="mt-3 text-sm font-medium text-[#f1f2f5]">{analysisLabel}</p>
                  </>
                ) : isRecording ? (
                  <>
                    <div className="flex items-center gap-2 font-mono text-sm text-[#e5a13d] tabular-nums">
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#e57373]" />
                      <span>Recording · {formatTime(recordingSec)}</span>
                    </div>
                    <div className="mt-4 h-2.5 w-full max-w-[260px] overflow-hidden rounded-full bg-[#22262e]">
                      <div
                        className="h-full rounded-full bg-[#e5a13d] transition-all duration-75"
                        style={{ width: `${Math.max(4, Math.round(recordingLevel * 100))}%` }}
                      />
                    </div>
                    <p className="mt-3 text-xs text-[#6f7685]">
                      Play guitar, piano, or a song near your microphone, then click Stop &amp; Analyze.
                    </p>
                    <div className="mt-5 flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleStopRecording(false)}
                        className="inline-flex h-9 items-center gap-2 rounded-md bg-[#e5a13d] px-4 text-xs font-semibold text-[#111214] hover:bg-[#f0b254] cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                        <span>Stop &amp; Analyze</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStopRecording(true)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#393f4b] px-3 text-xs text-[#a0a6b3] hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <Mic className="h-7 w-7 text-[#e5a13d]" aria-hidden="true" />
                    <p className="mt-3 text-sm font-medium text-[#f1f2f5]">
                      Record live audio directly from your microphone
                    </p>
                    <p className="mt-1 max-w-md text-xs text-[#6f7685]">
                      Capture a chord progression on guitar, piano, or voice and automatically detect its key, tempo, chords, and capo shapes.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleStartRecording()}
                      className="mt-5 inline-flex h-9 items-center gap-2 rounded-md bg-[#e5a13d] px-4 text-xs font-semibold text-[#111214] hover:bg-[#f0b254] cursor-pointer"
                    >
                      <Mic className="h-3.5 w-3.5" />
                      <span>Start Recording</span>
                    </button>
                  </>
                )}
              </div>
            )}

            {importTab === 'youtube' && (
              <form
                onSubmit={(e) => void handleImportFromYouTube(e)}
                className="flex flex-col gap-3 rounded-lg border border-[#2a2e37] bg-[#16181e] p-5"
              >
                <div>
                  <p className="text-sm font-medium text-[#f1f2f5]">
                    Import from YouTube video URL
                  </p>
                  <p className="mt-1 text-xs text-[#6f7685]">
                    Paste a YouTube song link for automatic key, tempo (BPM), full chord overview, capo finder, and optional synced guitar fretboard with a synthesized guide track.
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    disabled={analyzing}
                    className="h-9 flex-1 rounded-md border border-[#2a2e37] bg-[#111214] px-3 font-mono text-xs text-[#f1f2f5] placeholder:text-[#565d6c] focus:border-[#e5a13d] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={analyzing || !youtubeUrl.trim()}
                    className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-[#e5a13d] px-4 text-xs font-semibold text-[#111214] hover:bg-[#f0b254] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {analyzing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <>
                        <Youtube className="h-3.5 w-3.5" />
                        <span>Detect Chords</span>
                      </>
                    )}
                  </button>
                </div>
                {analyzing ? (
                  <p className="text-[11px] text-[#e5a13d]">{analysisLabel}</p>
                ) : (
                  <p className="text-[11px] text-[#6f7685]">
                    Supports youtube.com/watch, youtu.be, youtube.com/shorts, and music.youtube.com links.
                  </p>
                )}
              </form>
            )}

            {importTab === 'url' && (
              <form
                onSubmit={(e) => void handleImportFromUrl(e)}
                className="flex flex-col gap-3 rounded-lg border border-[#2a2e37] bg-[#16181e] p-5"
              >
                <div>
                  <p className="text-sm font-medium text-[#f1f2f5]">Import from direct audio URL</p>
                  <p className="mt-1 text-xs text-[#6f7685]">
                    Paste a public link to an MP3, WAV, M4A, OGG, or WebM audio file hosted with CORS enabled.
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={audioUrl}
                    onChange={(e) => setAudioUrl(e.target.value)}
                    placeholder="https://example.com/song.mp3"
                    disabled={analyzing}
                    className="h-9 flex-1 rounded-md border border-[#2a2e37] bg-[#111214] px-3 font-mono text-xs text-[#f1f2f5] placeholder:text-[#565d6c] focus:border-[#e5a13d] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={analyzing || !audioUrl.trim()}
                    className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-[#e5a13d] px-4 text-xs font-semibold text-[#111214] hover:bg-[#f0b254] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {analyzing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Loading...</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" />
                        <span>Import &amp; Analyze</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {importTab === 'demo' && (
              <div>
                <p className="mb-3 text-xs text-[#6f7685]">
                  Synthesizes real stereo audio in your browser and runs each track through the full FFT chromagram &amp; chord detector.
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {DEMO_TRACKS.map((track) => (
                    <button
                      key={track.id}
                      type="button"
                      disabled={analyzing}
                      onClick={() => void handleLoadDemo(track)}
                      className="flex items-center justify-between rounded-lg border border-[#2a2e37] bg-[#181a1f] px-3.5 py-3 text-left transition-colors hover:border-[#e5a13d] disabled:opacity-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileAudio className="h-4 w-4 text-[#e5a13d] shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <span className="block truncate text-sm font-medium text-[#f1f2f5]">
                            {track.title}
                          </span>
                          <span className="block truncate text-[11px] text-[#6f7685]">
                            {track.subtitle}
                          </span>
                        </div>
                      </div>
                      <span className="ml-3 text-xs font-medium text-[#a0a6b3] whitespace-nowrap">
                        Analyze
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {error && <p className="mt-4 text-xs text-[#e57373]">{error}</p>}

        {/* Full Analysis Output View */}
        {result && (
          <div className="mt-6 space-y-6">
            {/* Summary Strip & Playback Transport */}
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#e5a13d] px-4 text-sm font-semibold text-[#111214] hover:bg-[#f0b254] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-4 w-4 fill-current" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-current" />
                      <span>Play &amp; Sync</span>
                    </>
                  )}
                </button>

                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#f1f2f5]">
                    {result.fileName}
                  </p>
                  <p className="font-mono text-xs text-[#6f7685] tabular-nums">
                    {formatTime(currentTime)} / {formatTime(result.duration)} · Key:{' '}
                    {getNoteName(effectiveKeyRoot, notePref)}{' '}
                    {result.keyMode === 'major' ? 'Major' : 'Minor'}
                    {capo > 0 && overviewInstrument !== 'piano'
                      ? ` → plays ${getNoteName(((effectiveKeyRoot - capo) % 12 + 12) % 12, notePref)} ${result.keyMode === 'major' ? 'Major' : 'Minor'} (Capo ${capo})`
                      : ''}
                    {transpose !== 0 ? ` · Transpose ${transpose > 0 ? `+${transpose}` : transpose}` : ''} ·{' '}
                    {result.bpm} BPM · {uniqueAudioChords.length} unique chords
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <ChordVolumeControl
                  volume={volume}
                  muted={soundMuted}
                  onChangeVolume={onChangeVolume}
                  onToggleMute={onToggleMute}
                  label="Chord Sound"
                />

                <button
                  type="button"
                  onClick={onToggleSimplify}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    simplifyMode
                      ? 'border-[#e5a13d] bg-[#e5a13d]/15 text-[#e5a13d]'
                      : 'border-[#2a2e37] bg-[#111214] text-[#a0a6b3] hover:border-[#393f4b] hover:text-[#f1f2f5]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{simplifyMode ? 'Simplified' : 'Simplify'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowFretboard((v) => !v)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showFretboard
                      ? 'border-[#5f97de] bg-[#5f97de]/15 text-[#98c1f5]'
                      : 'border-[#2a2e37] bg-[#111214] text-[#a0a6b3] hover:border-[#393f4b] hover:text-[#f1f2f5]'
                  }`}
                >
                  <Guitar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{showFretboard ? 'Hide Fretboard' : 'Guitar Fretboard'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyAudioChart}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#111214] px-3 text-xs font-medium text-[#a0a6b3] hover:text-[#f1f2f5] whitespace-nowrap shrink-0 cursor-pointer"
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
                  onClick={handleExportAudioMidi}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#111214] px-3 text-xs font-medium text-[#a0a6b3] hover:text-[#f1f2f5] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>MIDI</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const sheet = buildAudioSheetData();
                    if (sheet) downloadChordSheetPng(sheet);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#111214] px-3 text-xs font-medium text-[#a0a6b3] hover:text-[#f1f2f5] whitespace-nowrap shrink-0 cursor-pointer"
                  title="Download high-resolution PNG chord sheet"
                >
                  <ImageDown className="h-3.5 w-3.5" />
                  <span>PNG</span>
                </button>

                {onPrintChordSheet && (
                  <button
                    type="button"
                    onClick={() => {
                      const sheet = buildAudioSheetData();
                      if (sheet) onPrintChordSheet(sheet);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#111214] px-3 text-xs font-medium text-[#a0a6b3] hover:text-[#f1f2f5] whitespace-nowrap shrink-0 cursor-pointer"
                    title="Print or save as PDF chord sheet"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>PDF</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSendToBuilder}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#20232a] px-3.5 text-xs font-medium text-[#f1f2f5] hover:bg-[#2a2e37] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#e5a13d]" />
                  <span>Send to Builder</span>
                </button>

                <button
                  type="button"
                  onClick={handleSuggestMatching}
                  disabled={aiLoading}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#393f4b] bg-[#14161a] px-3.5 text-xs font-medium text-[#c5d7f2] hover:border-[#5f97de] hover:text-white disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {aiLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5 text-[#5f97de]" />
                  )}
                  <span>
                    {aiLoading
                      ? 'Suggesting...'
                      : aiSuggestions
                        ? 'Refresh Suggestions'
                        : 'Suggest Matching Chords'}
                  </span>
                </button>
              </div>
            </div>

            {/* YouTube Synced Video Preview & Live Chord Detection HUD */}
            {activeTrack?.youtube && (
              <YouTubeSyncPlayer
                videoId={activeTrack.youtube.videoId}
                title={activeTrack.youtube.title}
                author={activeTrack.youtube.author}
                summary={activeTrack.youtube.summary}
                sourceLabel={activeTrack.youtube.sourceLabel}
                suggestedCapo={activeTrack.youtube.suggestedCapo}
                activeCapo={capo}
                tuning={tuning}
                notePref={notePref}
                overviewInstrument={overviewInstrument}
                segments={effectiveSegments}
                chartDuration={result.duration}
                activeSegIdx={activeSegIdx}
                showVideo={showYouTubeVideo}
                onToggleShowVideo={() => setShowYouTubeVideo((v) => !v)}
                onApplyCapo={(c) => {
                  onChangeCapo(c);
                  setFretboardVoicingIdx(0);
                }}
                onVideoPlayingChange={handleYouTubeVideoPlayingChange}
                onSyncTime={handleYouTubeTimeSync}
                seekRequest={ytSeekRequest}
                volume={volume}
                soundMuted={soundMuted}
                onChangeVolume={onChangeVolume}
                onToggleMute={onToggleMute}
                chimeWithVideo={chimeWithVideo}
                onToggleChimeWithVideo={() => setChimeWithVideo((v) => !v)}
              />
            )}

            {/* Waveform Scrubber + Live 12-Bin Pitch Chromagram */}
            <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
              <div className="min-w-0 rounded-lg bg-[#121418] p-4">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6f7685]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>Waveform (click to seek)</span>
                    <span className="font-mono text-[#a0a6b3] tabular-nums">
                      {activeSeg
                        ? (() => {
                            const sounding = getChordName(activeSeg.root, activeSeg.effQuality, notePref);
                            if (capo <= 0) return `· Now: ${sounding}`;
                            const shape = getChordName(
                              ((activeSeg.root - capo) % 12 + 12) % 12,
                              activeSeg.effQuality,
                              notePref
                            );
                            return overviewInstrument !== 'piano'
                              ? `· Now: ${shape} (sounds ${sounding})`
                              : `· Now: ${sounding} (capo ${shape})`;
                          })()
                        : '· Ready'}
                    </span>
                  </div>

                  {/* Scroll Left / Right + Auto-Scroll + Timeline Zoom */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex items-center rounded-md border border-[#2a2e37] bg-[#181a1f] p-0.5">
                      <button
                        type="button"
                        onClick={() => handleScrollTimeline('left')}
                        aria-label="Scroll waveform left"
                        title="Scroll waveform & chords left"
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-[#a0a6b3] hover:bg-[#2a2e37] hover:text-[#f1f2f5] cursor-pointer"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScrollTimeline('right')}
                        aria-label="Scroll waveform right"
                        title="Scroll waveform & chords right"
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-[#a0a6b3] hover:bg-[#2a2e37] hover:text-[#f1f2f5] cursor-pointer"
                      >
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setAutoScroll((v) => !v)}
                      title="Automatically scroll waveform and active chord to the left while playing"
                      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        autoScroll
                          ? 'border-[#e5a13d]/70 bg-[#e5a13d]/15 text-[#e5a13d]'
                          : 'border-[#2a2e37] bg-[#181a1f] text-[#8a92a1] hover:text-[#f1f2f5]'
                      }`}
                    >
                      <ArrowLeftToLine className="h-3 w-3" aria-hidden="true" />
                      <span>Auto-Scroll</span>
                    </button>

                    <div
                      className="inline-flex items-center rounded-md border border-[#2a2e37] bg-[#181a1f] p-0.5"
                      aria-label="Waveform zoom level"
                    >
                      {[1, 2, 3, 4].map((z) => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => setTimelineZoom(z)}
                          className={`h-6 rounded px-1.5 font-mono text-[10.5px] transition-colors cursor-pointer ${
                            timelineZoom === z
                              ? 'bg-[#2a2e37] text-[#e5a13d]'
                              : 'text-[#6f7685] hover:text-[#f1f2f5]'
                          }`}
                        >
                          {z}×
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Unified Horizontally Scrollable Waveform + Synced Chord Indication Lane */}
                <div
                  ref={timelineScrollRef}
                  className="studio-scroll overflow-x-auto rounded-md border border-[#22262e] bg-[#0f1115] pb-1.5"
                >
                  <div style={{ width: `${timelineContentW}px` }} className="relative select-none">
                    {/* Synced chord label track aligned directly above waveform bars */}
                    {effectiveSegments.length > 0 && result.duration > 0 && (
                      <div className="relative h-7 border-b border-[#22262e] bg-[#14171d]">
                        {effectiveSegments.map((seg, idx) => {
                          const leftPct = (seg.startTime / result.duration) * 100;
                          const widthPct = Math.max(
                            0.5,
                            ((seg.endTime - seg.startTime) / result.duration) * 100
                          );
                          const isCurrent = idx === activeSegIdx;
                          const info = buildChordDisplayInfo(
                            seg.root,
                            seg.effQuality,
                            seg.quality,
                            capo,
                            overviewInstrument,
                            notePref
                          );
                          return (
                            <button
                              key={`lane-${seg.id}`}
                              type="button"
                              onClick={() => handleSeek(seg.startTime, true)}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              title={`${info.displayName} (${formatTime(seg.startTime)}–${formatTime(seg.endTime)})`}
                              className={`absolute top-0 bottom-0 flex items-center overflow-hidden border-r border-[#2a2e37] px-2 text-left transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'bg-[#e5a13d]/22 text-[#e5a13d]'
                                  : 'text-[#a0a6b3] hover:bg-[#1e222b] hover:text-[#f1f2f5]'
                              }`}
                            >
                              <span className="truncate font-display text-xs font-semibold leading-none">
                                {info.displayName}
                              </span>
                              {seg.section && (
                                <span className="ml-1.5 hidden truncate text-[9.5px] font-medium text-[#98c1f5] sm:inline">
                                  {seg.section}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <canvas
                      ref={canvasRef}
                      onClick={handleCanvasClick}
                      style={{ width: `${timelineContentW}px`, height: '108px' }}
                      className="block cursor-pointer"
                      aria-label="Audio waveform timeline"
                    />
                  </div>
                </div>

                {/* Editable Timeline Bar Strip */}
                {effectiveSegments.length > 0 && (
                  <div className="mt-3 border-t border-[#22262e] pt-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6f7685]">
                      <span className="inline-flex items-center gap-1.5">
                        <Pencil className="h-3 w-3 text-[#e5a13d]" aria-hidden="true" />
                        <span>Click a bar to edit, split, or merge chords</span>
                      </span>
                      <div className="flex items-center gap-2">
                        {activeTrack?.hasEdits && (
                          <button
                            type="button"
                            onClick={handleResetSegmentEdits}
                            className="inline-flex items-center gap-1 text-[#a0a6b3] hover:text-[#e5a13d] cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Reset to detected</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      ref={barStripScrollRef}
                      className="studio-scroll relative flex gap-1.5 overflow-x-auto pb-1.5"
                    >
                      {effectiveSegments.map((seg, idx) => {
                        const isSel = idx === selectedEditIdx;
                        const isPlayingBar = idx === activeSegIdx;
                        const labelInfo = buildChordDisplayInfo(
                          seg.root,
                          seg.effQuality,
                          seg.quality,
                          capo,
                          overviewInstrument,
                          notePref
                        );
                        return (
                          <button
                            key={seg.id}
                            ref={(el) => {
                              barButtonRefs.current[idx] = el;
                            }}
                            type="button"
                            onClick={() => handleSeek(seg.startTime, true)}
                            className={`flex min-w-[82px] flex-col rounded-md border px-2.5 py-1.5 text-left transition-colors shrink-0 cursor-pointer ${
                              isPlayingBar
                                ? 'border-[#e5a13d] bg-[#e5a13d]/20 text-[#f1f2f5] ring-1 ring-[#e5a13d]/40'
                                : isSel
                                  ? 'border-[#e5a13d]/70 bg-[#e5a13d]/10 text-[#f1f2f5]'
                                  : 'border-[#2a2e37] bg-[#181a1f] text-[#a0a6b3] hover:border-[#3c4352] hover:text-[#f1f2f5]'
                            }`}
                          >
                            <span
                              className={`font-display text-sm font-semibold leading-tight ${
                                isPlayingBar ? 'text-[#e5a13d]' : ''
                              }`}
                            >
                              {labelInfo.displayName}
                            </span>
                            {seg.section && (
                              <span className="mt-0.5 text-[9.5px] font-medium text-[#98c1f5] leading-tight">
                                {seg.section}
                              </span>
                            )}
                            <span className="mt-0.5 font-mono text-[9.5px] text-[#6f7685] tabular-nums">
                              {formatTime(seg.startTime)}–{formatTime(seg.endTime)}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Selected Bar Controls */}
                    {selectedEditIdx >= 0 && effectiveSegments[selectedEditIdx] && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-md border border-[#2a2e37] bg-[#181a1f] px-3 py-2 text-xs">
                        <span className="font-mono text-[11px] text-[#6f7685] tabular-nums">
                          Bar {selectedEditIdx + 1}
                        </span>

                        <select
                          aria-label="Edit bar root note"
                          value={effectiveSegments[selectedEditIdx].root}
                          onChange={(e) =>
                            handleEditSegment(
                              selectedEditIdx,
                              Number(e.target.value),
                              effectiveSegments[selectedEditIdx].quality
                            )
                          }
                          className="h-7 rounded border border-[#2a2e37] bg-[#111214] px-2 font-mono text-xs text-[#f1f2f5] focus:border-[#e5a13d] focus:outline-none cursor-pointer"
                        >
                          {Array.from({ length: 12 }, (_, pc) => (
                            <option key={pc} value={pc}>
                              {getNoteName(pc, notePref)}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Edit bar chord quality"
                          value={effectiveSegments[selectedEditIdx].quality}
                          onChange={(e) =>
                            handleEditSegment(
                              selectedEditIdx,
                              effectiveSegments[selectedEditIdx].root,
                              e.target.value as ChordQualityId
                            )
                          }
                          className="h-7 rounded border border-[#2a2e37] bg-[#111214] px-2 text-xs text-[#f1f2f5] focus:border-[#e5a13d] focus:outline-none cursor-pointer"
                        >
                          {CHORD_QUALITIES.map((q) => (
                            <option key={q.id} value={q.id}>
                              {q.label} {q.symbol ? `(${q.symbol})` : '(Major)'}
                            </option>
                          ))}
                        </select>

                        <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                          <button
                            type="button"
                            onClick={() => handleSplitSegment(selectedEditIdx)}
                            disabled={
                              effectiveSegments[selectedEditIdx].endTime -
                                effectiveSegments[selectedEditIdx].startTime <
                              0.4
                            }
                            className="inline-flex h-7 items-center gap-1 rounded border border-[#2a2e37] bg-[#111214] px-2 text-[11px] font-medium text-[#a0a6b3] hover:border-[#e5a13d] hover:text-[#e5a13d] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            title="Split bar into two at the playhead or midpoint"
                          >
                            <Scissors className="h-3 w-3" />
                            <span>Split</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleMergeSegment(selectedEditIdx, 'left')}
                            disabled={selectedEditIdx <= 0}
                            className="inline-flex h-7 items-center gap-1 rounded border border-[#2a2e37] bg-[#111214] px-2 text-[11px] font-medium text-[#a0a6b3] hover:border-[#e5a13d] hover:text-[#e5a13d] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            title="Merge this bar with the previous bar"
                          >
                            <Merge className="h-3 w-3" />
                            <span>Merge ←</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleMergeSegment(selectedEditIdx, 'right')}
                            disabled={selectedEditIdx >= effectiveSegments.length - 1}
                            className="inline-flex h-7 items-center gap-1 rounded border border-[#2a2e37] bg-[#111214] px-2 text-[11px] font-medium text-[#a0a6b3] hover:border-[#e5a13d] hover:text-[#e5a13d] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            title="Merge this bar with the next bar"
                          >
                            <Merge className="h-3 w-3" />
                            <span>Merge →</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteSegment(selectedEditIdx)}
                            disabled={effectiveSegments.length <= 1}
                            className="inline-flex h-7 items-center gap-1 rounded border border-[#2a2e37] bg-[#111214] px-2 text-[11px] font-medium text-[#a0a6b3] hover:border-[#e57373] hover:text-[#e57373] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                            title="Delete bar and extend neighbor"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 12-Pitch Class Chromagram Meter + Real-Time FFT Detection */}
              <div className="rounded-lg bg-[#121418] p-4">
                <div className="mb-3 flex items-center justify-between gap-2 text-[11px] text-[#6f7685]">
                  <span>Pitch class energy</span>
                  {isPlaying && liveDetected ? (
                    <span className="inline-flex items-center gap-1.5 font-mono text-[#e5a13d] tabular-nums">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#e5a13d] animate-pulse" />
                      Live FFT: {getChordName(liveDetected.root, liveDetected.quality, notePref)}{' '}
                      · {Math.round(liveDetected.confidence * 100)}%
                    </span>
                  ) : isPlaying ? (
                    <span className="font-mono text-[#7c8391]">Analyzing live FFT...</span>
                  ) : (
                    <span className="font-mono">12-bin chroma</span>
                  )}
                </div>
                <div className="grid h-[100px] grid-cols-12 items-end gap-1">
                  {liveChroma.map((val, pc) => {
                    const isChordRoot =
                      isPlaying && liveDetected
                        ? liveDetected.root === pc
                        : Boolean(activeSeg && activeSeg.root === pc);
                    const pct = Math.max(6, Math.min(100, Math.round(val * 100)));
                    return (
                      <div key={pc} className="flex h-full flex-col items-center justify-end gap-1">
                        <div className="flex w-full flex-1 items-end">
                          <div
                            className={`w-full rounded-t-sm transition-transform duration-100 origin-bottom ${
                              isChordRoot
                                ? 'bg-[#e5a13d]'
                                : val > 0.55
                                  ? 'bg-[#5f97de]'
                                  : 'bg-[#343a46]'
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[9px] text-[#7c8391]">
                          {getNoteName(pc, notePref)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Capo, Tuning & Playability Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#2a2e37] bg-[#121418] px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-[#a0a6b3]">
                  <span className="text-[#6f7685]">Capo</span>
                  <select
                    value={capo}
                    onChange={(e) => {
                      onChangeCapo(Number(e.target.value));
                      setFretboardVoicingIdx(0);
                    }}
                    className="h-8 rounded-md border border-[#2a2e37] bg-[#181a1f] px-2.5 font-mono text-xs text-[#f1f2f5] tabular-nums focus:border-[#e5a13d] focus:outline-none cursor-pointer"
                  >
                    {Array.from({ length: 10 }, (_, c) => (
                      <option key={c} value={c}>
                        {c === 0 ? 'None (Open)' : `Fret ${c}`}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 text-[#a0a6b3]">
                  <span className="text-[#6f7685]">Tuning</span>
                  <select
                    value={tuning.id}
                    onChange={(e) => {
                      const found = GUITAR_TUNINGS.find((t) => t.id === e.target.value);
                      if (found) {
                        onChangeTuning(found);
                        setFretboardVoicingIdx(0);
                      }
                    }}
                    className="h-8 rounded-md border border-[#2a2e37] bg-[#181a1f] px-2.5 text-xs text-[#f1f2f5] focus:border-[#e5a13d] focus:outline-none cursor-pointer"
                  >
                    {GUITAR_TUNINGS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label} ({t.labels.join('')})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex items-center gap-1 rounded-md border border-[#2a2e37] bg-[#181a1f] px-1">
                  <span className="px-1.5 text-[11px] text-[#6f7685]">Transpose</span>
                  <button
                    type="button"
                    onClick={() => setTranspose((t) => Math.max(-11, t - 1))}
                    className="h-7 w-7 rounded font-mono text-xs text-[#a0a6b3] hover:bg-[#242832] hover:text-white cursor-pointer"
                    title="Transpose down 1 semitone"
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    onClick={() => setTranspose(0)}
                    className="min-w-[30px] h-7 rounded px-1 font-mono text-xs text-[#f1f2f5] tabular-nums hover:bg-[#242832] cursor-pointer"
                    title="Reset transpose"
                  >
                    {transpose > 0 ? `+${transpose}` : transpose}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTranspose((t) => Math.min(11, t + 1))}
                    className="h-7 w-7 rounded font-mono text-xs text-[#a0a6b3] hover:bg-[#242832] hover:text-white cursor-pointer"
                    title="Transpose up 1 semitone"
                  >
                    +1
                  </button>
                </div>

                {difficulty && (
                  <span className="text-[#a0a6b3]">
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
                )}
              </div>

              {capoRec && capoRec.capo !== capo && capoRec.openCount > 0 && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-[#a0a6b3]">
                    Easier open shapes at{' '}
                    <strong className="font-semibold text-[#f1f2f5]">
                      {capoRec.capo === 0 ? 'no capo' : `Capo ${capoRec.capo}`}
                    </strong>{' '}
                    <span className="text-[#6f7685]">
                      ({capoRec.openCount}/{capoRec.totalUnique} open: {capoRec.shapes.slice(0, 4).join(' · ')})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeCapo(capoRec.capo);
                      setFretboardVoicingIdx(0);
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[#393f4b] bg-[#20232a] px-2.5 text-[11px] font-medium text-[#f1f2f5] hover:border-[#e5a13d] hover:text-[#e5a13d] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Check className="h-3 w-3" />
                    <span>{capoRec.capo === 0 ? 'Remove Capo' : `Use Capo ${capoRec.capo}`}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Full Song Chord Overview */}
            <div className="border-t border-[#2a2e37] pt-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#f1f2f5]">
                    Full Chord Overview
                  </h3>
                  <p className="mt-0.5 text-xs text-[#6f7685]">
                    {capo > 0 && overviewInstrument !== 'piano'
                      ? `Showing Capo ${capo} finger-shape chord names (with sounding chords alongside)`
                      : capo > 0 && overviewInstrument === 'piano'
                        ? `Showing concert pitch chord names for piano (with Capo ${capo} shapes alongside)`
                        : 'Click any chord card to jump the song playhead and audition its voicing'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Both / Guitar / Piano / Names Only Toggle */}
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
                        onClick={() => setOverviewInstrument(opt.id)}
                        className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          overviewInstrument === opt.id
                            ? 'bg-[#2a2e37] text-[#e5a13d]'
                            : 'text-[#6f7685] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Unique vs Full Order Toggle */}
                  <div className="flex items-center rounded-md bg-[#111214] p-0.5">
                    <button
                      type="button"
                      onClick={() => setOverviewMode('unique')}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        overviewMode === 'unique'
                          ? 'bg-[#2a2e37] text-[#f1f2f5]'
                          : 'text-[#6f7685] hover:text-white'
                      }`}
                    >
                      Unique ({uniqueAudioChords.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setOverviewMode('sequence')}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        overviewMode === 'sequence'
                          ? 'bg-[#2a2e37] text-[#f1f2f5]'
                          : 'text-[#6f7685] hover:text-white'
                      }`}
                    >
                      Full Order ({effectiveSegments.length})
                    </button>
                  </div>
                </div>
              </div>

              <div
                className={`grid ${
                  overviewInstrument === 'names'
                    ? 'grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5'
                    : 'grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4'
                }`}
              >
                {overviewItems.map((item) => {
                  const soundingName = getChordName(item.root, item.quality, notePref);
                  const origName = getChordName(item.root, item.originalQuality, notePref);
                  const capoShapeRoot = ((item.root - capo) % 12 + 12) % 12;
                  const capoShapeName = getChordName(capoShapeRoot, item.quality, notePref);
                  const showCapoAsPrimary = capo > 0 && overviewInstrument !== 'piano';
                  const displayName = showCapoAsPrimary ? capoShapeName : soundingName;
                  const displayRoot = showCapoAsPrimary ? capoShapeRoot : item.root;
                  const notes = getChordPitchClasses(displayRoot, item.quality).map((pc) =>
                    getNoteName(pc, notePref)
                  );
                  const voicing = getGuitarVoicings(item.root, item.quality, tuning, capo)[0];
                  const isOpen = isOpenFriendlyShape(voicing);

                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleSeek(item.seekTime, true)}
                      className={`group flex flex-col justify-between rounded-lg border p-4 text-left transition-colors duration-150 cursor-pointer ${
                        item.isActive
                          ? 'border-[#e5a13d] bg-[#e5a13d]/10'
                          : 'border-[#2a2e37] bg-[#121418] hover:border-[#3c4352]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#6f7685]">
                        <span className="font-mono tabular-nums">{item.meta}</span>
                        <span className={isOpen ? 'text-[#49b07e]' : 'text-[#8a92a1]'}>
                          {isOpen ? 'Open' : 'Barre'}
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span
                            className={`font-display text-2xl font-semibold tracking-tight ${
                              item.isActive ? 'text-[#e5a13d]' : 'text-[#f1f2f5] group-hover:text-[#e5a13d]'
                            }`}
                          >
                            {displayName}
                          </span>
                          {item.wasSimplified && (
                            <span className="font-mono text-[11px] text-[#6f7685] line-through">
                              {showCapoAsPrimary
                                ? getChordName(capoShapeRoot, item.originalQuality, notePref)
                                : origName}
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

                      {overviewInstrument !== 'names' && (
                        <div className="mt-3.5 border-t border-[#22262e] pt-3">
                          {overviewInstrument === 'both' && (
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

                          {overviewInstrument === 'guitar' && (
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

                          {overviewInstrument === 'piano' && (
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
            </div>

            {/* Optional Interactive Guitar Fretboard synced inside Audio Import */}
            {showFretboard && activeSeg && (
              <div className="border-t border-[#2a2e37] pt-5">
                <GuitarFretboard
                  root={activeSeg.root}
                  quality={activeSeg.effQuality}
                  notePref={notePref}
                  tuning={tuning}
                  capo={capo}
                  voicings={activeGuitarVoicings}
                  voicingIndex={fretboardVoicingIdx}
                  activeMidiNotes={activeGuitarMidi}
                  isManualMode={false}
                  onChangeTuning={(t) => {
                    onChangeTuning(t);
                    setFretboardVoicingIdx(0);
                  }}
                  onChangeCapo={(c) => {
                    onChangeCapo(c);
                    setFretboardVoicingIdx(0);
                  }}
                  onChangeVoicingIndex={setFretboardVoicingIdx}
                  onPluckNote={onPluckGuitarNote}
                  onStrumVoicing={() => {
                    const v =
                      activeGuitarVoicings[
                        fretboardVoicingIdx % Math.max(1, activeGuitarVoicings.length)
                      ];
                    if (v) {
                      const midis: number[] = [];
                      v.frets.forEach((f, si) => {
                        if (f >= 0) midis.push(tuning.midi[si] + capo + f);
                      });
                      audioEngine.playChord(midis, {
                        timbre: 'guitar',
                        style: 'strum-down',
                        duration: 2.1,
                      });
                    }
                  }}
                />
              </div>
            )}

            {/* AI Suggested Matching Progressions */}
            {aiError && <p className="text-xs text-[#e57373]">{aiError}</p>}

            {aiLoading && !aiSuggestions && (
              <div className="border-t border-[#2a2e37] pt-5">
                <div className="flex items-center gap-2.5 text-xs text-[#a0a6b3]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#5f97de]" />
                  <span>Analyzing harmony and suggesting matching chord progressions...</span>
                </div>
              </div>
            )}

            {aiSuggestions && (
              <div className="border-t border-[#2a2e37] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-[#5f97de]" />
                    <h3 className="font-display text-sm font-semibold text-[#f1f2f5]">
                      Suggested Matching Progressions
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={handleSuggestMatching}
                    disabled={aiLoading}
                    className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#2a2e37] px-2.5 text-[11px] font-medium text-[#a0a6b3] hover:border-[#5f97de] hover:text-[#f1f2f5] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {aiLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3 w-3" />
                    )}
                    <span>{aiLoading ? 'Updating...' : 'Refresh'}</span>
                  </button>
                </div>

                <p className="mt-2 text-xs text-[#a0a6b3]">
                  <strong className="font-semibold text-[#f1f2f5]">Harmonic read:</strong>{' '}
                  {aiSuggestions.harmonicSummary}
                  {aiSuggestions.capoTip ? ` · ${aiSuggestions.capoTip}` : ''}
                </p>

                <div className="mt-4 grid gap-4 md:grid-cols-3">
                  {aiSuggestions.suggestions.map((sug, i) => (
                    <div
                      key={`${sug.title}-${i}`}
                      className="flex flex-col justify-between rounded-lg border border-[#2a2e37] bg-[#121418] p-4"
                    >
                      <div>
                        <p className="text-xs text-[#6f7685]">{sug.style}</p>
                        <h4 className="mt-0.5 font-display text-base font-semibold text-[#f1f2f5]">
                          {sug.title}
                        </h4>
                        <p className="mt-2 font-mono text-sm font-medium text-[#e5a13d]">
                          {sug.chords.join('  ·  ')}
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-[#a0a6b3]">
                          {sug.whyItWorks}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center gap-2 border-t border-[#22262e] pt-3">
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
                          onClick={() => {
                            const mapped: ProgressionSlot[] = [];
                            sug.chords.forEach((sym) => {
                              const parsed = parseChordSymbol(sym);
                              if (parsed) {
                                mapped.push({
                                  id: createSlotId(),
                                  root: parsed.root,
                                  quality: parsed.quality,
                                  beats: 4,
                                });
                              }
                            });
                            if (mapped.length > 0) {
                              onSendToBuilder(mapped, effectiveKeyRoot, result.keyMode, result.bpm);
                              document
                                .getElementById('progression')
                                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }
                          }}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#393f4b] px-3 text-xs font-medium text-[#a0a6b3] hover:border-[#e5a13d] hover:text-[#e5a13d] cursor-pointer"
                        >
                          <span>Use Progression</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
