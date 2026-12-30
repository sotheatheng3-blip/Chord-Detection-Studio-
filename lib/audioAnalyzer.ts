import {
  CHORD_QUALITIES,
  ChordQualityId,
  getChordName,
  NotePreference,
  midiToFrequency,
} from './musicTheory';

export interface AnalyzedChordSegment {
  id: string;
  startTime: number;
  endTime: number;
  root: number;
  quality: ChordQualityId;
  confidence: number;
  chroma: number[]; // 12-bin average energy for this segment
  section?: string;
}

export interface AudioAnalysisResult {
  fileName: string;
  duration: number;
  bpm: number;
  keyRoot: number;
  keyMode: 'major' | 'minor';
  segments: AnalyzedChordSegment[];
  frameChromas: Array<{ time: number; chroma: number[] }>;
  waveformPeaks: number[];
  audioBuffer: AudioBuffer;
}

// Krumhansl-Schmuckler key-finding profiles
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

// Chord quality subset for reliable audio detection (avoids noisy false extensions)
const DETECTABLE_QUALITIES: ChordQualityId[] = [
  'maj',
  'min',
  '7',
  'maj7',
  'min7',
  'sus4',
  'sus2',
  'dim',
];

/**
 * In-place radix-2 Cooley-Tukey FFT.
 */
function fft(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenReal = Math.cos(ang);
    const wlenImag = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wReal = 1;
      let wImag = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uReal = real[i + j];
        const uImag = imag[i + j];
        const vReal = real[i + j + half] * wReal - imag[i + j + half] * wImag;
        const vImag = real[i + j + half] * wImag + imag[i + j + half] * wReal;
        real[i + j] = uReal + vReal;
        imag[i + j] = uImag + vImag;
        real[i + j + half] = uReal - vReal;
        imag[i + j + half] = uImag - vImag;
        const nextWReal = wReal * wlenReal - wImag * wlenImag;
        wImag = wReal * wlenImag + wImag * wlenReal;
        wReal = nextWReal;
      }
    }
  }
}

function buildHannWindow(size: number): Float32Array {
  const w = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return w;
}

function normalizeVector(vec: number[]): number[] {
  const max = Math.max(...vec, 1e-9);
  return vec.map((v) => v / max);
}

function pearsonCorrelation(x: number[], y: number[]): number {
  const n = x.length;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += x[i];
    sumY += y[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den === 0 ? 0 : num / den;
}

function estimateKeyFromChroma(avgChroma: number[]): { root: number; mode: 'major' | 'minor' } {
  let bestScore = -Infinity;
  let bestRoot = 0;
  let bestMode: 'major' | 'minor' = 'major';

  for (let root = 0; root < 12; root++) {
    const rotated = Array.from({ length: 12 }, (_, i) => avgChroma[(i + root) % 12]);
    const majCorr = pearsonCorrelation(rotated, KS_MAJOR);
    if (majCorr > bestScore) {
      bestScore = majCorr;
      bestRoot = root;
      bestMode = 'major';
    }
    const minCorr = pearsonCorrelation(rotated, KS_MINOR);
    if (minCorr > bestScore) {
      bestScore = minCorr;
      bestRoot = root;
      bestMode = 'minor';
    }
  }
  return { root: bestRoot, mode: bestMode };
}

function buildChordTemplate(root: number, qualityId: ChordQualityId): number[] {
  const q = CHORD_QUALITIES.find((c) => c.id === qualityId)!;
  const template = new Array<number>(12).fill(0);
  q.intervals.forEach((semi, idx) => {
    const pc = (root + semi) % 12;
    template[pc] = idx === 0 ? 1.15 : idx === 1 ? 0.96 : 0.84;
  });
  return template;
}

export function matchChordToChroma(
  chroma: number[],
  keyRoot: number,
  keyMode: 'major' | 'minor'
): { root: number; quality: ChordQualityId; confidence: number } {
  const norm = normalizeVector(chroma);
  const magSum = norm.reduce((s, v) => s + v, 0);
  if (magSum < 0.05) {
    return { root: keyRoot, quality: keyMode === 'minor' ? 'min' : 'maj', confidence: 0 };
  }

  // Diatonic scale pitch classes for slight harmonic tie-breaking
  const scaleIntervals = keyMode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10];
  const scalePcs = new Set(scaleIntervals.map((i) => (keyRoot + i) % 12));

  let bestScore = -Infinity;
  let bestRoot = keyRoot;
  let bestQuality: ChordQualityId = keyMode === 'minor' ? 'min' : 'maj';

  for (let root = 0; root < 12; root++) {
    for (const qId of DETECTABLE_QUALITIES) {
      const tpl = buildChordTemplate(root, qId);
      let dot = 0;
      let tplEnergy = 0;
      let chromaEnergy = 0;
      for (let i = 0; i < 12; i++) {
        dot += norm[i] * tpl[i];
        tplEnergy += tpl[i] * tpl[i];
        chromaEnergy += norm[i] * norm[i];
      }
      const cosine = dot / Math.sqrt(Math.max(1e-9, tplEnergy * chromaEnergy));

      // Gentle penalty for non-diatonic chord tones & favor simpler triads slightly
      const q = CHORD_QUALITIES.find((c) => c.id === qId)!;
      let inKeyRatio = 0;
      for (const semi of q.intervals) {
        if (scalePcs.has((root + semi) % 12)) inKeyRatio++;
      }
      inKeyRatio /= q.intervals.length;

      const simplicityBonus =
        qId === 'maj' || qId === 'min' ? 0.055 : qId === '7' || qId === 'min7' || qId === 'maj7' ? 0.015 : 0;
      const keyBonus = inKeyRatio * 0.075;
      const rootBoost = norm[root] * 0.04;

      const score = cosine + simplicityBonus + keyBonus + rootBoost;
      if (score > bestScore) {
        bestScore = score;
        bestRoot = root;
        bestQuality = qId;
      }
    }
  }

  const confidence = Math.max(0.25, Math.min(0.99, (bestScore - 0.35) / 0.72));
  return { root: bestRoot, quality: bestQuality, confidence };
}

function mixToMono(buffer: AudioBuffer): Float32Array {
  const length = buffer.length;
  const mono = new Float32Array(length);
  const channels = buffer.numberOfChannels;
  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] / channels;
    }
  }
  return mono;
}

function computeWaveformPeaks(mono: Float32Array, bins = 220): number[] {
  const blockSize = Math.max(1, Math.floor(mono.length / bins));
  const peaks: number[] = [];
  let maxPeak = 0.01;
  for (let i = 0; i < bins; i++) {
    const start = i * blockSize;
    let peak = 0;
    for (let j = 0; j < blockSize && start + j < mono.length; j += 4) {
      const abs = Math.abs(mono[start + j]);
      if (abs > peak) peak = abs;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }
  return peaks.map((p) => p / maxPeak);
}

/**
 * Estimates BPM using frame energy onset autocorrelation.
 */
function estimateBpm(energies: number[], hopDurationSec: number): number {
  if (energies.length < 24) return 100;
  const onset: number[] = new Array(energies.length).fill(0);
  for (let i = 1; i < energies.length; i++) {
    onset[i] = Math.max(0, energies[i] - energies[i - 1]);
  }

  const minLag = Math.max(1, Math.round(60 / (168 * hopDurationSec)));
  const maxLag = Math.min(onset.length - 2, Math.round(60 / (68 * hopDurationSec)));

  let bestLag = Math.round(60 / (108 * hopDurationSec));
  let bestCorr = -Infinity;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    for (let i = 0; i < onset.length - lag; i++) {
      corr += onset[i] * onset[i + lag];
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  let bpm = Math.round(60 / (bestLag * hopDurationSec));
  if (bpm < 70) bpm *= 2;
  if (bpm > 165) bpm = Math.round(bpm / 2);
  return Math.max(68, Math.min(168, bpm));
}

/**
 * Full browser-side DSP AudioBuffer -> Key, BPM, Chromagram & Chord Timeline analyzer.
 */
export function analyzeAudioBuffer(
  audioBuffer: AudioBuffer,
  fileName: string
): AudioAnalysisResult {
  const mono = mixToMono(audioBuffer);
  const sampleRate = Math.max(1, audioBuffer.sampleRate);
  const duration = Math.max(0.01, audioBuffer.duration);
  const fftSize = 4096;
  const hopSize = Math.floor(sampleRate * 0.22); // ~220ms frame resolution
  const hann = buildHannWindow(fftSize);
  const real = new Float32Array(fftSize);
  const imag = new Float32Array(fftSize);

  const frameChromas: Array<{ time: number; chroma: number[] }> = [];
  const energies: number[] = [];
  const globalChroma = new Array<number>(12).fill(0);

  // Limit max analysis frames for long tracks to keep UI responsive (< 300ms)
  const effectiveHop = mono.length > sampleRate * 140 ? Math.floor(sampleRate * 0.45) : hopSize;

  for (let offset = 0; offset + fftSize <= mono.length; offset += effectiveHop) {
    let frameEnergy = 0;
    for (let i = 0; i < fftSize; i++) {
      const s = mono[offset + i];
      frameEnergy += s * s;
      real[i] = s * hann[i];
      imag[i] = 0;
    }
    energies.push(Math.sqrt(frameEnergy / fftSize));

    fft(real, imag);

    const chroma = new Array<number>(12).fill(0);
    const minFreq = 65;   // C2
    const maxFreq = 1100; // C#6
    const minBin = Math.max(1, Math.floor((minFreq * fftSize) / sampleRate));
    const maxBin = Math.min(fftSize / 2 - 1, Math.ceil((maxFreq * fftSize) / sampleRate));

    for (let bin = minBin; bin <= maxBin; bin++) {
      const mag = Math.hypot(real[bin], imag[bin]);
      if (mag < 1e-4) continue;
      const freq = (bin * sampleRate) / fftSize;
      const midiFloat = 69 + 12 * Math.log2(freq / 440);
      const pc = ((Math.round(midiFloat) % 12) + 12) % 12;
      // Log compression emphasizes chord tones over loud fundamental spikes
      const weight = freq < 260 ? 1.15 : 0.92;
      chroma[pc] += Math.log1p(mag * 4) * weight;
    }

    const time = offset / sampleRate;
    const norm = normalizeVector(chroma);
    frameChromas.push({ time, chroma: norm });
    for (let pc = 0; pc < 12; pc++) {
      globalChroma[pc] += chroma[pc];
    }
  }

  // Fallback for ultra-short clips
  if (frameChromas.length === 0) {
    const emptyChroma = new Array<number>(12).fill(0);
    emptyChroma[0] = 1;
    frameChromas.push({ time: 0, chroma: emptyChroma });
  }

  const keyEstimate = estimateKeyFromChroma(normalizeVector(globalChroma));
  const hopSec = effectiveHop / sampleRate;
  const bpm = estimateBpm(energies, hopSec);

  // Beat-grouped smoothing window (~1.2–1.8s) to suppress transient percussion noise
  const windowFrames = Math.max(2, Math.round(1.15 / hopSec));
  const rawSegments: Array<{
    startTime: number;
    endTime: number;
    root: number;
    quality: ChordQualityId;
    confidence: number;
    chroma: number[];
  }> = [];

  for (let i = 0; i < frameChromas.length; i += Math.max(1, Math.floor(windowFrames / 2))) {
    const endIdx = Math.min(frameChromas.length, i + windowFrames);
    const avg = new Array<number>(12).fill(0);
    for (let j = i; j < endIdx; j++) {
      for (let pc = 0; pc < 12; pc++) avg[pc] += frameChromas[j].chroma[pc];
    }
    const startTime = frameChromas[i].time;
    const endTime = endIdx < frameChromas.length ? frameChromas[endIdx].time : duration;
    const matched = matchChordToChroma(avg, keyEstimate.root, keyEstimate.mode);
    rawSegments.push({
      startTime,
      endTime,
      root: matched.root,
      quality: matched.quality,
      confidence: matched.confidence,
      chroma: normalizeVector(avg),
    });
  }

  // Merge consecutive identical chords & absorb blips shorter than 0.8s
  const merged: AnalyzedChordSegment[] = [];
  for (const seg of rawSegments) {
    const prev = merged[merged.length - 1];
    if (prev && prev.root === seg.root && prev.quality === seg.quality) {
      prev.endTime = seg.endTime;
      prev.confidence = Math.max(prev.confidence, seg.confidence);
      prev.chroma = normalizeVector(prev.chroma.map((v, idx) => (v + seg.chroma[idx]) / 2));
    } else if (seg.endTime - seg.startTime < 0.75 && prev) {
      prev.endTime = seg.endTime;
    } else {
      merged.push({
        id: `seg-${merged.length}-${Math.round(seg.startTime * 100)}`,
        startTime: seg.startTime,
        endTime: seg.endTime,
        root: seg.root,
        quality: seg.quality,
        confidence: seg.confidence,
        chroma: seg.chroma,
      });
    }
  }

  // Ensure full duration coverage
  if (merged.length > 0) {
    merged[0].startTime = 0;
    merged[merged.length - 1].endTime = duration;
  }

  return {
    fileName,
    duration,
    bpm,
    keyRoot: keyEstimate.root,
    keyMode: keyEstimate.mode,
    segments: merged,
    frameChromas,
    waveformPeaks: computeWaveformPeaks(mono, 220),
    audioBuffer,
  };
}

/**
 * Generates real playable stereo AudioBuffers for built-in demo songs
 * so users can test the full DSP chord analyzer without uploading a file.
 */
export interface DemoTrackSpec {
  id: string;
  title: string;
  subtitle: string;
  bpm: number;
  chords: Array<{ root: number; quality: ChordQualityId; beats: number }>;
  style: 'acoustic' | 'keys' | 'ambient' | 'blues' | 'ballad' | 'soul';
}

export const DEMO_TRACKS: DemoTrackSpec[] = [
  {
    id: 'sunset-acoustic',
    title: 'Sunset Acoustic',
    subtitle: 'G major · 96 BPM · 4-bar loop',
    bpm: 96,
    style: 'acoustic',
    chords: [
      { root: 7, quality: 'maj', beats: 4 },
      { root: 4, quality: 'min', beats: 4 },
      { root: 0, quality: 'maj', beats: 4 },
      { root: 2, quality: 'maj', beats: 4 },
    ],
  },
  {
    id: 'late-night-keys',
    title: 'Late Night Keys',
    subtitle: 'C major · 88 BPM · Warm 7ths',
    bpm: 88,
    style: 'keys',
    chords: [
      { root: 5, quality: 'maj7', beats: 4 },
      { root: 4, quality: 'min7', beats: 4 },
      { root: 2, quality: 'min7', beats: 4 },
      { root: 0, quality: 'maj7', beats: 4 },
    ],
  },
  {
    id: 'horizon-minor',
    title: 'Warm Horizon',
    subtitle: 'A minor · 104 BPM · Indie progression',
    bpm: 104,
    style: 'ambient',
    chords: [
      { root: 9, quality: 'min', beats: 4 },
      { root: 5, quality: 'maj', beats: 4 },
      { root: 0, quality: 'maj', beats: 4 },
      { root: 7, quality: 'maj', beats: 4 },
    ],
  },
  {
    id: 'midnight-blues',
    title: 'Midnight Blues',
    subtitle: 'A dominant · 92 BPM · Blues 7th groove',
    bpm: 92,
    style: 'blues',
    chords: [
      { root: 9, quality: '7', beats: 4 },
      { root: 2, quality: '7', beats: 4 },
      { root: 9, quality: '7', beats: 4 },
      { root: 4, quality: '7', beats: 4 },
    ],
  },
  {
    id: 'cinema-ballad',
    title: 'Cinema Ballad',
    subtitle: 'D major · 76 BPM · Pop ballad',
    bpm: 76,
    style: 'ballad',
    chords: [
      { root: 2, quality: 'maj', beats: 4 },
      { root: 9, quality: 'maj', beats: 4 },
      { root: 11, quality: 'min', beats: 4 },
      { root: 7, quality: 'maj', beats: 4 },
    ],
  },
  {
    id: 'velvet-soul',
    title: 'Velvet Soul',
    subtitle: 'F major · 98 BPM · Neo-soul keys',
    bpm: 98,
    style: 'soul',
    chords: [
      { root: 5, quality: 'maj7', beats: 4 },
      { root: 2, quality: 'min7', beats: 4 },
      { root: 7, quality: 'min7', beats: 4 },
      { root: 0, quality: '7', beats: 4 },
    ],
  },
];

export async function renderDemoTrackBuffer(spec: DemoTrackSpec): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const beatDur = 60 / spec.bpm;
  const totalBeats = spec.chords.reduce((sum, c) => sum + c.beats, 0);
  const totalSec = totalBeats * beatDur + 0.6;
  const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);

  const master = offline.createGain();
  master.gain.value = 0.5;
  master.connect(offline.destination);

  let cursor = 0;
  for (const chord of spec.chords) {
    const q = CHORD_QUALITIES.find((c) => c.id === chord.quality)!;
    const dur = chord.beats * beatDur;
    const midis = [
      48 + chord.root - (chord.root > 6 ? 12 : 0),
      ...q.intervals.map((semi) => 60 + chord.root + semi - (chord.root > 6 ? 12 : 0)),
    ];

    if (spec.style === 'acoustic') {
      // Rhythmic guitar strums twice per bar
      const strumTimes = [0, beatDur * 1.5, beatDur * 2, beatDur * 3];
      strumTimes.forEach((offset, sIdx) => {
        midis.forEach((m, nIdx) => {
          const t = cursor + offset + nIdx * 0.022;
          const osc = offline.createOscillator();
          const filt = offline.createBiquadFilter();
          const g = offline.createGain();
          osc.type = 'sawtooth';
          osc.frequency.value = midiToFrequency(m);
          filt.type = 'lowpass';
          filt.frequency.setValueAtTime(2200, t);
          filt.frequency.exponentialRampToValueAtTime(520, t + 0.55);
          const amp = (sIdx === 0 ? 0.14 : 0.09) * (nIdx === 0 ? 1.2 : 0.9);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(amp, t + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.08, Math.min(1.1, dur - offset + 0.15)));
          osc.connect(filt);
          filt.connect(g);
          g.connect(master);
          osc.start(t);
          osc.stop(t + 1.25);
        });
      });
    } else if (spec.style === 'blues') {
      // Swung blues comping hits on beats 1, 2-and, 3, 4-and
      const hits = [0, beatDur * 1.66, beatDur * 2, beatDur * 3.66];
      hits.forEach((offset, hIdx) => {
        midis.forEach((m, nIdx) => {
          const t = cursor + offset + nIdx * 0.015;
          const osc = offline.createOscillator();
          const filt = offline.createBiquadFilter();
          const g = offline.createGain();
          osc.type = 'sawtooth';
          osc.frequency.value = midiToFrequency(m);
          filt.type = 'lowpass';
          filt.frequency.setValueAtTime(1600, t);
          filt.frequency.exponentialRampToValueAtTime(420, t + 0.38);
          const amp = (hIdx % 2 === 0 ? 0.12 : 0.08) * (nIdx === 0 ? 1.25 : 0.85);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(amp, t + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.08, Math.min(0.65, dur - offset + 0.12)));
          osc.connect(filt);
          filt.connect(g);
          g.connect(master);
          osc.start(t);
          osc.stop(t + 0.8);
        });
      });
    } else if (spec.style === 'ballad') {
      // Rolling grand-piano style arpeggiated ballad
      const noteOffsets = [0, beatDur * 0.5, beatDur * 1, beatDur * 1.5, beatDur * 2, beatDur * 3];
      noteOffsets.forEach((offset, i) => {
        const m = midis[i % midis.length] + (i >= midis.length ? 12 : 0);
        const t = cursor + offset;
        const osc = offline.createOscillator();
        const over = offline.createOscillator();
        const og = offline.createGain();
        const g = offline.createGain();
        osc.type = 'triangle';
        osc.frequency.value = midiToFrequency(m);
        over.type = 'sine';
        over.frequency.value = midiToFrequency(m) * 2;
        og.gain.value = 0.22;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(i === 0 ? 0.18 : 0.12, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.9, dur - offset + 0.35));
        osc.connect(g);
        over.connect(og);
        og.connect(g);
        g.connect(master);
        osc.start(t);
        over.start(t);
        osc.stop(t + Math.max(1.0, dur - offset + 0.4));
        over.stop(t + Math.max(1.0, dur - offset + 0.4));
      });
      // Sustain full chord softly underneath
      midis.forEach((m) => {
        const osc = offline.createOscillator();
        const g = offline.createGain();
        osc.type = 'sine';
        osc.frequency.value = midiToFrequency(m);
        g.gain.setValueAtTime(0.0001, cursor);
        g.gain.linearRampToValueAtTime(0.08, cursor + Math.min(0.08, dur * 0.25));
        g.gain.exponentialRampToValueAtTime(0.0001, cursor + dur + 0.28);
        osc.connect(g);
        g.connect(master);
        osc.start(cursor);
        osc.stop(cursor + dur + 0.35);
      });
    } else if (spec.style === 'soul') {
      // Warm electric piano pulses on beats 1 and 2-and
      const pulses = [0, beatDur * 1.5, beatDur * 2.5].filter((o) => o < dur - 0.05);
      pulses.forEach((offset, pIdx) => {
        midis.forEach((m, nIdx) => {
          const t = cursor + offset + nIdx * 0.018;
          const osc = offline.createOscillator();
          const osc2 = offline.createOscillator();
          const g = offline.createGain();
          const g2 = offline.createGain();
          osc.type = 'sine';
          osc.frequency.value = midiToFrequency(m);
          osc2.type = 'triangle';
          osc2.frequency.value = midiToFrequency(m) * 2;
          g2.gain.value = 0.16;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(pIdx === 0 ? 0.16 : 0.1, t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.08, Math.min(1.25, dur - offset + 0.2)));
          osc.connect(g);
          osc2.connect(g2);
          g2.connect(g);
          g.connect(master);
          osc.start(t);
          osc2.start(t);
          osc.stop(t + 1.45);
          osc2.stop(t + 1.45);
        });
      });
    } else if (spec.style === 'keys') {
      midis.forEach((m, nIdx) => {
        const t = cursor + nIdx * 0.025;
        const osc = offline.createOscillator();
        const osc2 = offline.createOscillator();
        const g = offline.createGain();
        osc.type = 'triangle';
        osc.frequency.value = midiToFrequency(m);
        osc2.type = 'sine';
        osc2.frequency.value = midiToFrequency(m) * 2;
        const g2 = offline.createGain();
        g2.gain.value = 0.25;
        const sustainAt = Math.min(0.45, Math.max(0.08, dur * 0.55));
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.14, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.07, t + sustainAt);
        g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(sustainAt + 0.06, dur + 0.18));
        osc.connect(g);
        osc2.connect(g2);
        g2.connect(g);
        g.connect(master);
        osc.start(t);
        osc2.start(t);
        osc.stop(t + dur + 0.22);
        osc2.stop(t + dur + 0.22);
      });
    } else {
      // Warm ambient arpeggio + sustained pad
      midis.forEach((m, nIdx) => {
        const osc = offline.createOscillator();
        const filt = offline.createBiquadFilter();
        const g = offline.createGain();
        osc.type = 'triangle';
        osc.frequency.value = midiToFrequency(m);
        filt.type = 'lowpass';
        filt.frequency.value = 1400;
        const attackEnd = Math.min(0.18, dur * 0.3);
        const holdEnd = Math.max(attackEnd + 0.02, dur - 0.15);
        g.gain.setValueAtTime(0.0001, cursor);
        g.gain.linearRampToValueAtTime(0.11, cursor + attackEnd);
        g.gain.setValueAtTime(0.09, cursor + holdEnd);
        g.gain.exponentialRampToValueAtTime(0.0001, cursor + Math.max(holdEnd + 0.06, dur + 0.25));
        osc.connect(filt);
        filt.connect(g);
        g.connect(master);
        osc.start(cursor + nIdx * 0.01);
        osc.stop(cursor + dur + 0.3);
      });
    }
    cursor += dur;
  }

  return await offline.startRendering();
}

/**
 * Synthesizes a real stereo guide AudioBuffer from a structured chord chart (e.g. YouTube analysis)
 * while preserving exact key, tempo, section labels, and chord qualities.
 */
export async function buildAnalysisResultFromChords(params: {
  title: string;
  keyRoot: number;
  keyMode: 'major' | 'minor';
  bpm: number;
  style: DemoTrackSpec['style'];
  bars: Array<{ root: number; quality: ChordQualityId; beats: number; section?: string }>;
}): Promise<AudioAnalysisResult> {
  const safeBpm = Math.max(45, Math.min(220, Math.round(params.bpm)));
  const beatDur = 60 / safeBpm;
  const spec: DemoTrackSpec = {
    id: 'youtube-guide',
    title: params.title,
    subtitle: `${safeBpm} BPM`,
    bpm: safeBpm,
    style: params.style,
    chords: params.bars.map((b) => ({
      root: ((b.root % 12) + 12) % 12,
      quality: b.quality,
      beats: Math.max(1, Math.min(16, b.beats)),
    })),
  };

  const audioBuffer = await renderDemoTrackBuffer(spec);
  const channelL = audioBuffer.getChannelData(0);
  const channelR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : channelL;
  const numBars = 120;
  const blockSize = Math.max(1, Math.floor(channelL.length / numBars));
  const rawPeaks: number[] = [];
  for (let i = 0; i < numBars; i++) {
    let maxVal = 0;
    const start = i * blockSize;
    const end = Math.min(channelL.length, start + blockSize);
    for (let j = start; j < end; j += 4) {
      const v = (Math.abs(channelL[j]) + Math.abs(channelR[j])) * 0.5;
      if (v > maxVal) maxVal = v;
    }
    rawPeaks.push(maxVal);
  }
  const waveformPeaks = normalizeVector(rawPeaks);

  const segments: AnalyzedChordSegment[] = [];
  const frameChromas: Array<{ time: number; chroma: number[] }> = [];
  let cursor = 0;

  params.bars.forEach((bar, idx) => {
    const dur = Math.max(0.25, Math.max(1, Math.min(16, bar.beats)) * beatDur);
    const root = ((bar.root % 12) + 12) % 12;
    const qDef = CHORD_QUALITIES.find((c) => c.id === bar.quality) ?? CHORD_QUALITIES[0];
    const chroma = new Array<number>(12).fill(0.06);
    qDef.intervals.forEach((semi, sIdx) => {
      const pc = (root + semi) % 12;
      chroma[pc] = sIdx === 0 ? 1.0 : sIdx === 1 ? 0.84 : 0.72;
    });
    const normChroma = normalizeVector(chroma);
    segments.push({
      id: `yt-seg-${idx}-${Date.now()}`,
      startTime: cursor,
      endTime: cursor + dur,
      root,
      quality: qDef.id,
      confidence: 0.94,
      chroma: normChroma,
      section: bar.section,
    });
    frameChromas.push({ time: cursor, chroma: normChroma });
    cursor += dur;
  });

  const duration = Math.max(audioBuffer.duration, cursor);
  if (segments.length > 0) {
    segments[segments.length - 1].endTime = duration;
  }

  return {
    fileName: params.title,
    duration,
    bpm: safeBpm,
    keyRoot: ((params.keyRoot % 12) + 12) % 12,
    keyMode: params.keyMode,
    segments,
    frameChromas,
    waveformPeaks,
    audioBuffer,
  };
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function formatChordChartSummary(
  segments: AnalyzedChordSegment[],
  pref: NotePreference
): string {
  return segments
    .map(
      (s) =>
        `${getChordName(s.root, s.quality, pref)} (${formatTime(s.startTime)}–${formatTime(s.endTime)})`
    )
    .join(' | ');
}

/**
 * Live Microphone Chromagram & Chord Listener.
 */
export class LiveMicDetector {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private smoothed = new Array<number>(12).fill(0);

  public async start(
    onDetection: (result: {
      chroma: number[];
      root: number;
      quality: ChordQualityId;
      confidence: number;
      level: number;
    } | null) => void
  ): Promise<void> {
    this.stop();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.stream = stream;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();
    const source = this.ctx.createMediaStreamSource(stream);
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.7;
    source.connect(analyser);
    this.analyser = analyser;

    const freqData = new Float32Array(analyser.frequencyBinCount);
    const sampleRate = this.ctx.sampleRate;

    const loop = () => {
      if (!this.analyser || !this.ctx) return;
      this.analyser.getFloatFrequencyData(freqData);
      const chroma = new Array<number>(12).fill(0);
      let maxEnergy = 0;

      for (let bin = 4; bin < freqData.length; bin++) {
        const freq = (bin * sampleRate) / analyser.fftSize;
        if (freq < 75 || freq > 1200) continue;
        const db = freqData[bin];
        if (db < -76) continue;
        const lin = Math.pow(10, db / 20);
        if (lin > maxEnergy) maxEnergy = lin;
        const midi = 69 + 12 * Math.log2(freq / 440);
        const pc = ((Math.round(midi) % 12) + 12) % 12;
        chroma[pc] += lin;
      }

      for (let pc = 0; pc < 12; pc++) {
        this.smoothed[pc] = this.smoothed[pc] * 0.72 + chroma[pc] * 0.28;
      }

      if (maxEnergy > 0.008) {
        const norm = normalizeVector(this.smoothed);
        const match = matchChordToChroma(norm, 0, 'major');
        onDetection({
          chroma: norm,
          root: match.root,
          quality: match.quality,
          confidence: match.confidence,
          level: Math.min(1, maxEnergy * 14),
        });
      } else {
        onDetection(null);
      }

      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.analyser = null;
  }
}
