'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { motion } from 'motion/react';
import { Guitar } from 'lucide-react';
import {
  ChordQualityId,
  GUITAR_TUNINGS,
  GuitarTuning,
  NotePreference,
  PROGRESSION_PRESETS,
  ProgressionSlot,
  createSlotId,
  getChordName,
  getDiatonicChords,
  getGuitarVoicings,
  getPianoChordMidi,
  identifyChordFromMidi,
  simplifyChordQuality,
} from '@/lib/musicTheory';
import {
  ArpPatternId,
  ArpRateId,
  InstrumentTimbre,
  PlayStyle,
  audioEngine,
} from '@/lib/audioEngine';
import { LiveMicDetector } from '@/lib/audioAnalyzer';
import type { ChordSheetExportData } from '@/lib/chordSheetExport';
import StudioHeader, { WorkspaceTab } from './StudioHeader';
import ChordStage from './ChordStage';
import PianoKeyboard from './PianoKeyboard';
import GuitarFretboard from './GuitarFretboard';
import ChordOverview from './ChordOverview';
import ProgressionBuilder from './ProgressionBuilder';
import AudioImporter from './AudioImporter';
import ChordLibrary, { SavedProgression } from './ChordLibrary';
import PrintableChordSheet from './PrintableChordSheet';

const STORAGE_KEY = 'fret_ivory_saved_progressions_v1';

// Computer keyboard bindings -> MIDI notes (C4 octave)
const COMPUTER_KEY_TO_MIDI: Record<string, number> = {
  a: 60,
  w: 61,
  s: 62,
  e: 63,
  d: 64,
  f: 65,
  t: 66,
  g: 67,
  y: 68,
  h: 69,
  u: 70,
  j: 71,
  k: 72,
  o: 73,
  l: 74,
};

export default function ChordStudioApp() {
  // Primary chord explorer state
  const [root, setRoot] = useState<number>(0); // C
  const [quality, setQuality] = useState<ChordQualityId>('maj7');
  const [bass, setBass] = useState<number | undefined>(undefined);
  const [notePref, setNotePref] = useState<NotePreference>('sharp');
  const [quickTransposeOffset, setQuickTransposeOffset] = useState<number>(0);
  const [quickTransposeOrigin, setQuickTransposeOrigin] = useState<{
    root: number;
    quality: ChordQualityId;
    bass?: number;
  } | null>(null);

  // Key context
  const [keyRoot, setKeyRoot] = useState<number>(0);
  const [keyMode, setKeyMode] = useState<'major' | 'minor'>('major');

  // Audio feedback controls
  const [timbre, setTimbre] = useState<InstrumentTimbre>('piano');
  const [playStyle, setPlayStyle] = useState<PlayStyle>('strum-down');
  const [arpPattern, setArpPattern] = useState<ArpPatternId>('travis');
  const [arpRate, setArpRate] = useState<ArpRateId>('eighth');
  const [volume, setVolume] = useState<number>(0.72);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const lastNonZeroVolumeRef = useRef<number>(0.72);

  // Workspace tab & stage fretboard toggle
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');
  const [showStageFretboard, setShowStageFretboard] = useState<boolean>(false);
  const [printData, setPrintData] = useState<ChordSheetExportData | null>(null);

  // Guitar & Piano voicing controls
  const [tuning, setTuning] = useState<GuitarTuning>(GUITAR_TUNINGS[0]);
  const [capo, setCapo] = useState<number>(0);
  const [voicingIndex, setVoicingIndex] = useState<number>(0);
  const [pianoInversion, setPianoInversion] = useState<number>(0);
  const [pianoSpread, setPianoSpread] = useState<'close' | 'open'>('close');
  const [simplifyMode, setSimplifyMode] = useState<boolean>(false);

  // Manual reverse-detection state
  const [manualNotes, setManualNotes] = useState<number[]>([]);
  const isManualMode = manualNotes.length > 0;

  // Live microphone detector state
  const [isMicActive, setIsMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const micDetectorRef = useRef<LiveMicDetector | null>(null);

  // Progression builder state
  const [slots, setSlots] = useState<ProgressionSlot[]>(() =>
    PROGRESSION_PRESETS[1].chords.map((c, idx) => ({
      id: `init-slot-${idx}`,
      root: c.root,
      quality: c.quality,
      beats: c.beats,
    }))
  );
  const [bpm, setBpm] = useState<number>(84);
  const [loop, setLoop] = useState<boolean>(true);
  const [metronome, setMetronome] = useState<boolean>(false);
  const [isProgPlaying, setIsProgPlaying] = useState<boolean>(false);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [audioSynced, setAudioSynced] = useState<boolean>(false);

  // Saved progressions in localStorage
  const [savedProgressions, setSavedProgressions] = useState<SavedProgression[]>([]);

  const playbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const metroTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const isProgPlayingRef = useRef<boolean>(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SavedProgression[];
          if (Array.isArray(parsed)) setSavedProgressions(parsed);
        }
      } catch {
        // Ignore storage read errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const persistSaved = useCallback((next: SavedProgression[]) => {
    setSavedProgressions(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }, []);

  // Derive active chord & piano/guitar MIDI notes
  const detectedManual = useMemo(
    () => (isManualMode ? identifyChordFromMidi(manualNotes, notePref) : null),
    [isManualMode, manualNotes, notePref]
  );

  const rawDisplayedRoot = detectedManual ? detectedManual.root : root;
  const rawDisplayedQuality = detectedManual ? detectedManual.quality : quality;
  const displayedRoot = rawDisplayedRoot;
  const displayedQuality = simplifyMode
    ? simplifyChordQuality(rawDisplayedQuality)
    : rawDisplayedQuality;
  const displayedBass = detectedManual
    ? detectedManual.bass !== detectedManual.root
      ? detectedManual.bass
      : undefined
    : bass;

  const pianoChordMidi = useMemo(
    () => getPianoChordMidi(displayedRoot, displayedQuality, pianoInversion, pianoSpread, 3),
    [displayedRoot, displayedQuality, pianoInversion, pianoSpread]
  );

  const activePianoNotes = isManualMode ? manualNotes : pianoChordMidi;

  const guitarVoicings = useMemo(
    () => getGuitarVoicings(displayedRoot, displayedQuality, tuning, capo),
    [displayedRoot, displayedQuality, tuning, capo]
  );

  const getActiveGuitarMidi = useCallback((): number[] => {
    const v = guitarVoicings[voicingIndex % Math.max(1, guitarVoicings.length)];
    if (!v) return pianoChordMidi;
    const notes: number[] = [];
    v.frets.forEach((f, sIdx) => {
      if (f >= 0) notes.push(tuning.midi[sIdx] + capo + f);
    });
    return notes.length > 0 ? notes : pianoChordMidi;
  }, [guitarVoicings, voicingIndex, tuning, capo, pianoChordMidi]);

  const handleChangeVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolume(clamped);
    if (clamped > 0.005) {
      lastNonZeroVolumeRef.current = clamped;
      setSoundMuted(false);
      audioEngine.setMuted(false);
    } else {
      setSoundMuted(true);
      audioEngine.setMuted(true);
    }
    audioEngine.setVolume(clamped);
  }, []);

  const handleToggleMute = useCallback(() => {
    setSoundMuted((prevMuted) => {
      const nextMuted = !prevMuted;
      if (!nextMuted && volume <= 0.005) {
        const restored = lastNonZeroVolumeRef.current > 0.05 ? lastNonZeroVolumeRef.current : 0.72;
        setVolume(restored);
        audioEngine.setVolume(restored);
      }
      audioEngine.setMuted(nextMuted);
      return nextMuted;
    });
  }, [volume]);

  const handleChangeArpPattern = useCallback((pattern: ArpPatternId) => {
    setArpPattern(pattern);
    audioEngine.setArpPattern(pattern);
  }, []);

  const handleChangeArpRate = useCallback((rate: ArpRateId) => {
    setArpRate(rate);
    audioEngine.setArpRate(rate);
  }, []);

  const handlePlayCurrentChord = useCallback(
    (
      styleOverride?: PlayStyle,
      patternOverride?: ArpPatternId,
      rateOverride?: ArpRateId
    ) => {
      const notes = timbre === 'guitar' ? getActiveGuitarMidi() : activePianoNotes;
      audioEngine.playChord(notes, {
        timbre,
        style: styleOverride ?? playStyle,
        arpPattern: patternOverride ?? arpPattern,
        arpRate: rateOverride ?? arpRate,
        bpm,
        duration: 2.0,
      });
    },
    [timbre, playStyle, arpPattern, arpRate, bpm, getActiveGuitarMidi, activePianoNotes]
  );

  const playChordInstant = useCallback(
    (r: number, q: ChordQualityId, inv = 0) => {
      const notes =
        timbre === 'guitar'
          ? (() => {
              const vs = getGuitarVoicings(r, q, tuning, capo);
              const first = vs[0];
              if (!first) return getPianoChordMidi(r, q, inv, pianoSpread, 3);
              const out: number[] = [];
              first.frets.forEach((f, sIdx) => {
                if (f >= 0) out.push(tuning.midi[sIdx] + capo + f);
              });
              return out;
            })()
          : getPianoChordMidi(r, q, inv, pianoSpread, 3);
      audioEngine.playChord(notes, {
        timbre,
        style: playStyle,
        arpPattern,
        arpRate,
        bpm,
        duration: 1.8,
      });
    },
    [timbre, playStyle, arpPattern, arpRate, bpm, tuning, capo, pianoSpread]
  );

  const handleSelectRoot = (newRoot: number) => {
    setManualNotes([]);
    setBass(undefined);
    setQuickTransposeOffset(0);
    setQuickTransposeOrigin(null);
    setRoot(newRoot);
    setVoicingIndex(0);
    setPianoInversion(0);
    playChordInstant(newRoot, quality, 0);
  };

  const handleSelectQuality = (newQuality: ChordQualityId) => {
    setManualNotes([]);
    setBass(undefined);
    setQuickTransposeOffset(0);
    setQuickTransposeOrigin(null);
    setQuality(newQuality);
    setVoicingIndex(0);
    setPianoInversion(0);
    playChordInstant(root, newQuality, 0);
  };

  const captureTransposeOrigin = () => {
    if (!quickTransposeOrigin) {
      setQuickTransposeOrigin({
        root: displayedRoot,
        quality: rawDisplayedQuality,
        bass: displayedBass,
      });
    }
  };

  const handleTransposeSemitones = (semitones: number) => {
    captureTransposeOrigin();
    const nextRoot = ((displayedRoot + semitones) % 12 + 12) % 12;
    const nextBass =
      displayedBass !== undefined
        ? ((displayedBass + semitones) % 12 + 12) % 12
        : undefined;
    const nextQuality = rawDisplayedQuality;
    setManualNotes([]);
    setRoot(nextRoot);
    setQuality(nextQuality);
    setBass(nextBass);
    setVoicingIndex(0);
    setPianoInversion(0);
    setQuickTransposeOffset((prev) => {
      const raw = prev + semitones;
      return raw > 11 || raw < -11 ? ((raw + 12) % 24) - 12 : raw;
    });
    playChordInstant(nextRoot, simplifyMode ? simplifyChordQuality(nextQuality) : nextQuality, 0);
  };

  const handleStepKeyDegree = (delta: number) => {
    captureTransposeOrigin();
    const diatonic = getDiatonicChords(keyRoot, keyMode);
    const exactIdx = diatonic.findIndex((d) => d.root === displayedRoot);
    const target =
      delta < 0
        ? exactIdx >= 0
          ? diatonic[(exactIdx - 1 + diatonic.length) % diatonic.length]
          : diatonic
              .slice()
              .reverse()
              .find(
                (d) =>
                  ((d.root - displayedRoot + 12) % 12) !== 0 &&
                  ((displayedRoot - d.root + 12) % 12) <= 2
              ) ?? diatonic[diatonic.length - 1]
        : exactIdx >= 0
          ? diatonic[(exactIdx + 1) % diatonic.length]
          : diatonic.find(
              (d) =>
                ((d.root - displayedRoot + 12) % 12) > 0 &&
                ((d.root - displayedRoot + 12) % 12) <= 2
            ) ?? diatonic[0];

    const useSeventh =
      rawDisplayedQuality === 'maj7' ||
      rawDisplayedQuality === 'min7' ||
      rawDisplayedQuality === '7' ||
      rawDisplayedQuality === 'm7b5';
    const nextQuality = useSeventh ? target.seventhQuality : target.quality;
    const signedStep = ((target.root - displayedRoot + 18) % 12) - 6;

    setManualNotes([]);
    setBass(undefined);
    setRoot(target.root);
    setQuality(nextQuality);
    setVoicingIndex(0);
    setPianoInversion(0);
    setQuickTransposeOffset((prev) => {
      const raw = prev + signedStep;
      return raw > 11 || raw < -11 ? ((raw + 12) % 24) - 12 : raw;
    });
    playChordInstant(target.root, simplifyMode ? simplifyChordQuality(nextQuality) : nextQuality, 0);
  };

  const handleJumpRelativeChord = () => {
    captureTransposeOrigin();
    const isMinor =
      rawDisplayedQuality === 'min' ||
      rawDisplayedQuality === 'min7' ||
      rawDisplayedQuality === 'min6' ||
      rawDisplayedQuality === 'm7b5' ||
      rawDisplayedQuality === 'dim';
    const delta = isMinor ? 3 : -3;
    const nextRoot = ((displayedRoot + delta) % 12 + 12) % 12;
    const nextQuality: ChordQualityId = isMinor
      ? rawDisplayedQuality === 'min7'
        ? 'maj7'
        : 'maj'
      : rawDisplayedQuality === 'maj7'
        ? 'min7'
        : 'min';

    setManualNotes([]);
    setBass(undefined);
    setRoot(nextRoot);
    setQuality(nextQuality);
    setVoicingIndex(0);
    setPianoInversion(0);
    setQuickTransposeOffset((prev) => {
      const raw = prev + delta;
      return raw > 11 || raw < -11 ? ((raw + 12) % 24) - 12 : raw;
    });
    playChordInstant(nextRoot, simplifyMode ? simplifyChordQuality(nextQuality) : nextQuality, 0);
  };

  const handleResetTranspose = () => {
    if (!quickTransposeOrigin) return;
    const { root: oRoot, quality: oQuality, bass: oBass } = quickTransposeOrigin;
    setManualNotes([]);
    setRoot(oRoot);
    setQuality(oQuality);
    setBass(oBass);
    setVoicingIndex(0);
    setPianoInversion(0);
    setQuickTransposeOffset(0);
    setQuickTransposeOrigin(null);
    playChordInstant(oRoot, simplifyMode ? simplifyChordQuality(oQuality) : oQuality, 0);
  };

  const transposeOriginName =
    quickTransposeOrigin &&
    (quickTransposeOrigin.root !== displayedRoot ||
      quickTransposeOrigin.quality !== rawDisplayedQuality ||
      quickTransposeOrigin.bass !== displayedBass)
      ? getChordName(
          quickTransposeOrigin.root,
          simplifyMode
            ? simplifyChordQuality(quickTransposeOrigin.quality)
            : quickTransposeOrigin.quality,
          notePref,
          quickTransposeOrigin.bass
        )
      : null;

  const handleManualNoteToggle = useCallback(
    (midi: number, sourceTimbre: InstrumentTimbre) => {
      audioEngine.playNote(midi, { timbre: sourceTimbre, duration: 1.25 });
      setManualNotes((prev) => {
        if (prev.includes(midi)) {
          return prev.filter((m) => m !== midi);
        }
        return [...prev, midi].sort((a, b) => a - b);
      });
    },
    []
  );

  // Computer keyboard bindings for live piano playing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const midi = COMPUTER_KEY_TO_MIDI[e.key.toLowerCase()];
      if (midi !== undefined) {
        handleManualNoteToggle(midi, timbre === 'guitar' ? 'piano' : timbre);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleManualNoteToggle, timbre]);

  // Stop progression helper
  const stopProgression = useCallback(() => {
    isProgPlayingRef.current = false;
    setIsProgPlaying(false);
    setActiveSlotIndex(null);
    if (playbackTimerRef.current) {
      clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    if (metroTimerRef.current) {
      clearInterval(metroTimerRef.current);
      metroTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopProgression();
      previewTimersRef.current.forEach((t) => clearTimeout(t));
      micDetectorRef.current?.stop();
    };
  }, [stopProgression]);

  // Progression playback scheduler
  const startProgression = useCallback(() => {
    if (slots.length === 0) return;
    stopProgression();
    setManualNotes([]);
    isProgPlayingRef.current = true;
    setIsProgPlaying(true);

    const beatMs = (60 / bpm) * 1000;
    let beatCount = 0;

    if (metronome) {
      audioEngine.playMetronomeClick(true);
      metroTimerRef.current = setInterval(() => {
        beatCount = (beatCount + 1) % 4;
        audioEngine.playMetronomeClick(beatCount === 0);
      }, beatMs);
    }

    const playStep = (idx: number) => {
      if (!isProgPlayingRef.current) return;
      const slot = slots[idx];
      if (!slot) {
        stopProgression();
        return;
      }

      setActiveSlotIndex(idx);
      setRoot(slot.root);
      setQuality(slot.quality);
      setBass(undefined);
      setVoicingIndex(0);

      const effQuality = simplifyMode ? simplifyChordQuality(slot.quality) : slot.quality;
      const durSec = (slot.beats * beatMs) / 1000;
      const midis =
        timbre === 'guitar'
          ? (() => {
              const vs = getGuitarVoicings(slot.root, effQuality, tuning, capo);
              const first = vs[0];
              if (!first) return getPianoChordMidi(slot.root, effQuality, 0, pianoSpread, 3);
              const out: number[] = [];
              first.frets.forEach((f, sIdx) => {
                if (f >= 0) out.push(tuning.midi[sIdx] + capo + f);
              });
              return out;
            })()
          : getPianoChordMidi(slot.root, effQuality, slot.inversion ?? 0, pianoSpread, 3);

      audioEngine.playChord(midis, {
        timbre,
        style: playStyle,
        arpPattern,
        arpRate,
        bpm,
        duration: Math.max(0.8, durSec * 0.96),
      });

      const nextIdx = idx + 1;
      playbackTimerRef.current = setTimeout(() => {
        if (!isProgPlayingRef.current) return;
        if (nextIdx < slots.length) {
          playStep(nextIdx);
        } else if (loop) {
          playStep(0);
        } else {
          stopProgression();
        }
      }, slot.beats * beatMs);
    };

    playStep(0);
  }, [slots, bpm, loop, metronome, timbre, playStyle, arpPattern, arpRate, tuning, capo, pianoSpread, simplifyMode, stopProgression]);

  const handleToggleMic = async () => {
    setMicError(null);
    if (isMicActive) {
      micDetectorRef.current?.stop();
      setIsMicActive(false);
      setMicLevel(0);
      return;
    }

    try {
      stopProgression();
      const detector = new LiveMicDetector();
      micDetectorRef.current = detector;
      await detector.start((res) => {
        if (!res) {
          setMicLevel(0);
          return;
        }
        setMicLevel(res.level);
        if (res.confidence > 0.45) {
          setManualNotes([]);
          setRoot(res.root);
          setQuality(res.quality);
          setBass(undefined);
        }
      });
      setIsMicActive(true);
    } catch {
      setMicError('Microphone access was blocked or unavailable. Please allow mic permissions to detect live chords.');
      setIsMicActive(false);
    }
  };

  const handlePreviewSequence = useCallback(
    (seq: Array<{ root: number; quality: ChordQualityId }>) => {
      stopProgression();
      previewTimersRef.current.forEach((t) => clearTimeout(t));
      previewTimersRef.current = [];
      const stepMs = 1150;
      seq.forEach((ch, idx) => {
        const timer = setTimeout(() => {
          setManualNotes([]);
          setRoot(ch.root);
          setQuality(ch.quality);
          setBass(undefined);
          playChordInstant(ch.root, ch.quality, 0);
        }, idx * stepMs);
        previewTimersRef.current.push(timer);
      });
    },
    [stopProgression, playChordInstant]
  );

  const handleAddChord = (r: number, q: ChordQualityId, beats = 4) => {
    setSlots((prev) => [...prev, { id: createSlotId(), root: r, quality: q, beats }]);
  };

  const handleMoveSlot = (from: number, to: number) => {
    if (to < 0 || to >= slots.length) return;
    setSlots((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item);
      return copy;
    });
  };

  const handleDuplicateSlot = (idx: number) => {
    setSlots((prev) => {
      const copy = [...prev];
      const src = copy[idx];
      if (!src) return prev;
      copy.splice(idx + 1, 0, { ...src, id: createSlotId() });
      return copy;
    });
  };

  const handleTransposeAll = (semitones: number) => {
    setSlots((prev) =>
      prev.map((s) => ({
        ...s,
        root: ((s.root + semitones) % 12 + 12) % 12,
      }))
    );
    setKeyRoot((k) => ((k + semitones) % 12 + 12) % 12);
    setRoot((r) => ((r + semitones) % 12 + 12) % 12);
  };

  const handleLoadSlots = (
    newSlots: ProgressionSlot[],
    newKeyRoot?: number,
    newMode?: 'major' | 'minor',
    newBpm?: number
  ) => {
    stopProgression();
    setSlots(newSlots);
    if (newKeyRoot !== undefined) setKeyRoot(newKeyRoot);
    if (newMode !== undefined) setKeyMode(newMode);
    if (newBpm !== undefined) setBpm(newBpm);
    if (newSlots[0]) {
      setManualNotes([]);
      setRoot(newSlots[0].root);
      setQuality(newSlots[0].quality);
      setBass(undefined);
    }
    setActiveTab('studio');
    setTimeout(() => {
      document.getElementById('progression')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSaveProgression = (name: string) => {
    const item: SavedProgression = {
      id: createSlotId(),
      name,
      keyRoot,
      mode: keyMode,
      bpm,
      slots,
      savedAt: new Date().toISOString(),
    };
    persistSaved([item, ...savedProgressions]);
  };

  const handleDeleteSaved = (id: string) => {
    persistSaved(savedProgressions.filter((item) => item.id !== id));
  };

  const handleAudioSyncChord = useCallback(
    (r: number, q: ChordQualityId, active: boolean) => {
      setAudioSynced(active);
      if (active) {
        setManualNotes([]);
        setRoot(r);
        setQuality(q);
        setBass(undefined);
        setVoicingIndex(0);
      }
    },
    []
  );

  const handlePrintChordSheet = useCallback((data: ChordSheetExportData) => {
    setPrintData(data);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
      });
    });
  }, []);

  const handleTabChange = useCallback((tab: WorkspaceTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <>
      <div id="studio-app-shell" className="min-h-screen bg-[#111214] text-[#f1f2f5]">
        <StudioHeader
          activeTab={activeTab}
          onTabChange={handleTabChange}
          onImportClick={() => handleTabChange('audio-import')}
          volume={volume}
          soundMuted={soundMuted}
          onChangeVolume={handleChangeVolume}
          onToggleMute={handleToggleMute}
        />

        <main>
          {/* TAB 1: STUDIO (Chord Explorer + Piano + Toggleable Guitar Fretboard + Progression + Library) */}
          <div className={activeTab === 'studio' ? 'block' : 'hidden'}>
            <motion.div
              key="tab-studio"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            >
              {/* Hero / Active Chord Indicator */}
              <ChordStage
                root={displayedRoot}
                quality={displayedQuality}
                bass={displayedBass}
                notePref={notePref}
                keyRoot={keyRoot}
                keyMode={keyMode}
                timbre={timbre}
                playStyle={playStyle}
                arpPattern={arpPattern}
                arpRate={arpRate}
                volume={volume}
                soundMuted={soundMuted}
                isManualMode={isManualMode}
                isMicActive={isMicActive}
                micLevel={micLevel}
                micError={micError}
                activePlaybackSource={
                  audioSynced ? 'audio' : isProgPlaying ? 'progression' : 'none'
                }
                simplifyMode={simplifyMode}
                originalQuality={rawDisplayedQuality}
                onSelectRoot={handleSelectRoot}
                onSelectQuality={handleSelectQuality}
                onToggleNotePref={() => setNotePref((p) => (p === 'sharp' ? 'flat' : 'sharp'))}
                onToggleSimplify={() => {
                  setSimplifyMode((prev) => {
                    const next = !prev;
                    setVoicingIndex(0);
                    setPianoInversion(0);
                    return next;
                  });
                }}
                onChangeTimbre={setTimbre}
                onChangePlayStyle={setPlayStyle}
                onChangeArpPattern={handleChangeArpPattern}
                onChangeArpRate={handleChangeArpRate}
                onChangeVolume={handleChangeVolume}
                onToggleMute={handleToggleMute}
                onPlayChord={handlePlayCurrentChord}
                onAddToProgression={() => handleAddChord(displayedRoot, displayedQuality, 4)}
                onToggleMic={() => void handleToggleMic()}
                onClearManual={() => setManualNotes([])}
                transposeOffset={quickTransposeOffset}
                transposeOriginName={transposeOriginName}
                onTransposeSemitones={handleTransposeSemitones}
                onStepKeyDegree={handleStepKeyDegree}
                onJumpRelativeChord={handleJumpRelativeChord}
                onResetTranspose={handleResetTranspose}
              />

              {/* Real-Time Piano Keyboard + Toggleable Guitar Fretboard Stage */}
              <section className="mx-auto max-w-[1360px] px-5 pt-8 sm:px-8">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#a0a6b3]">
                    Live Instrument View
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowStageFretboard((v) => !v)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showStageFretboard
                        ? 'border-[#5f97de] bg-[#5f97de]/15 text-[#98c1f5]'
                        : 'border-[#2a2e37] bg-[#181a1f] text-[#a0a6b3] hover:border-[#393f4b] hover:text-[#f1f2f5]'
                    }`}
                  >
                    <Guitar className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {showStageFretboard ? 'Hide Guitar Fretboard' : 'Show Guitar Fretboard'}
                    </span>
                  </button>
                </div>

                <PianoKeyboard
                  root={displayedRoot}
                  quality={displayedQuality}
                  notePref={notePref}
                  activeMidiNotes={activePianoNotes}
                  inversion={pianoInversion}
                  spread={pianoSpread}
                  isManualMode={isManualMode}
                  onChangeInversion={(inv) => {
                    setManualNotes([]);
                    setPianoInversion(inv);
                    playChordInstant(root, quality, inv);
                  }}
                  onChangeSpread={(s) => {
                    setPianoSpread(s);
                    const nextNotes = getPianoChordMidi(
                      displayedRoot,
                      displayedQuality,
                      pianoInversion,
                      s,
                      3
                    );
                    audioEngine.playChord(nextNotes, {
                      timbre: timbre === 'guitar' ? 'piano' : timbre,
                      style: playStyle,
                      duration: 1.9,
                    });
                  }}
                  onKeyPress={(midi) =>
                    handleManualNoteToggle(midi, timbre === 'guitar' ? 'piano' : timbre)
                  }
                  onPlayVoicing={() => {
                    audioEngine.playChord(activePianoNotes, {
                      timbre: timbre === 'guitar' ? 'piano' : timbre,
                      style: playStyle,
                      duration: 2.0,
                    });
                  }}
                  onResetManual={() => setManualNotes([])}
                />

                {showStageFretboard && (
                  <div className="mt-5">
                    <GuitarFretboard
                      root={displayedRoot}
                      quality={displayedQuality}
                      notePref={notePref}
                      tuning={tuning}
                      capo={capo}
                      voicings={guitarVoicings}
                      voicingIndex={voicingIndex}
                      activeMidiNotes={getActiveGuitarMidi()}
                      isManualMode={isManualMode}
                      onChangeTuning={(t) => {
                        setTuning(t);
                        setVoicingIndex(0);
                      }}
                      onChangeCapo={(c) => {
                        setCapo(c);
                        setVoicingIndex(0);
                      }}
                      onChangeVoicingIndex={setVoicingIndex}
                      onPluckNote={(midi) => handleManualNoteToggle(midi, 'guitar')}
                      onStrumVoicing={() => {
                        audioEngine.playChord(getActiveGuitarMidi(), {
                          timbre: 'guitar',
                          style: 'strum-down',
                          duration: 2.1,
                        });
                      }}
                    />
                  </div>
                )}
              </section>

              {/* Chord Progression Builder */}
              <ProgressionBuilder
                slots={slots}
                activeSlotIndex={activeSlotIndex}
                isPlaying={isProgPlaying}
                loop={loop}
                metronome={metronome}
                bpm={bpm}
                keyRoot={keyRoot}
                keyMode={keyMode}
                notePref={notePref}
                currentRoot={displayedRoot}
                currentQuality={displayedQuality}
                simplifyMode={simplifyMode}
                onToggleSimplify={() => {
                  setSimplifyMode((prev) => !prev);
                  setVoicingIndex(0);
                }}
                onApplySimplifyPermanent={() => {
                  setSlots((prev) =>
                    prev.map((s) => ({ ...s, quality: simplifyChordQuality(s.quality) }))
                  );
                  setQuality((q) => simplifyChordQuality(q));
                  setSimplifyMode(false);
                }}
                onTogglePlay={() => (isProgPlaying ? stopProgression() : startProgression())}
                onStop={stopProgression}
                onToggleLoop={() => setLoop((l) => !l)}
                onToggleMetronome={() => setMetronome((m) => !m)}
                onChangeBpm={setBpm}
                onChangeKey={(kr, km) => {
                  setKeyRoot(kr);
                  setKeyMode(km);
                }}
                onSelectSlot={(idx) => {
                  const slot = slots[idx];
                  if (!slot) return;
                  const effQ = simplifyMode ? simplifyChordQuality(slot.quality) : slot.quality;
                  setManualNotes([]);
                  setRoot(slot.root);
                  setQuality(slot.quality);
                  setBass(undefined);
                  setActiveSlotIndex(idx);
                  playChordInstant(slot.root, effQ, slot.inversion ?? 0);
                }}
                onAddChord={handleAddChord}
                onRemoveSlot={(id) => setSlots((prev) => prev.filter((s) => s.id !== id))}
                onDuplicateSlot={handleDuplicateSlot}
                onMoveSlot={handleMoveSlot}
                onUpdateSlotBeats={(id, beats) =>
                  setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, beats } : s)))
                }
                onTransposeAll={handleTransposeAll}
                onLoadSlots={handleLoadSlots}
                onSaveProgression={handleSaveProgression}
                onClearAll={() => {
                  stopProgression();
                  setSlots([]);
                }}
                onPreviewChordSequence={handlePreviewSequence}
              />

              {/* Diatonic Harmony Explorer & Saved Library */}
              <ChordLibrary
                keyRoot={keyRoot}
                keyMode={keyMode}
                notePref={notePref}
                savedProgressions={savedProgressions}
                onSelectDiatonicChord={(r, q) => {
                  setManualNotes([]);
                  setRoot(r);
                  setQuality(q);
                  setBass(undefined);
                  setVoicingIndex(0);
                  playChordInstant(r, q, 0);
                }}
                onAddDiatonicChord={(r, q) => handleAddChord(r, q, 4)}
                onLoadSaved={(item) => handleLoadSlots(item.slots, item.keyRoot, item.mode, item.bpm)}
                onDeleteSaved={handleDeleteSaved}
              />
            </motion.div>
          </div>

          {/* TAB 2: OVERVIEW (Focused Progression Chord Sheet + PNG / PDF Export) */}
          <div className={activeTab === 'overview' ? 'block pb-10' : 'hidden'}>
            <motion.div
              key={`tab-overview-${activeTab === 'overview' ? 'on' : 'off'}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            >
              <ChordOverview
                slots={slots}
                keyRoot={keyRoot}
                keyMode={keyMode}
                bpm={bpm}
                notePref={notePref}
                tuning={tuning}
                capo={capo}
                simplifyMode={simplifyMode}
                activeRoot={displayedRoot}
                activeQuality={displayedQuality}
                onToggleSimplify={() => {
                  setSimplifyMode((prev) => !prev);
                  setVoicingIndex(0);
                }}
                onApplyCapo={(c) => {
                  setCapo(c);
                  setVoicingIndex(0);
                }}
                onSelectChord={(r, q) => {
                  setManualNotes([]);
                  setRoot(r);
                  setQuality(q);
                  setBass(undefined);
                  setVoicingIndex(0);
                  setPianoInversion(0);
                  playChordInstant(r, q, 0);
                }}
                onPrintChordSheet={handlePrintChordSheet}
              />
            </motion.div>
          </div>

          {/* TAB 3: AUDIO IMPORT (Always mounted so imported tracks & edits persist across tabs) */}
          <div className={activeTab === 'audio-import' ? 'block' : 'hidden'}>
            <AudioImporter
              isActive={activeTab === 'audio-import'}
              notePref={notePref}
              simplifyMode={simplifyMode}
              tuning={tuning}
              capo={capo}
              onChangeTuning={(t) => {
                setTuning(t);
                setVoicingIndex(0);
              }}
              onChangeCapo={(c) => {
                setCapo(c);
                setVoicingIndex(0);
              }}
              onToggleSimplify={() => {
                setSimplifyMode((prev) => !prev);
                setVoicingIndex(0);
              }}
              onSyncChord={handleAudioSyncChord}
              onPluckGuitarNote={(midi) => handleManualNoteToggle(midi, 'guitar')}
              onSendToBuilder={handleLoadSlots}
              onPreviewChordSequence={handlePreviewSequence}
              onPrintChordSheet={handlePrintChordSheet}
              volume={volume}
              soundMuted={soundMuted}
              onChangeVolume={handleChangeVolume}
              onToggleMute={handleToggleMute}
            />
          </div>
        </main>

        <footer className="border-t border-[#2a2e37] bg-[#111214]">
          <div className="mx-auto flex max-w-[1360px] flex-col items-start justify-between gap-2 px-5 py-6 text-xs text-[#6f7685] sm:flex-row sm:items-center sm:px-8">
            <span className="font-display text-sm font-medium text-[#a0a6b3]">Fret &amp; Ivory</span>
            <span>Real-time guitar and piano chord studio · Audio analysis runs locally in your browser</span>
          </div>
        </footer>
      </div>

      {/* Dedicated White-Paper Printable Sheet for Save PDF / Print */}
      <PrintableChordSheet data={printData} />
    </>
  );
}
