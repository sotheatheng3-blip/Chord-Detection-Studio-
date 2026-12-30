import { midiToFrequency } from './musicTheory';

export type InstrumentTimbre = 'piano' | 'guitar' | 'epiano' | 'synth';
export type PlayStyle = 'block' | 'strum-down' | 'strum-up' | 'arpeggio';
export type ArpPatternId =
  | 'travis'
  | 'pima'
  | 'up-down'
  | 'up'
  | 'down'
  | 'outside-in'
  | 'waltz';
export type ArpRateId = 'quarter' | 'eighth' | 'triplet' | 'sixteenth';

export interface ArpPatternMeta {
  id: ArpPatternId;
  label: string;
  hint: string;
}

export const ARP_PATTERNS: ArpPatternMeta[] = [
  { id: 'travis', label: 'Travis Pick', hint: 'Alternating bass & melody' },
  { id: 'pima', label: 'P-I-M-A', hint: 'Classic rolling fingerpick' },
  { id: 'up-down', label: 'Up & Down', hint: 'Rising then falling wave' },
  { id: 'up', label: 'Ascending', hint: 'Low note to high note' },
  { id: 'down', label: 'Descending', hint: 'High note to low note' },
  { id: 'outside-in', label: 'Outside-In', hint: 'Outer strings inward' },
  { id: 'waltz', label: 'Waltz 3/4', hint: 'Bass then twin upper pluck' },
];

export const ARP_RATES: Array<{ id: ArpRateId; label: string; beatsPerStep: number }> = [
  { id: 'quarter', label: '1/4', beatsPerStep: 1 },
  { id: 'eighth', label: '1/8', beatsPerStep: 0.5 },
  { id: 'triplet', label: '1/8T', beatsPerStep: 1 / 3 },
  { id: 'sixteenth', label: '1/16', beatsPerStep: 0.25 },
];

export interface ArpStep {
  midis: number[];
  velScale: number;
}

/**
 * Generates an ordered list of fingerpicking arpeggiator steps for any chord voicing (3–6 notes).
 */
export function buildArpSequence(sortedMidis: number[], pattern: ArpPatternId): ArpStep[] {
  const n = sortedMidis.length;
  if (n === 0) return [];
  if (n === 1) return [{ midis: [sortedMidis[0]], velScale: 1 }];

  const pick = (idx: number): number => sortedMidis[Math.max(0, Math.min(n - 1, idx))];

  switch (pattern) {
    case 'up':
      return sortedMidis.map((m, i) => ({
        midis: [m],
        velScale: i === 0 ? 1 : 0.88 - Math.min(0.14, i * 0.02),
      }));

    case 'down':
      return [...sortedMidis].reverse().map((m, i) => ({
        midis: [m],
        velScale: i === 0 ? 0.96 : 0.86 - Math.min(0.14, i * 0.02),
      }));

    case 'up-down': {
      const seq: number[] = [...sortedMidis];
      for (let i = n - 2; i >= 1; i--) {
        seq.push(sortedMidis[i]);
      }
      return seq.map((m, i) => ({
        midis: [m],
        velScale: i === 0 ? 1 : i === n - 1 ? 0.94 : 0.8,
      }));
    }

    case 'pima': {
      // Classic P-I-M-A-M-I folk roll adapted to any voicing size
      const bass = pick(0);
      const iNote = pick(n >= 4 ? n - 3 : 1);
      const mNote = pick(n >= 3 ? n - 2 : n - 1);
      const aNote = pick(n - 1);
      return [
        { midis: [bass], velScale: 1.0 },
        { midis: [iNote], velScale: 0.78 },
        { midis: [mNote], velScale: 0.82 },
        { midis: [aNote], velScale: 0.92 },
        { midis: [mNote], velScale: 0.76 },
        { midis: [iNote], velScale: 0.74 },
      ];
    }

    case 'travis': {
      // Alternating thumb bass + syncopated upper melody notes
      const bassLow = pick(0);
      const bassAlt = pick(n >= 5 ? 2 : 1);
      const inner = pick(n >= 4 ? n - 2 : 1);
      const top = pick(n - 1);
      const mid = pick(Math.max(1, n - 3));
      return [
        { midis: [bassLow], velScale: 1.0 },
        { midis: [top], velScale: 0.88 },
        { midis: [bassAlt], velScale: 0.9 },
        { midis: [inner], velScale: 0.78 },
        { midis: [bassLow], velScale: 0.95 },
        { midis: [top], velScale: 0.9 },
        { midis: [bassAlt], velScale: 0.85 },
        { midis: [mid], velScale: 0.76 },
      ];
    }

    case 'outside-in': {
      const steps: ArpStep[] = [];
      let lo = 0;
      let hi = n - 1;
      while (lo <= hi) {
        steps.push({ midis: [sortedMidis[lo]], velScale: lo === 0 ? 1 : 0.82 });
        if (hi > lo) {
          steps.push({ midis: [sortedMidis[hi]], velScale: hi === n - 1 ? 0.9 : 0.78 });
        }
        lo += 1;
        hi -= 1;
      }
      return steps;
    }

    case 'waltz': {
      // 3/4 bass + double upper-string pluck
      const bass = pick(0);
      const upper = sortedMidis.slice(Math.max(1, n - 2));
      return [
        { midis: [bass], velScale: 1.0 },
        { midis: upper, velScale: 0.8 },
        { midis: upper, velScale: 0.74 },
      ];
    }
  }
}

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private volume = 0.72;
  private muted = false;
  private arpPattern: ArpPatternId = 'travis';
  private arpRate: ArpRateId = 'eighth';
  private activeOscs: Array<{ stop: () => void }> = [];

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      // Subtle master limiter/compressor so chords never clip
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.18;

      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = 0.85;

      this.wetGain = this.ctx.createGain();
      this.wetGain.gain.value = 0.24;

      this.reverbNode = this.createStudioReverb(this.ctx, 1.9, 2.8);

      this.dryGain.connect(compressor);
      this.wetGain.connect(this.reverbNode);
      this.reverbNode.connect(compressor);
      compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public getContext(): AudioContext {
    return this.ensureContext();
  }

  private createStudioReverb(ctx: AudioContext, duration: number, decay: number): ConvolverNode {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.45;
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse;
    return convolver;
  }

  public setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.masterGain && this.ctx) {
      const target = this.muted ? 0 : this.volume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const target = this.muted ? 0 : this.volume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setArpPattern(pattern: ArpPatternId): void {
    this.arpPattern = pattern;
  }

  public getArpPattern(): ArpPatternId {
    return this.arpPattern;
  }

  public setArpRate(rate: ArpRateId): void {
    this.arpRate = rate;
  }

  public getArpRate(): ArpRateId {
    return this.arpRate;
  }

  /**
   * Returns the master gain node so external AudioBuffer playback (e.g. Audio Import)
   * obeys the same volume slider and on/off mute switch as synthesized chords.
   */
  public getMasterOutput(): AudioNode {
    this.ensureContext();
    return this.masterGain!;
  }

  public stopAll(): void {
    for (const voice of this.activeOscs) {
      try {
        voice.stop();
      } catch {
        // Already stopped
      }
    }
    this.activeOscs = [];
  }

  /**
   * Plays a single MIDI note using the chosen studio instrument model.
   */
  public playNote(
    midi: number,
    options: {
      timbre?: InstrumentTimbre;
      duration?: number;
      velocity?: number;
      delay?: number;
    } = {}
  ): void {
    const { timbre = 'piano', duration = 1.6, velocity = 0.72, delay = 0 } = options;
    const ctx = this.ensureContext();
    if (!this.dryGain || !this.wetGain) return;

    const now = ctx.currentTime + delay;
    const freq = midiToFrequency(midi);
    const gainLevel = Math.max(0.05, Math.min(1, velocity)) * 0.24;

    if (timbre === 'piano') {
      this.synthPianoNote(ctx, freq, now, duration, gainLevel);
    } else if (timbre === 'guitar') {
      this.synthGuitarNote(ctx, freq, now, duration, gainLevel);
    } else if (timbre === 'epiano') {
      this.synthElectricPianoNote(ctx, freq, now, duration, gainLevel);
    } else {
      this.synthWarmPadNote(ctx, freq, now, duration, gainLevel);
    }
  }

  private registerStop(fn: () => void): void {
    this.activeOscs.push({ stop: fn });
    if (this.activeOscs.length > 48) {
      this.activeOscs.splice(0, this.activeOscs.length - 48);
    }
  }

  private synthPianoNote(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration: number,
    level: number
  ): void {
    const noteGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(freq * 7.5, 5800), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(freq * 2.1, 420), startTime + Math.min(duration, 1.4));
    filter.Q.value = 0.8;

    noteGain.gain.setValueAtTime(0.0001, startTime);
    noteGain.gain.linearRampToValueAtTime(level, startTime + 0.008);
    noteGain.gain.exponentialRampToValueAtTime(level * 0.42, startTime + 0.22);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.25);

    const partials = [
      { mult: 1, type: 'triangle' as OscillatorType, amp: 0.72, detune: 0 },
      { mult: 2, type: 'sine' as OscillatorType, amp: 0.26, detune: 1.5 },
      { mult: 3, type: 'sine' as OscillatorType, amp: 0.09, detune: -1.8 },
    ];

    const oscs: OscillatorNode[] = [];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(freq * p.mult, startTime);
      osc.detune.value = p.detune;
      g.gain.value = p.amp;
      osc.connect(g);
      g.connect(filter);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.35);
      oscs.push(osc);
    }

    filter.connect(noteGain);
    noteGain.connect(this.dryGain!);
    noteGain.connect(this.wetGain!);

    this.registerStop(() => {
      try {
        noteGain.gain.cancelScheduledValues(ctx.currentTime);
        noteGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
        oscs.forEach((o) => o.stop(ctx.currentTime + 0.16));
      } catch {
        // Ignore stopped oscillator
      }
    });
  }

  private synthGuitarNote(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration: number,
    level: number
  ): void {
    // Plucked string using filtered sawtooth + body harmonic resonance + brief pick transient
    const noteGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(freq * 9.5, 6200), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(freq * 1.8, 320), startTime + 0.45);
    filter.Q.value = 1.4;

    // Warm acoustic body peak
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'peaking';
    bodyFilter.frequency.value = 210;
    bodyFilter.Q.value = 1.1;
    bodyFilter.gain.value = 4.2;

    noteGain.gain.setValueAtTime(0.0001, startTime);
    noteGain.gain.linearRampToValueAtTime(level * 1.12, startTime + 0.006);
    noteGain.gain.exponentialRampToValueAtTime(level * 0.48, startTime + 0.16);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.3);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, startTime);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, startTime);
    osc2.detune.value = 2.5;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.22;

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(bodyFilter);
    bodyFilter.connect(noteGain);

    // Subtle nylon/steel pick attack burst
    const pickBufSize = Math.floor(ctx.sampleRate * 0.018);
    const pickBuf = ctx.createBuffer(1, pickBufSize, ctx.sampleRate);
    const pickData = pickBuf.getChannelData(0);
    for (let i = 0; i < pickBufSize; i++) {
      pickData[i] = (Math.random() * 2 - 1) * (1 - i / pickBufSize);
    }
    const pickNoise = ctx.createBufferSource();
    pickNoise.buffer = pickBuf;
    const pickFilter = ctx.createBiquadFilter();
    pickFilter.type = 'bandpass';
    pickFilter.frequency.value = Math.min(freq * 5, 3400);
    const pickGain = ctx.createGain();
    pickGain.gain.value = level * 0.35;
    pickNoise.connect(pickFilter);
    pickFilter.connect(pickGain);
    pickGain.connect(this.dryGain!);

    noteGain.connect(this.dryGain!);
    noteGain.connect(this.wetGain!);

    osc1.start(startTime);
    osc2.start(startTime);
    pickNoise.start(startTime);
    osc1.stop(startTime + duration + 0.38);
    osc2.stop(startTime + duration + 0.38);

    this.registerStop(() => {
      try {
        noteGain.gain.cancelScheduledValues(ctx.currentTime);
        noteGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
        osc1.stop(ctx.currentTime + 0.14);
        osc2.stop(ctx.currentTime + 0.14);
      } catch {
        // Already stopped
      }
    });
  }

  private synthElectricPianoNote(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration: number,
    level: number
  ): void {
    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, startTime);

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 14, startTime); // subtle Rhodes bell tine
    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(freq * 0.8, startTime);
    modGain.gain.exponentialRampToValueAtTime(0.1, startTime + 0.16);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);

    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(freq, startTime);
    body.detune.value = 3;
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.28;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(level * 0.95, startTime + 0.01);
    env.gain.exponentialRampToValueAtTime(level * 0.45, startTime + 0.32);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.35);

    carrier.connect(env);
    body.connect(bodyGain);
    bodyGain.connect(env);
    env.connect(this.dryGain!);
    env.connect(this.wetGain!);

    carrier.start(startTime);
    mod.start(startTime);
    body.start(startTime);
    carrier.stop(startTime + duration + 0.42);
    mod.stop(startTime + duration + 0.42);
    body.stop(startTime + duration + 0.42);

    this.registerStop(() => {
      try {
        env.gain.cancelScheduledValues(ctx.currentTime);
        env.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        carrier.stop(ctx.currentTime + 0.18);
        mod.stop(ctx.currentTime + 0.18);
        body.stop(ctx.currentTime + 0.18);
      } catch {
        // Ignore
      }
    });
  }

  private synthWarmPadNote(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration: number,
    level: number
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 1.6, startTime);
    filter.frequency.linearRampToValueAtTime(Math.min(freq * 4.2, 2600), startTime + Math.min(0.45, duration * 0.4));
    filter.frequency.linearRampToValueAtTime(freq * 1.9, startTime + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(level * 0.72, startTime + 0.12);
    env.gain.setValueAtTime(level * 0.6, startTime + Math.max(0.15, duration - 0.15));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.55);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc1.detune.value = -5;

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq, startTime);
    osc2.detune.value = 5;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(env);
    env.connect(this.dryGain!);
    env.connect(this.wetGain!);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.65);
    osc2.stop(startTime + duration + 0.65);

    this.registerStop(() => {
      try {
        env.gain.cancelScheduledValues(ctx.currentTime);
        env.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
        osc1.stop(ctx.currentTime + 0.25);
        osc2.stop(ctx.currentTime + 0.25);
      } catch {
        // Ignore
      }
    });
  }

  /**
   * Plays a chord across an ordered list of MIDI notes with natural timing
   * or a fingerpicking arpeggiator pattern when style === 'arpeggio'.
   */
  public playChord(
    midiNotes: number[],
    options: {
      timbre?: InstrumentTimbre;
      style?: PlayStyle;
      duration?: number;
      velocity?: number;
      arpPattern?: ArpPatternId;
      arpRate?: ArpRateId;
      bpm?: number;
    } = {}
  ): void {
    const {
      timbre = 'piano',
      style = 'strum-down',
      duration = 1.9,
      velocity = 0.78,
      arpPattern,
      arpRate,
      bpm = 92,
    } = options;
    if (midiNotes.length === 0) return;

    const sorted = [...midiNotes].sort((a, b) => a - b);

    if (style === 'arpeggio') {
      const pattern = arpPattern ?? this.arpPattern;
      const rateId = arpRate ?? this.arpRate;
      const rateDef = ARP_RATES.find((r) => r.id === rateId) ?? ARP_RATES[1];
      const safeBpm = Math.max(40, Math.min(240, bpm));
      const baseStepSec = (60 / safeBpm) * rateDef.beatsPerStep;
      const stepSec = pattern === 'waltz' ? Math.max(0.24, baseStepSec * 1.15) : baseStepSec;
      const steps = buildArpSequence(sorted, pattern);

      // Fit note ring naturally so bass & treble notes overlap warmly like real fingerpicking
      const maxEndTime = steps.length * stepSec;
      const ringDuration = Math.max(0.75, Math.min(duration, Math.max(1.25, maxEndTime * 0.75)));

      steps.forEach((step, idx) => {
        const startDelay = idx * stepSec;
        step.midis.forEach((midi, chordNoteIdx) => {
          const slightRoll = chordNoteIdx * 0.014;
          const tailDur = Math.max(0.55, ringDuration - (step.midis.length > 1 ? 0.15 : 0));
          this.playNote(midi, {
            timbre,
            duration: tailDur,
            velocity: velocity * step.velScale,
            delay: startDelay + slightRoll,
          });
        });
      });
      return;
    }

    const ordered = style === 'strum-up' ? [...sorted].reverse() : sorted;

    let stepDelay = 0;
    if (style === 'block') stepDelay = 0.006;
    else if (style === 'strum-down' || style === 'strum-up') {
      stepDelay = timbre === 'guitar' ? 0.036 : 0.022;
    }

    ordered.forEach((midi, idx) => {
      const velScale = idx === 0 ? 1 : 0.92 - Math.min(0.18, idx * 0.02);
      this.playNote(midi, {
        timbre,
        duration,
        velocity: velocity * velScale,
        delay: idx * stepDelay,
      });
    });
  }

  /**
   * Subtle wooden studio metronome click.
   */
  public playMetronomeClick(accent = false): void {
    const ctx = this.ensureContext();
    if (!this.dryGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 620 : 420, now + 0.035);
    gain.gain.setValueAtTime(accent ? 0.14 : 0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.dryGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }
}

export const audioEngine = new StudioAudioEngine();
