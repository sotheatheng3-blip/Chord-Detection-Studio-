export const NOTE_NAMES_SHARP = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
] as const;

export const NOTE_NAMES_FLAT = [
  'C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B',
] as const;

export type NotePreference = 'sharp' | 'flat';

export type ChordQualityId =
  | 'maj'
  | 'min'
  | '7'
  | 'maj7'
  | 'min7'
  | 'sus2'
  | 'sus4'
  | 'add9'
  | 'dim'
  | 'aug'
  | 'm7b5'
  | '6'
  | 'min6'
  | '9'
  | 'maj9'
  | '5';

export interface ChordQuality {
  id: ChordQualityId;
  symbol: string;
  label: string;
  intervals: number[]; // semitones from root
  degrees: string[];   // interval labels matching intervals
  description: string;
  group: 'Triads' | 'Sevenths' | 'Suspended & Extended';
}

export const CHORD_QUALITIES: ChordQuality[] = [
  {
    id: 'maj',
    symbol: '',
    label: 'Major',
    intervals: [0, 4, 7],
    degrees: ['R', '3', '5'],
    description: 'Bright, stable consonant triad',
    group: 'Triads',
  },
  {
    id: 'min',
    symbol: 'm',
    label: 'Minor',
    intervals: [0, 3, 7],
    degrees: ['R', 'b3', '5'],
    description: 'Warm, introspective triad',
    group: 'Triads',
  },
  {
    id: 'dim',
    symbol: 'dim',
    label: 'Diminished',
    intervals: [0, 3, 6],
    degrees: ['R', 'b3', 'b5'],
    description: 'Tense leading-tone triad',
    group: 'Triads',
  },
  {
    id: 'aug',
    symbol: 'aug',
    label: 'Augmented',
    intervals: [0, 4, 8],
    degrees: ['R', '3', '#5'],
    description: 'Dreamy, unresolved symmetrical triad',
    group: 'Triads',
  },
  {
    id: '5',
    symbol: '5',
    label: 'Power',
    intervals: [0, 7],
    degrees: ['R', '5'],
    description: 'Open fifth dyad without third',
    group: 'Triads',
  },
  {
    id: '7',
    symbol: '7',
    label: 'Dominant 7',
    intervals: [0, 4, 7, 10],
    degrees: ['R', '3', '5', 'b7'],
    description: 'Bluesy tension pulling toward the tonic',
    group: 'Sevenths',
  },
  {
    id: 'maj7',
    symbol: 'maj7',
    label: 'Major 7',
    intervals: [0, 4, 7, 11],
    degrees: ['R', '3', '5', '7'],
    description: 'Lush, open jazz and neo-soul color',
    group: 'Sevenths',
  },
  {
    id: 'min7',
    symbol: 'm7',
    label: 'Minor 7',
    intervals: [0, 3, 7, 10],
    degrees: ['R', 'b3', '5', 'b7'],
    description: 'Smooth, relaxed minor harmony',
    group: 'Sevenths',
  },
  {
    id: 'm7b5',
    symbol: 'm7b5',
    label: 'Half-Dim 7',
    intervals: [0, 3, 6, 10],
    degrees: ['R', 'b3', 'b5', 'b7'],
    description: 'Essential minor ii–V turnaround chord',
    group: 'Sevenths',
  },
  {
    id: '6',
    symbol: '6',
    label: 'Major 6',
    intervals: [0, 4, 7, 9],
    degrees: ['R', '3', '5', '6'],
    description: 'Sweet vintage major tonic color',
    group: 'Sevenths',
  },
  {
    id: 'min6',
    symbol: 'm6',
    label: 'Minor 6',
    intervals: [0, 3, 7, 9],
    degrees: ['R', 'b3', '5', '6'],
    description: 'Noir, Dorian-flavored minor chord',
    group: 'Sevenths',
  },
  {
    id: 'sus2',
    symbol: 'sus2',
    label: 'Sus2',
    intervals: [0, 2, 7],
    degrees: ['R', '2', '5'],
    description: 'Airy, modern open suspension',
    group: 'Suspended & Extended',
  },
  {
    id: 'sus4',
    symbol: 'sus4',
    label: 'Sus4',
    intervals: [0, 5, 7],
    degrees: ['R', '4', '5'],
    description: 'Forward-leaning suspension resolving to 3rd',
    group: 'Suspended & Extended',
  },
  {
    id: 'add9',
    symbol: 'add9',
    label: 'Add9',
    intervals: [0, 4, 7, 14],
    degrees: ['R', '3', '5', '9'],
    description: 'Sparkling major triad with added ninth',
    group: 'Suspended & Extended',
  },
  {
    id: '9',
    symbol: '9',
    label: 'Dominant 9',
    intervals: [0, 4, 7, 10, 14],
    degrees: ['R', '3', '5', 'b7', '9'],
    description: 'Funky, rich dominant extension',
    group: 'Suspended & Extended',
  },
  {
    id: 'maj9',
    symbol: 'maj9',
    label: 'Major 9',
    intervals: [0, 4, 7, 11, 14],
    degrees: ['R', '3', '5', '7', '9'],
    description: 'Floating wide-screen harmonic texture',
    group: 'Suspended & Extended',
  },
];

export const QUALITY_MAP: Record<ChordQualityId, ChordQuality> = CHORD_QUALITIES.reduce(
  (acc, q) => {
    acc[q.id] = q;
    return acc;
  },
  {} as Record<ChordQualityId, ChordQuality>
);

export function getNoteName(pitchClass: number, pref: NotePreference = 'sharp'): string {
  const normalized = ((pitchClass % 12) + 12) % 12;
  return pref === 'flat' ? NOTE_NAMES_FLAT[normalized] : NOTE_NAMES_SHARP[normalized];
}

export function getChordName(
  root: number,
  qualityId: ChordQualityId,
  pref: NotePreference = 'sharp',
  bassPitchClass?: number
): string {
  const rootName = getNoteName(root, pref);
  const symbol = QUALITY_MAP[qualityId]?.symbol ?? '';
  if (
    bassPitchClass !== undefined &&
    ((bassPitchClass % 12) + 12) % 12 !== ((root % 12) + 12) % 12
  ) {
    return `${rootName}${symbol}/${getNoteName(bassPitchClass, pref)}`;
  }
  return `${rootName}${symbol}`;
}

export function getChordPitchClasses(root: number, qualityId: ChordQualityId): number[] {
  const q = QUALITY_MAP[qualityId];
  return q.intervals.map((i) => (root + i) % 12);
}

export function getIntervalLabel(
  pitchClass: number,
  root: number,
  qualityId: ChordQualityId
): string | null {
  const q = QUALITY_MAP[qualityId];
  const diff = ((pitchClass - root) % 12 + 12) % 12;
  const idx = q.intervals.findIndex((i) => i % 12 === diff);
  return idx >= 0 ? q.degrees[idx] : null;
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteLabel(midi: number, pref: NotePreference = 'sharp'): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${getNoteName(midi % 12, pref)}${octave}`;
}

export function parseChordSymbol(symbol: string): {
  root: number;
  quality: ChordQualityId;
  bass?: number;
} | null {
  const trimmed = symbol.trim();
  const match = trimmed.match(/^([A-G])([#b]?)(.*?)(?:\/([A-G][#b]?))?$/);
  if (!match) return null;
  const [, letter, accidental, qualRaw, bassRaw] = match;
  const noteStr = `${letter}${accidental}`;
  let root = NOTE_NAMES_SHARP.indexOf(noteStr as (typeof NOTE_NAMES_SHARP)[number]);
  if (root === -1) {
    root = NOTE_NAMES_FLAT.indexOf(noteStr as (typeof NOTE_NAMES_FLAT)[number]);
  }
  if (root === -1) return null;

  const qClean = qualRaw.trim().toLowerCase();
  let quality: ChordQualityId = 'maj';
  if (qClean === '' || qClean === 'maj' || qClean === 'major') quality = 'maj';
  else if (qClean === 'm' || qClean === 'min' || qClean === 'minor' || qClean === '-') quality = 'min';
  else if (qClean === 'maj7' || qClean === 'ma7' || qClean === 'Δ7' || qClean === 'm7+' || qualRaw === 'M7') quality = 'maj7';
  else if (qClean === 'm7' || qClean === 'min7' || qClean === '-7') quality = 'min7';
  else if (qClean === '7' || qClean === 'dom7') quality = '7';
  else if (qClean === 'm7b5' || qClean === 'ø' || qClean === 'ø7' || qClean === 'min7b5') quality = 'm7b5';
  else if (qClean === 'dim' || qClean === 'dim7' || qClean === '°') quality = 'dim';
  else if (qClean === 'aug' || qClean === '+') quality = 'aug';
  else if (qClean === 'sus2') quality = 'sus2';
  else if (qClean === 'sus4' || qClean === 'sus') quality = 'sus4';
  else if (qClean === 'add9') quality = 'add9';
  else if (qClean === 'maj9') quality = 'maj9';
  else if (qClean === '9') quality = '9';
  else if (qClean === 'm6' || qClean === 'min6') quality = 'min6';
  else if (qClean === '6') quality = '6';
  else if (qClean === '5') quality = '5';
  else if (qClean.startsWith('m')) quality = 'min';

  let bass: number | undefined;
  if (bassRaw) {
    let bIdx = NOTE_NAMES_SHARP.indexOf(bassRaw as (typeof NOTE_NAMES_SHARP)[number]);
    if (bIdx === -1) {
      bIdx = NOTE_NAMES_FLAT.indexOf(bassRaw as (typeof NOTE_NAMES_FLAT)[number]);
    }
    if (bIdx !== -1) bass = bIdx;
  }

  return { root, quality, bass };
}

/**
 * Generates piano MIDI notes for a given chord, inversion, and voicing spread.
 */
export function getPianoChordMidi(
  root: number,
  qualityId: ChordQualityId,
  inversion = 0,
  spread: 'close' | 'open' = 'close',
  baseOctave = 3
): number[] {
  const q = QUALITY_MAP[qualityId];
  const baseRootMidi = (baseOctave + 1) * 12 + (root % 12);
  const notes = q.intervals.map((i) => baseRootMidi + i);

  // Apply inversion rotations
  const invCount = ((inversion % notes.length) + notes.length) % notes.length;
  for (let i = 0; i < invCount; i++) {
    notes[i] += 12;
  }
  notes.sort((a, b) => a - b);

  if (spread === 'open' && notes.length >= 3) {
    // Drop-2 voicing for lush studio piano spread
    const dropIdx = notes.length - 2;
    notes[dropIdx] -= 12;
    // Keep within comfortable piano display range
    notes.sort((a, b) => a - b);
  }

  // Clamp into comfortable piano range (C3=48 to C6=84)
  while (notes[0] < 48) {
    for (let i = 0; i < notes.length; i++) notes[i] += 12;
  }
  while (notes[notes.length - 1] > 84 && notes[0] >= 60) {
    for (let i = 0; i < notes.length; i++) notes[i] -= 12;
  }

  return notes;
}

/**
 * Real-time reverse chord identifier from an arbitrary set of MIDI notes.
 */
export interface DetectedChordCandidate {
  root: number;
  quality: ChordQualityId;
  bass: number;
  name: string;
  score: number;
  inversion: number;
}

export function identifyChordFromMidi(
  midiNotes: number[],
  pref: NotePreference = 'sharp'
): DetectedChordCandidate | null {
  if (midiNotes.length === 0) return null;
  const sorted = [...new Set(midiNotes)].sort((a, b) => a - b);
  const bassPc = sorted[0] % 12;
  const pitchClasses = [...new Set(sorted.map((n) => n % 12))];

  if (pitchClasses.length === 1) {
    return null;
  }

  let best: DetectedChordCandidate | null = null;

  for (let root = 0; root < 12; root++) {
    for (const q of CHORD_QUALITIES) {
      const targetPcs = [...new Set(q.intervals.map((i) => (root + i) % 12))];
      let matches = 0;
      let missing = 0;
      let extras = 0;

      for (const pc of targetPcs) {
        if (pitchClasses.includes(pc)) matches++;
        else missing++;
      }
      for (const pc of pitchClasses) {
        if (!targetPcs.includes(pc)) extras++;
      }

      if (matches < 2) continue;

      let score = matches * 3 - missing * 2.4 - extras * 2.8;
      // Favor exact pitch-class set matches
      if (missing === 0 && extras === 0) score += 6;
      // Favor root in bass
      if (bassPc === root) score += 1.8;
      // Slightly prefer common triads/7ths over obscure extensions on ties
      if (q.id === 'maj' || q.id === 'min') score += 0.5;
      if (q.id === '5' && pitchClasses.length >= 3) score -= 2;

      if (!best || score > best.score) {
        const inv = targetPcs.indexOf(bassPc);
        best = {
          root,
          quality: q.id,
          bass: bassPc,
          name: getChordName(root, q.id, pref, bassPc !== root ? bassPc : undefined),
          score,
          inversion: inv > 0 ? inv : 0,
        };
      }
    }
  }

  return best && best.score >= 3 ? best : null;
}

/**
 * Guitar tunings (low string 6 -> high string 1 in MIDI note numbers).
 */
export interface GuitarTuning {
  id: string;
  label: string;
  midi: [number, number, number, number, number, number];
  labels: [string, string, string, string, string, string];
}

export const GUITAR_TUNINGS: GuitarTuning[] = [
  {
    id: 'standard',
    label: 'Standard',
    midi: [40, 45, 50, 55, 59, 64],
    labels: ['E', 'A', 'D', 'G', 'B', 'e'],
  },
  {
    id: 'drop-d',
    label: 'Drop D',
    midi: [38, 45, 50, 55, 59, 64],
    labels: ['D', 'A', 'D', 'G', 'B', 'e'],
  },
  {
    id: 'open-g',
    label: 'Open G',
    midi: [38, 43, 50, 55, 59, 62],
    labels: ['D', 'G', 'D', 'G', 'B', 'd'],
  },
  {
    id: 'dadgad',
    label: 'DADGAD',
    midi: [38, 45, 50, 55, 57, 62],
    labels: ['D', 'A', 'D', 'G', 'A', 'd'],
  },
];

export interface GuitarVoicing {
  frets: [number, number, number, number, number, number]; // -1 = muted, 0 = open, >0 = fret
  baseFret: number;
  label: string;
}

// Curated authentic standard-tuning shapes (offsets from nut; playable open/barre)
const CURATED_OPEN_SHAPES: Record<string, GuitarVoicing[]> = {
  '0-maj': [
    { frets: [-1, 3, 2, 0, 1, 0], baseFret: 1, label: 'Open C' },
    { frets: [-1, 3, 5, 5, 5, 3], baseFret: 3, label: 'A-shape Barre' },
    { frets: [8, 10, 10, 9, 8, 8], baseFret: 8, label: 'E-shape Barre' },
  ],
  '0-maj7': [
    { frets: [-1, 3, 2, 0, 0, 0], baseFret: 1, label: 'Open Cmaj7' },
    { frets: [-1, 3, 5, 4, 5, 3], baseFret: 3, label: '3rd Position' },
    { frets: [8, -1, 9, 9, 8, -1], baseFret: 8, label: 'Shell Voicing' },
  ],
  '0-min': [
    { frets: [-1, 3, 5, 5, 4, 3], baseFret: 3, label: 'Am-shape Barre' },
    { frets: [8, 10, 10, 8, 8, 8], baseFret: 8, label: 'Em-shape Barre' },
  ],
  '2-maj': [
    { frets: [-1, -1, 0, 2, 3, 2], baseFret: 1, label: 'Open D' },
    { frets: [-1, 5, 7, 7, 7, 5], baseFret: 5, label: 'A-shape Barre' },
    { frets: [10, 12, 12, 11, 10, 10], baseFret: 10, label: 'E-shape Barre' },
  ],
  '2-min': [
    { frets: [-1, -1, 0, 2, 3, 1], baseFret: 1, label: 'Open Dm' },
    { frets: [-1, 5, 7, 7, 6, 5], baseFret: 5, label: 'Am-shape Barre' },
  ],
  '2-min7': [
    { frets: [-1, -1, 0, 2, 1, 1], baseFret: 1, label: 'Open Dm7' },
    { frets: [-1, 5, 7, 5, 6, 5], baseFret: 5, label: '5th Position' },
  ],
  '4-maj': [
    { frets: [0, 2, 2, 1, 0, 0], baseFret: 1, label: 'Open E' },
    { frets: [-1, 7, 9, 9, 9, 7], baseFret: 7, label: 'A-shape Barre' },
  ],
  '4-min': [
    { frets: [0, 2, 2, 0, 0, 0], baseFret: 1, label: 'Open Em' },
    { frets: [-1, 7, 9, 9, 8, 7], baseFret: 7, label: 'Am-shape Barre' },
  ],
  '4-min7': [
    { frets: [0, 2, 0, 0, 0, 0], baseFret: 1, label: 'Open Em7' },
    { frets: [0, 2, 2, 0, 3, 0], baseFret: 1, label: 'Folk Em7' },
    { frets: [-1, 7, 9, 7, 8, 7], baseFret: 7, label: '7th Position' },
  ],
  '5-maj': [
    { frets: [1, 3, 3, 2, 1, 1], baseFret: 1, label: 'F Barre' },
    { frets: [-1, -1, 3, 2, 1, 1], baseFret: 1, label: 'Compact F' },
    { frets: [-1, 8, 10, 10, 10, 8], baseFret: 8, label: 'A-shape Barre' },
  ],
  '5-maj7': [
    { frets: [-1, -1, 3, 2, 1, 0], baseFret: 1, label: 'Open Fmaj7' },
    { frets: [1, -1, 2, 2, 1, -1], baseFret: 1, label: 'Shell Voicing' },
  ],
  '7-maj': [
    { frets: [3, 2, 0, 0, 0, 3], baseFret: 1, label: 'Open G' },
    { frets: [3, 2, 0, 0, 3, 3], baseFret: 1, label: 'Full Open G' },
    { frets: [3, 5, 5, 4, 3, 3], baseFret: 3, label: 'E-shape Barre' },
  ],
  '7-7': [
    { frets: [3, 2, 0, 0, 0, 1], baseFret: 1, label: 'Open G7' },
    { frets: [3, 5, 3, 4, 3, 3], baseFret: 3, label: '3rd Position' },
  ],
  '9-maj': [
    { frets: [-1, 0, 2, 2, 2, 0], baseFret: 1, label: 'Open A' },
    { frets: [5, 7, 7, 6, 5, 5], baseFret: 5, label: 'E-shape Barre' },
  ],
  '9-min': [
    { frets: [-1, 0, 2, 2, 1, 0], baseFret: 1, label: 'Open Am' },
    { frets: [5, 7, 7, 5, 5, 5], baseFret: 5, label: 'Em-shape Barre' },
  ],
  '9-min7': [
    { frets: [-1, 0, 2, 0, 1, 0], baseFret: 1, label: 'Open Am7' },
    { frets: [5, 7, 5, 5, 5, 5], baseFret: 5, label: '5th Position' },
  ],
  '9-7': [
    { frets: [-1, 0, 2, 0, 2, 0], baseFret: 1, label: 'Open A7' },
    { frets: [5, 7, 5, 6, 5, 5], baseFret: 5, label: '5th Position' },
  ],
  '11-min': [
    { frets: [-1, 2, 4, 4, 3, 2], baseFret: 2, label: 'Bm Barre' },
    { frets: [7, 9, 9, 7, 7, 7], baseFret: 7, label: '7th Position' },
  ],
  '11-7': [
    { frets: [-1, 2, 1, 2, 0, 2], baseFret: 1, label: 'Open B7' },
    { frets: [7, 9, 7, 8, 7, 7], baseFret: 7, label: '7th Position' },
  ],
};

// Moveable E-shape and A-shape templates anchored at E=4 (fret 0) and A=9 (fret 0)
const E_SHAPE_TEMPLATES: Partial<Record<ChordQualityId, number[]>> = {
  maj: [0, 2, 2, 1, 0, 0],
  min: [0, 2, 2, 0, 0, 0],
  '7': [0, 2, 0, 1, 0, 0],
  maj7: [0, -1, 1, 1, 0, -1],
  min7: [0, 2, 0, 0, 0, 0],
  sus2: [0, 2, 4, 4, 0, 0],
  sus4: [0, 2, 2, 2, 0, 0],
  add9: [0, 2, 4, 1, 0, 0],
  dim: [0, 1, 2, 0, -1, -1],
  aug: [0, 3, 2, 1, 1, 0],
  m7b5: [0, -1, 0, 0, -1, -1],
  '6': [0, 2, 2, 1, 2, 0],
  min6: [0, 2, 2, 0, 2, 0],
  '9': [0, 2, 0, 1, 0, 2],
  maj9: [0, -1, 1, 1, 0, 2],
  '5': [0, 2, 2, -1, -1, -1],
};

const A_SHAPE_TEMPLATES: Partial<Record<ChordQualityId, number[]>> = {
  maj: [-1, 0, 2, 2, 2, 0],
  min: [-1, 0, 2, 2, 1, 0],
  '7': [-1, 0, 2, 0, 2, 0],
  maj7: [-1, 0, 2, 1, 2, 0],
  min7: [-1, 0, 2, 0, 1, 0],
  sus2: [-1, 0, 2, 2, 0, 0],
  sus4: [-1, 0, 2, 2, 3, 0],
  add9: [-1, 0, 2, 4, 2, 0],
  dim: [-1, 0, 1, 2, 1, -1],
  aug: [-1, 0, 3, 2, 2, 1],
  m7b5: [-1, 0, 1, 0, 1, -1],
  '6': [-1, 0, 2, 2, 2, 2],
  min6: [-1, 0, 2, 2, 1, 2],
  '9': [-1, 0, -1, 0, 0, 0],
  maj9: [-1, 0, -1, 1, 0, 0],
  '5': [-1, 0, 2, 2, -1, -1],
};

function computeBaseFret(frets: number[]): number {
  const pressed = frets.filter((f) => f > 0);
  if (pressed.length === 0) return 1;
  const minF = Math.min(...pressed);
  const maxF = Math.max(...pressed);
  return maxF <= 4 ? 1 : minF;
}

/**
 * Generates authentic playable guitar voicings for any root, quality, tuning, and capo.
 */
export function getGuitarVoicings(
  root: number,
  qualityId: ChordQualityId,
  tuning: GuitarTuning = GUITAR_TUNINGS[0],
  capo = 0
): GuitarVoicing[] {
  const effectiveRoot = ((root - capo) % 12 + 12) % 12;
  const results: GuitarVoicing[] = [];

  if (tuning.id === 'standard') {
    const key = `${effectiveRoot}-${qualityId}`;
    const curated = CURATED_OPEN_SHAPES[key];
    if (curated) {
      for (const v of curated) {
        results.push(v);
      }
    }

    const eShift = ((effectiveRoot - 4) % 12 + 12) % 12;
    const eTemplate = E_SHAPE_TEMPLATES[qualityId];
    if (eTemplate && eShift >= 0) {
      const frets = eTemplate.map((f) => (f < 0 ? -1 : f + eShift)) as [
        number, number, number, number, number, number,
      ];
      if (Math.max(...frets) <= 13) {
        const keyStr = frets.join(',');
        if (!results.some((r) => r.frets.join(',') === keyStr)) {
          results.push({
            frets,
            baseFret: computeBaseFret(frets),
            label: eShift === 0 ? 'Open E-shape' : `Fret ${eShift} (E-shape)`,
          });
        }
      }
    }

    const aShift = ((effectiveRoot - 9) % 12 + 12) % 12;
    const aTemplate = A_SHAPE_TEMPLATES[qualityId];
    if (aTemplate && aShift >= 0) {
      const frets = aTemplate.map((f) => (f < 0 ? -1 : f + aShift)) as [
        number, number, number, number, number, number,
      ];
      if (Math.max(...frets) <= 13) {
        const keyStr = frets.join(',');
        if (!results.some((r) => r.frets.join(',') === keyStr)) {
          results.push({
            frets,
            baseFret: computeBaseFret(frets),
            label: aShift === 0 ? 'Open A-shape' : `Fret ${aShift} (A-shape)`,
          });
        }
      }
    }
  }

  // Fallback / alternate-tuning solver: pick closest playable chord tones per string
  if (results.length === 0) {
    const chordPcs = getChordPitchClasses(root, qualityId);
    const windows = [0, 2, 5, 7];
    for (const startFret of windows) {
      const frets: [number, number, number, number, number, number] = [-1, -1, -1, -1, -1, -1];
      let hasRoot = false;
      for (let s = 0; s < 6; s++) {
        const openMidi = tuning.midi[s] + capo;
        let bestFret = -1;
        for (let f = startFret; f <= startFret + 4; f++) {
          const pc = (openMidi + f) % 12;
          if (!chordPcs.includes(pc)) continue;
          if (!hasRoot && s <= 2 && pc === root) {
            bestFret = f;
            hasRoot = true;
            break;
          }
          if (bestFret === -1 && (hasRoot || f === 0 || s >= 2)) {
            bestFret = f;
          }
        }
        // Check open string preference if window is near nut
        if (startFret === 0 && chordPcs.includes(openMidi % 12) && bestFret === -1) {
          bestFret = 0;
        }
        frets[s] = bestFret;
      }
      const sounding = frets.filter((f) => f >= 0);
      if (sounding.length >= 4) {
        const keyStr = frets.join(',');
        if (!results.some((r) => r.frets.join(',') === keyStr)) {
          results.push({
            frets,
            baseFret: computeBaseFret(frets),
            label: startFret === 0 ? 'Open Position' : `Position ${startFret}`,
          });
        }
      }
    }
  }

  // Sort playable low-fret voicings first
  results.sort((a, b) => a.baseFret - b.baseFret);
  return results.slice(0, 4);
}

/**
 * Major & Minor Diatonic Chord Maps
 */
export interface DiatonicChord {
  degree: string;
  roman: string;
  root: number;
  quality: ChordQualityId;
  seventhQuality: ChordQualityId;
  functionLabel: string;
}

const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const MAJOR_DIATONIC_QUALITIES: ChordQualityId[] = ['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim'];
const MAJOR_DIATONIC_SEVENTHS: ChordQualityId[] = ['maj7', 'min7', 'min7', 'maj7', '7', 'min7', 'm7b5'];
const MAJOR_ROMANS = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
const MAJOR_FUNCTIONS = ['Tonic', 'Subdominant', 'Tonic', 'Subdominant', 'Dominant', 'Tonic', 'Dominant'];

const MINOR_SCALE_INTERVALS = [0, 2, 3, 5, 7, 8, 10];
const MINOR_DIATONIC_QUALITIES: ChordQualityId[] = ['min', 'dim', 'maj', 'min', 'min', 'maj', 'maj'];
const MINOR_DIATONIC_SEVENTHS: ChordQualityId[] = ['min7', 'm7b5', 'maj7', 'min7', 'min7', 'maj7', '7'];
const MINOR_ROMANS = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'];
const MINOR_FUNCTIONS = ['Tonic', 'Subdominant', 'Tonic', 'Subdominant', 'Dominant', 'Subdominant', 'Subtonic'];

export function getDiatonicChords(keyRoot: number, mode: 'major' | 'minor' = 'major'): DiatonicChord[] {
  const intervals = mode === 'major' ? MAJOR_SCALE_INTERVALS : MINOR_SCALE_INTERVALS;
  const qualities = mode === 'major' ? MAJOR_DIATONIC_QUALITIES : MINOR_DIATONIC_QUALITIES;
  const sevenths = mode === 'major' ? MAJOR_DIATONIC_SEVENTHS : MINOR_DIATONIC_SEVENTHS;
  const romans = mode === 'major' ? MAJOR_ROMANS : MINOR_ROMANS;
  const funcs = mode === 'major' ? MAJOR_FUNCTIONS : MINOR_FUNCTIONS;

  return intervals.map((semi, idx) => ({
    degree: `${idx + 1}`,
    roman: romans[idx],
    root: (keyRoot + semi) % 12,
    quality: qualities[idx],
    seventhQuality: sevenths[idx],
    functionLabel: funcs[idx],
  }));
}

export function getRomanNumeral(
  chordRoot: number,
  chordQuality: ChordQualityId,
  keyRoot: number,
  mode: 'major' | 'minor' = 'major'
): string {
  const diff = ((chordRoot - keyRoot) % 12 + 12) % 12;
  const diatonic = getDiatonicChords(keyRoot, mode);
  const match = diatonic.find(
    (d) => ((d.root - keyRoot) % 12 + 12) % 12 === diff
  );
  const isMinor =
    chordQuality === 'min' ||
    chordQuality === 'min7' ||
    chordQuality === 'min6' ||
    chordQuality === 'dim' ||
    chordQuality === 'm7b5';

  if (match) {
    const base = match.roman.replace('°', '');
    let numeral = isMinor ? base.toLowerCase() : base.toUpperCase();
    if (chordQuality === 'dim') numeral += '°';
    if (chordQuality === 'm7b5') numeral += 'ø';
    if (chordQuality === 'maj7' || chordQuality === 'maj9') numeral += 'Δ7';
    if (chordQuality === '7' || chordQuality === '9') numeral += '7';
    if (chordQuality === 'min7') numeral += '7';
    if (chordQuality === 'aug') numeral += '+';
    if (chordQuality === 'sus2') numeral += 'sus2';
    if (chordQuality === 'sus4') numeral += 'sus4';
    return numeral;
  }

  const borrowedLabels = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
  const raw = borrowedLabels[diff];
  return isMinor ? raw.toLowerCase() : raw;
}

export interface ProgressionSlot {
  id: string;
  root: number;
  quality: ChordQualityId;
  beats: number;
  inversion?: number;
}

export interface ProgressionPreset {
  id: string;
  name: string;
  style: string;
  keyRoot: number;
  mode: 'major' | 'minor';
  bpm: number;
  chords: Array<{ root: number; quality: ChordQualityId; beats: number }>;
}

export const PROGRESSION_PRESETS: ProgressionPreset[] = [
  {
    id: 'pop-classic',
    name: 'Classic Anthem',
    style: 'Pop · I – V – vi – IV',
    keyRoot: 0,
    mode: 'major',
    bpm: 108,
    chords: [
      { root: 0, quality: 'maj', beats: 4 },
      { root: 7, quality: 'maj', beats: 4 },
      { root: 9, quality: 'min', beats: 4 },
      { root: 5, quality: 'maj', beats: 4 },
    ],
  },
  {
    id: 'neo-soul',
    name: 'Warm Neo-Soul',
    style: 'R&B · IVΔ7 – iii7 – ii7 – IΔ7',
    keyRoot: 0,
    mode: 'major',
    bpm: 84,
    chords: [
      { root: 5, quality: 'maj7', beats: 4 },
      { root: 4, quality: 'min7', beats: 4 },
      { root: 2, quality: 'min7', beats: 4 },
      { root: 0, quality: 'maj9', beats: 4 },
    ],
  },
  {
    id: 'jazz-turnaround',
    name: 'Midnight Turnaround',
    style: 'Jazz · ii7 – V7 – IΔ7 – vi7',
    keyRoot: 0,
    mode: 'major',
    bpm: 118,
    chords: [
      { root: 2, quality: 'min7', beats: 4 },
      { root: 7, quality: '7', beats: 4 },
      { root: 0, quality: 'maj7', beats: 4 },
      { root: 9, quality: 'min7', beats: 4 },
    ],
  },
  {
    id: 'indie-folk',
    name: 'Golden Hour Acoustic',
    style: 'Folk · G – Em7 – C – Dsus4',
    keyRoot: 7,
    mode: 'major',
    bpm: 96,
    chords: [
      { root: 7, quality: 'maj', beats: 4 },
      { root: 4, quality: 'min7', beats: 4 },
      { root: 0, quality: 'add9', beats: 4 },
      { root: 2, quality: 'sus4', beats: 4 },
    ],
  },
  {
    id: 'andalusian',
    name: 'Dusk Cadence',
    style: 'Minor · Am – G – F – E7',
    keyRoot: 9,
    mode: 'minor',
    bpm: 92,
    chords: [
      { root: 9, quality: 'min', beats: 4 },
      { root: 7, quality: 'maj', beats: 4 },
      { root: 5, quality: 'maj7', beats: 4 },
      { root: 4, quality: '7', beats: 4 },
    ],
  },
];

export function getSuggestedNextChords(
  lastChord: { root: number; quality: ChordQualityId },
  keyRoot: number,
  mode: 'major' | 'minor' = 'major'
): Array<{ root: number; quality: ChordQualityId; reason: string }> {
  const diatonic = getDiatonicChords(keyRoot, mode);
  const diff = ((lastChord.root - keyRoot) % 12 + 12) % 12;

  // Classic functional voice-leading transitions
  const transitionsMajor: Record<number, Array<{ idx: number; seventh?: boolean; reason: string }>> = {
    0: [
      { idx: 5, seventh: true, reason: 'Smooth relative minor shift' },
      { idx: 3, seventh: true, reason: 'Open plagal lift' },
      { idx: 4, reason: 'Classic dominant motion' },
      { idx: 1, seventh: true, reason: 'Jazz departure to ii' },
    ],
    2: [
      { idx: 4, seventh: true, reason: 'Strong ii–V tension' },
      { idx: 0, seventh: true, reason: 'Soft resolution home' },
      { idx: 5, seventh: true, reason: 'Melancholic pullback' },
    ],
    4: [
      { idx: 5, reason: 'Deceptive vi resolution' },
      { idx: 3, seventh: true, reason: 'Warm step to IV' },
      { idx: 1, seventh: true, reason: 'Descending ii movement' },
    ],
    5: [
      { idx: 4, reason: 'Builds cadence momentum' },
      { idx: 0, reason: 'Plagal amen cadence' },
      { idx: 1, seventh: true, reason: 'Subdominant prolongation' },
      { idx: 5, seventh: true, reason: 'Bittersweet turnaround' },
    ],
    7: [
      { idx: 0, seventh: true, reason: 'Authentic V–I resolution' },
      { idx: 5, seventh: true, reason: 'Surprise deceptive vi' },
      { idx: 3, reason: 'Classic rock fallback' },
    ],
    9: [
      { idx: 3, seventh: true, reason: 'Lift to hopeful IV' },
      { idx: 1, seventh: true, reason: 'Circle-of-fifths ii' },
      { idx: 4, reason: 'Direct dominant drive' },
      { idx: 0, reason: 'Bright return to tonic' },
    ],
    11: [
      { idx: 0, reason: 'Leading-tone pull home' },
      { idx: 2, seventh: true, reason: 'Modal step to iii' },
    ],
  };

  const picks = transitionsMajor[diff];
  if (picks && mode === 'major') {
    return picks.map((p) => ({
      root: diatonic[p.idx].root,
      quality: p.seventh ? diatonic[p.idx].seventhQuality : diatonic[p.idx].quality,
      reason: p.reason,
    }));
  }

  return [
    { root: diatonic[0].root, quality: diatonic[0].quality, reason: 'Resolve to key center' },
    { root: diatonic[3].root, quality: diatonic[3].seventhQuality, reason: 'Open subdominant lift' },
    { root: diatonic[4].root, quality: '7', reason: 'Dominant turnaround' },
    { root: diatonic[5].root, quality: diatonic[5].quality, reason: 'Emotional contrast' },
  ];
}

export function createSlotId(): string {
  return `slot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const SIMPLIFIED_QUALITY_MAP: Record<ChordQualityId, ChordQualityId> = {
  maj: 'maj',
  min: 'min',
  dim: 'dim',
  aug: 'maj',
  '5': 'maj',
  '7': 'maj',
  maj7: 'maj',
  min7: 'min',
  m7b5: 'dim',
  '6': 'maj',
  min6: 'min',
  sus2: 'maj',
  sus4: 'maj',
  add9: 'maj',
  '9': 'maj',
  maj9: 'maj',
};

/**
 * Simplifies extended, suspended, altered, or seventh chords down to core playable triads.
 */
export function simplifyChordQuality(qualityId: ChordQualityId): ChordQualityId {
  return SIMPLIFIED_QUALITY_MAP[qualityId] ?? 'maj';
}

export function isComplexChordQuality(qualityId: ChordQualityId): boolean {
  return simplifyChordQuality(qualityId) !== qualityId;
}

/**
 * Returns true if a chord shape requires no full barre on frets >= 1 and sits comfortably open.
 */
export function isOpenFriendlyShape(voicing: GuitarVoicing | undefined): boolean {
  if (!voicing) return false;
  if (voicing.baseFret > 1) return false;
  const fretted = voicing.frets.filter((f) => f > 0);
  const openCount = voicing.frets.filter((f) => f === 0).length;
  // Detect F-major-style full fret-1 barre
  const fret1Count = voicing.frets.filter((f) => f === 1).length;
  if (fret1Count >= 3) return false;
  return openCount >= 1 && fretted.length <= 4;
}

export interface CapoRecommendation {
  capo: number;
  openCount: number;
  totalUnique: number;
  shapes: string[];
}

/**
 * Scores capo frets 0..7 to find the easiest open-chord position for a sequence of chords.
 */
export function findBestCapoForProgression(
  chords: Array<{ root: number; quality: ChordQualityId }>,
  tuning: GuitarTuning = GUITAR_TUNINGS[0],
  pref: NotePreference = 'sharp'
): CapoRecommendation | null {
  if (chords.length === 0 || tuning.id !== 'standard') return null;

  const uniqueMap = new Map<string, { root: number; quality: ChordQualityId }>();
  for (const ch of chords) {
    uniqueMap.set(`${ch.root}-${ch.quality}`, ch);
  }
  const unique = Array.from(uniqueMap.values());

  let best: CapoRecommendation | null = null;
  let bestScore = -1;

  for (let c = 0; c <= 7; c++) {
    let openCount = 0;
    let score = 0;
    const shapes: string[] = [];

    for (const ch of unique) {
      const voicings = getGuitarVoicings(ch.root, ch.quality, tuning, c);
      const first = voicings[0];
      const open = isOpenFriendlyShape(first);
      if (open) {
        openCount++;
        score += 10;
      } else if (first && first.baseFret <= 3) {
        score += 3;
      }
      const shapeRoot = ((ch.root - c) % 12 + 12) % 12;
      shapes.push(getChordName(shapeRoot, ch.quality, pref));
    }

    // Prefer lower capo frets slightly on ties
    const adjustedScore = score - c * 0.35;
    if (adjustedScore > bestScore) {
      bestScore = adjustedScore;
      best = {
        capo: c,
        openCount,
        totalUnique: unique.length,
        shapes,
      };
    }
  }

  return best;
}

export function getProgressionDifficulty(
  chords: Array<{ root: number; quality: ChordQualityId }>,
  capo: number,
  tuning: GuitarTuning = GUITAR_TUNINGS[0]
): { level: 'Easy' | 'Intermediate' | 'Extended'; detail: string } {
  if (chords.length === 0) {
    return { level: 'Easy', detail: 'Add chords to analyze' };
  }
  const uniqueMap = new Map<string, { root: number; quality: ChordQualityId }>();
  for (const ch of chords) uniqueMap.set(`${ch.root}-${ch.quality}`, ch);
  const unique = Array.from(uniqueMap.values());

  const complexCount = unique.filter((c) => isComplexChordQuality(c.quality)).length;
  const openCount = unique.filter((c) =>
    isOpenFriendlyShape(getGuitarVoicings(c.root, c.quality, tuning, capo)[0])
  ).length;

  if (complexCount === 0 && openCount === unique.length) {
    return { level: 'Easy', detail: 'All open triad shapes' };
  }
  if (complexCount >= 2 || (complexCount >= 1 && openCount < unique.length / 2)) {
    return { level: 'Extended', detail: `${complexCount} extended or suspended` };
  }
  const barreCount = unique.length - openCount;
  return {
    level: 'Intermediate',
    detail: barreCount > 0 ? `${barreCount} barre ${barreCount === 1 ? 'shape' : 'shapes'}` : 'Mix of triads and 7ths',
  };
}

