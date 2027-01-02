(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const GUITAR_TUNING_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
  const GUITAR_LABELS = ['E', 'A', 'D', 'G', 'B', 'e'];

  const QUALITIES = [
    { id: 'maj', label: 'Major', suffix: '', intervals: [0, 4, 7], names: ['1', '3', '5'] },
    { id: 'min', label: 'Minor', suffix: 'm', intervals: [0, 3, 7], names: ['1', 'b3', '5'] },
    { id: '7', label: 'Dom 7', suffix: '7', intervals: [0, 4, 7, 10], names: ['1', '3', '5', 'b7'] },
    { id: 'maj7', label: 'Maj 7', suffix: 'maj7', intervals: [0, 4, 7, 11], names: ['1', '3', '5', '7'] },
    { id: 'min7', label: 'Min 7', suffix: 'm7', intervals: [0, 3, 7, 10], names: ['1', 'b3', '5', 'b7'] },
    { id: 'sus2', label: 'Sus 2', suffix: 'sus2', intervals: [0, 2, 7], names: ['1', '2', '5'] },
    { id: 'sus4', label: 'Sus 4', suffix: 'sus4', intervals: [0, 5, 7], names: ['1', '4', '5'] },
    { id: 'dim', label: 'Dim', suffix: 'dim', intervals: [0, 3, 6], names: ['1', 'b3', 'b5'] },
    { id: 'aug', label: 'Aug', suffix: 'aug', intervals: [0, 4, 8], names: ['1', '3', '#5'] },
    { id: '5', label: 'Power 5', suffix: '5', intervals: [0, 7], names: ['1', '5'] },
  ];

  const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  const state = {
    root: 0,
    quality: 'maj',
    pref: 'sharp',
    playStyle: 'strum',
    arpPattern: 'up',
    volume: 0.8,
    muted: false,
    bpm: 100,
    progression: [
      { root: 0, quality: 'maj' },
      { root: 7, quality: 'maj' },
      { root: 9, quality: 'min' },
      { root: 5, quality: 'maj' },
    ],
    progTimer: null,
    progStep: -1,
    audio: {
      buffer: null,
      fileName: '',
      keyRoot: 0,
      keyMode: 'major',
      source: null,
      analyser: null,
      raf: null,
      startedAt: 0,
      offset: 0,
      playing: false,
      smoothed: new Array(12).fill(0),
      lastDraw: 0,
      lastDetect: 0,
      peaks: [],
    },
  };

  let audioCtx = null;
  let masterGain = null;

  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = state.muted ? 0 : state.volume;
      masterGain.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return { ctx: audioCtx, master: masterGain };
  }

  function updateMasterGain() {
    if (masterGain && audioCtx) {
      const target = state.muted ? 0 : state.volume;
      masterGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.02);
    }
    const readout = document.getElementById('vol-readout');
    const muteBtn = document.getElementById('mute-btn');
    const slider = document.getElementById('vol-slider');
    const pct = Math.round(state.volume * 100);
    if (readout) readout.textContent = state.muted ? 'Off' : `${pct}%`;
    if (slider) slider.value = String(pct);
    if (muteBtn) {
      muteBtn.textContent = state.muted ? 'Sound Off' : 'Sound On';
      muteBtn.classList.toggle('muted', state.muted);
      muteBtn.setAttribute('aria-pressed', String(state.muted));
    }
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function getNoteName(pc) {
    const idx = ((pc % 12) + 12) % 12;
    return state.pref === 'flat' ? FLAT_NOTES[idx] : SHARP_NOTES[idx];
  }

  function getQuality(id) {
    return QUALITIES.find((q) => q.id === id) || QUALITIES[0];
  }

  function getChordName(root, qualityId) {
    return getNoteName(root) + getQuality(qualityId).suffix;
  }

  function getChordPitchClasses(root, qualityId) {
    const q = getQuality(qualityId);
    return q.intervals.map((semi) => (root + semi) % 12);
  }

  function getChordMidi(root, qualityId) {
    const q = getQuality(qualityId);
    const base = 48 + root; // C3..B3
    return q.intervals.map((semi) => base + semi);
  }

  function playNote(midi, startTime, duration, gainLevel) {
    const { ctx, master } = ensureAudio();
    const t0 = Math.max(ctx.currentTime, startTime);
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'triangle';
    osc2.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midi), t0);
    osc2.frequency.setValueAtTime(midiToFreq(midi), t0);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, t0);
    filter.frequency.exponentialRampToValueAtTime(620, t0 + duration);

    const mix = ctx.createGain();
    mix.gain.value = 0.22;

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gainLevel, t0 + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(filter);
    osc2.connect(mix);
    mix.connect(filter);
    filter.connect(env);
    env.connect(master);

    osc.start(t0);
    osc2.start(t0);
    osc.stop(t0 + duration + 0.04);
    osc2.stop(t0 + duration + 0.04);
  }

  function buildArpOrder(midis, pattern) {
    const base = midis.slice();
    if (base.length <= 1) return base;
    if (pattern === 'down') return base.slice().reverse();
    if (pattern === 'updown') {
      return base.concat(base.slice(1, -1).reverse());
    }
    if (pattern === 'travis') {
      const high = base[base.length - 1];
      const out = [];
      base.forEach((m, idx) => {
        out.push(m);
        if (idx % 2 === 0 && high !== m) out.push(high);
      });
      return out;
    }
    if (pattern === 'pima') {
      return [base[0], base[1 % base.length], base[2 % base.length], base[base.length - 1]];
    }
    return base;
  }

  function playChord(root, qualityId) {
    const { ctx } = ensureAudio();
    const midis = getChordMidi(root, qualityId);
    const now = ctx.currentTime + 0.01;

    if (state.playStyle === 'arp') {
      const seq = buildArpOrder(midis, state.arpPattern);
      const step = Math.max(0.11, Math.min(0.28, 30 / Math.max(45, state.bpm)));
      seq.forEach((midi, idx) => {
        playNote(midi, now + idx * step, 1.35, 0.24);
      });
    } else {
      midis.forEach((midi, idx) => {
        playNote(midi, now + idx * 0.028, 1.6, 0.22);
      });
    }
  }

  function makeSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach((k) => el.setAttribute(k, String(attrs[k])));
    return el;
  }

  function clearEl(el) {
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function renderChordHeader() {
    const q = getQuality(state.quality);
    const pcs = getChordPitchClasses(state.root, state.quality);
    const titleEl = document.getElementById('chord-title');
    const metaEl = document.getElementById('chord-meta');
    if (titleEl) titleEl.textContent = `${getNoteName(state.root)} ${q.label}`;
    if (metaEl) {
      metaEl.textContent = `Notes: ${pcs.map(getNoteName).join(' · ')}   |   Intervals: ${q.names.join(' · ')}`;
    }
  }

  function renderPickers() {
    const rootWrap = document.getElementById('root-buttons');
    const qualWrap = document.getElementById('quality-buttons');
    if (rootWrap) {
      clearEl(rootWrap);
      for (let i = 0; i < 12; i++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `chip-btn${state.root === i ? ' active' : ''}`;
        btn.textContent = getNoteName(i);
        btn.addEventListener('click', () => {
          state.root = i;
          renderAllStudio();
          playChord(state.root, state.quality);
        });
        rootWrap.appendChild(btn);
      }
    }
    if (qualWrap) {
      clearEl(qualWrap);
      QUALITIES.forEach((q) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `chip-btn${state.quality === q.id ? ' active' : ''}`;
        btn.textContent = q.label;
        btn.addEventListener('click', () => {
          state.quality = q.id;
          renderAllStudio();
          playChord(state.root, state.quality);
        });
        qualWrap.appendChild(btn);
      });
    }
  }

  function renderFretboard() {
    const svg = document.getElementById('fretboard-svg');
    if (!svg) return;
    clearEl(svg);

    const pcs = getChordPitchClasses(state.root, state.quality);
    const startX = 48;
    const fretCount = 12;
    const fretW = 65;
    const topY = 26;
    const rowGap = 30;
    const boardH = rowGap * 5;

    // Wood background
    svg.appendChild(
      makeSvgEl('rect', {
        x: startX,
        y: topY,
        width: fretW * fretCount,
        height: boardH,
        rx: 6,
        fill: '#15171c',
        stroke: '#2a2e37',
      })
    );

    // Fret inlays
    [3, 5, 7, 9, 12].forEach((f) => {
      const cx = startX + (f - 0.5) * fretW;
      if (f === 12) {
        svg.appendChild(makeSvgEl('circle', { cx, cy: topY + rowGap * 1.5, r: 4, fill: '#282d38' }));
        svg.appendChild(makeSvgEl('circle', { cx, cy: topY + rowGap * 3.5, r: 4, fill: '#282d38' }));
      } else {
        svg.appendChild(makeSvgEl('circle', { cx, cy: topY + boardH / 2, r: 4, fill: '#282d38' }));
      }
      const lbl = makeSvgEl('text', {
        x: cx,
        y: topY + boardH + 26,
        fill: '#6f7685',
        'font-size': 11,
        'font-family': 'IBM Plex Mono, monospace',
        'text-anchor': 'middle',
      });
      lbl.textContent = String(f);
      svg.appendChild(lbl);
    });

    // Fret wires
    for (let f = 0; f <= fretCount; f++) {
      const x = startX + f * fretW;
      svg.appendChild(
        makeSvgEl('line', {
          x1: x,
          y1: topY,
          x2: x,
          y2: topY + boardH,
          stroke: f === 0 ? '#a0a6b3' : '#2f3542',
          'stroke-width': f === 0 ? 4 : 1.5,
        })
      );
    }

    // Strings (high e on top)
    for (let row = 0; row < 6; row++) {
      const stringIdx = 5 - row;
      const y = topY + row * rowGap;
      svg.appendChild(
        makeSvgEl('line', {
          x1: startX,
          y1: y,
          x2: startX + fretW * fretCount,
          y2: y,
          stroke: '#555d6e',
          'stroke-width': 1 + (5 - stringIdx) * 0.25,
        })
      );

      const sLabel = makeSvgEl('text', {
        x: 16,
        y: y + 4,
        fill: '#a0a6b3',
        'font-size': 12,
        'font-family': 'IBM Plex Mono, monospace',
        'text-anchor': 'middle',
      });
      sLabel.textContent = GUITAR_LABELS[stringIdx];
      svg.appendChild(sLabel);

      for (let f = 0; f <= fretCount; f++) {
        const midi = GUITAR_TUNING_MIDI[stringIdx] + f;
        const pc = midi % 12;
        const isRoot = pc === state.root;
        const inChord = pcs.indexOf(pc) !== -1;
        const cx = f === 0 ? startX - 14 : startX + (f - 0.5) * fretW;

        const hit = makeSvgEl('g', { class: 'svg-note-hit' });
        if (inChord) {
          hit.appendChild(
            makeSvgEl('circle', {
              cx,
              cy: y,
              r: isRoot ? 11 : 10,
              fill: isRoot ? '#e5a13d' : '#5f97de',
            })
          );
          const txt = makeSvgEl('text', {
            x: cx,
            y: y + 4,
            fill: '#111214',
            'font-size': 9.5,
            'font-weight': 700,
            'font-family': 'IBM Plex Mono, monospace',
            'text-anchor': 'middle',
          });
          txt.textContent = getNoteName(pc);
          hit.appendChild(txt);
        } else {
          hit.appendChild(
            makeSvgEl('circle', { cx, cy: y, r: 10, fill: 'transparent' })
          );
        }

        hit.addEventListener('click', () => {
          const { ctx } = ensureAudio();
          playNote(midi, ctx.currentTime + 0.005, 1.1, 0.28);
        });
        svg.appendChild(hit);
      }
    }
  }

  function renderPiano() {
    const svg = document.getElementById('piano-svg');
    if (!svg) return;
    clearEl(svg);

    const pcs = getChordPitchClasses(state.root, state.quality);
    const whiteOffsets = [0, 2, 4, 5, 7, 9, 11];
    const blackSpecs = [
      { off: 1, xIdx: 0.7 },
      { off: 3, xIdx: 1.7 },
      { off: 6, xIdx: 3.7 },
      { off: 8, xIdx: 4.7 },
      { off: 10, xIdx: 5.7 },
    ];
    const wWidth = 38;
    const wHeight = 142;
    const startX = 14;
    const startY = 7;

    // White keys (2 octaves: C3..B4)
    for (let oct = 0; oct < 2; oct++) {
      whiteOffsets.forEach((semi, idx) => {
        const midi = 48 + oct * 12 + semi;
        const pc = midi % 12;
        const x = startX + (oct * 7 + idx) * wWidth;
        const isRoot = pc === state.root;
        const inChord = pcs.indexOf(pc) !== -1;

        const g = makeSvgEl('g', { class: 'svg-note-hit' });
        g.appendChild(
          makeSvgEl('rect', {
            x,
            y: startY,
            width: wWidth - 2,
            height: wHeight,
            rx: 4,
            fill: isRoot ? '#e5a13d' : inChord ? '#5f97de' : '#eceef2',
            stroke: '#2a2e37',
          })
        );
        const lbl = makeSvgEl('text', {
          x: x + (wWidth - 2) / 2,
          y: startY + wHeight - 12,
          fill: inChord ? '#111214' : '#555d6e',
          'font-size': 10,
          'font-weight': inChord ? 700 : 500,
          'font-family': 'IBM Plex Mono, monospace',
          'text-anchor': 'middle',
        });
        lbl.textContent = getNoteName(pc);
        g.appendChild(lbl);
        g.addEventListener('click', () => {
          const { ctx } = ensureAudio();
          playNote(midi, ctx.currentTime + 0.005, 1.1, 0.28);
        });
        svg.appendChild(g);
      });
    }

    // Black keys
    for (let oct = 0; oct < 2; oct++) {
      blackSpecs.forEach((spec) => {
        const midi = 48 + oct * 12 + spec.off;
        const pc = midi % 12;
        const x = startX + (oct * 7 + spec.xIdx) * wWidth;
        const isRoot = pc === state.root;
        const inChord = pcs.indexOf(pc) !== -1;

        const g = makeSvgEl('g', { class: 'svg-note-hit' });
        g.appendChild(
          makeSvgEl('rect', {
            x,
            y: startY,
            width: 24,
            height: 88,
            rx: 3,
            fill: isRoot ? '#e5a13d' : inChord ? '#5f97de' : '#1f232b',
            stroke: '#111214',
          })
        );
        if (inChord) {
          const lbl = makeSvgEl('text', {
            x: x + 12,
            y: startY + 74,
            fill: '#111214',
            'font-size': 8.5,
            'font-weight': 700,
            'font-family': 'IBM Plex Mono, monospace',
            'text-anchor': 'middle',
          });
          lbl.textContent = getNoteName(pc);
          g.appendChild(lbl);
        }
        g.addEventListener('click', () => {
          const { ctx } = ensureAudio();
          playNote(midi, ctx.currentTime + 0.005, 1.1, 0.28);
        });
        svg.appendChild(g);
      });
    }
  }

  function renderAllStudio() {
    renderChordHeader();
    renderPickers();
    renderFretboard();
    renderPiano();
  }

  function getRoman(root, qualityId, keyRoot) {
    const diff = ((root - keyRoot) % 12 + 12) % 12;
    const map = {
      0: 'I',
      2: 'II',
      3: 'bIII',
      4: 'III',
      5: 'IV',
      7: 'V',
      8: 'bVI',
      9: 'VI',
      10: 'bVII',
      11: 'VII',
    };
    const base = map[diff] || '?';
    return qualityId === 'min' || qualityId === 'min7' || qualityId === 'dim'
      ? base.toLowerCase()
      : base;
  }

  function renderProgression() {
    const wrap = document.getElementById('progression-list');
    if (!wrap) return;
    clearEl(wrap);

    if (state.progression.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No chords yet. Add chords from Chord Studio or load a suggestion from Audio Import.';
      wrap.appendChild(empty);
      return;
    }

    const keyRoot = state.progression[0].root;
    state.progression.forEach((slot, idx) => {
      const card = document.createElement('div');
      card.className = `prog-slot${state.progStep === idx ? ' playing' : ''}`;

      const top = document.createElement('div');
      top.className = 'prog-slot-top';
      const name = document.createElement('span');
      name.className = 'prog-name';
      name.textContent = getChordName(slot.root, slot.quality);
      const rom = document.createElement('span');
      rom.className = 'mono prog-roman';
      rom.textContent = getRoman(slot.root, slot.quality, keyRoot);
      top.appendChild(name);
      top.appendChild(rom);

      const notes = document.createElement('div');
      notes.className = 'mono prog-notes';
      notes.textContent = getChordPitchClasses(slot.root, slot.quality).map(getNoteName).join(' · ');

      const actions = document.createElement('div');
      actions.className = 'prog-actions';
      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.textContent = 'Play';
      playBtn.addEventListener('click', () => {
        state.root = slot.root;
        state.quality = slot.quality;
        renderAllStudio();
        playChord(slot.root, slot.quality);
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.textContent = 'Remove';
      delBtn.addEventListener('click', () => {
        state.progression.splice(idx, 1);
        renderProgression();
      });
      actions.appendChild(playBtn);
      actions.appendChild(delBtn);

      card.appendChild(top);
      card.appendChild(notes);
      card.appendChild(actions);
      wrap.appendChild(card);
    });
  }

  function stopProgression() {
    if (state.progTimer !== null) {
      window.clearInterval(state.progTimer);
      state.progTimer = null;
    }
    state.progStep = -1;
    const btn = document.getElementById('play-prog-btn');
    if (btn) btn.textContent = 'Play Loop';
    renderProgression();
  }

  function toggleProgression() {
    if (state.progTimer !== null) {
      stopProgression();
      return;
    }
    if (state.progression.length === 0) return;

    const btn = document.getElementById('play-prog-btn');
    if (btn) btn.textContent = 'Stop Loop';

    const playNext = () => {
      if (state.progression.length === 0) {
        stopProgression();
        return;
      }
      state.progStep = (state.progStep + 1) % state.progression.length;
      const slot = state.progression[state.progStep];
      state.root = slot.root;
      state.quality = slot.quality;
      renderAllStudio();
      renderProgression();
      playChord(slot.root, slot.quality);
    };

    playNext();
    const barMs = (60 / Math.max(45, state.bpm)) * 4 * 1000;
    state.progTimer = window.setInterval(playNext, barMs);
  }

  /* ---- Audio Import + Real-Time FFT Chromagram ---- */
  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  function initChromaBars() {
    const wrap = document.getElementById('chroma-bars');
    if (!wrap) return;
    clearEl(wrap);
    for (let pc = 0; pc < 12; pc++) {
      const col = document.createElement('div');
      col.className = 'chroma-col';
      const barWrap = document.createElement('div');
      barWrap.className = 'chroma-bar-wrap';
      const bar = document.createElement('div');
      bar.className = 'chroma-bar';
      bar.id = `chroma-bar-${pc}`;
      bar.style.height = '6%';
      barWrap.appendChild(bar);
      const lbl = document.createElement('span');
      lbl.className = 'chroma-label';
      lbl.id = `chroma-lbl-${pc}`;
      lbl.textContent = getNoteName(pc);
      col.appendChild(barWrap);
      col.appendChild(lbl);
      wrap.appendChild(col);
    }
  }

  function updateChromaBars(values, rootPc) {
    for (let pc = 0; pc < 12; pc++) {
      const bar = document.getElementById(`chroma-bar-${pc}`);
      const lbl = document.getElementById(`chroma-lbl-${pc}`);
      if (bar) {
        const pct = Math.max(5, Math.min(100, Math.round(values[pc] * 100)));
        bar.style.height = `${pct}%`;
        bar.classList.toggle('root', rootPc === pc && values[pc] > 0.12);
        bar.classList.toggle('strong', rootPc !== pc && values[pc] > 0.52);
      }
      if (lbl) lbl.textContent = getNoteName(pc);
    }
  }

  function cosineSim(a, b) {
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < 12; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    return dot / Math.sqrt(Math.max(1e-9, na * nb));
  }

  function estimateKey(buffer) {
    const ch = buffer.getChannelData(0);
    const sr = buffer.sampleRate;
    const chroma = new Array(12).fill(0);
    const step = Math.max(1, Math.floor(ch.length / 40000));
    const binSize = 1024;
    const maxSamples = Math.min(ch.length, sr * 45);
    let count = 0;

    for (let start = 0; start + binSize < maxSamples; start += Math.max(binSize, step * 512)) {
      let energy = 0;
      for (let i = 0; i < binSize; i++) energy += Math.abs(ch[start + i]);
      if (energy < 1) continue;
      count++;
      // Simple zero-crossing energy spread fallback weighted by pitch class buckets via Goertzel
      for (let pc = 0; pc < 12; pc++) {
        let pcPower = 0;
        for (let oct = 2; oct <= 4; oct++) {
          const freq = midiToFreq(oct * 12 + pc);
          const w = (2 * Math.PI * freq) / sr;
          const coeff = 2 * Math.cos(w);
          let s1 = 0;
          let s2 = 0;
          for (let i = 0; i < binSize; i++) {
            const s0 = ch[start + i] + coeff * s1 - s2;
            s2 = s1;
            s1 = s0;
          }
          pcPower += Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2);
        }
        chroma[pc] += Math.sqrt(pcPower);
      }
      if (count >= 24) break;
    }

    let bestScore = -1;
    let bestRoot = 0;
    let bestMode = 'major';
    for (let r = 0; r < 12; r++) {
      const majRot = MAJOR_PROFILE.map((_, i) => MAJOR_PROFILE[(i - r + 12) % 12]);
      const minRot = MINOR_PROFILE.map((_, i) => MINOR_PROFILE[(i - r + 12) % 12]);
      const sMaj = cosineSim(chroma, majRot);
      const sMin = cosineSim(chroma, minRot);
      if (sMaj > bestScore) {
        bestScore = sMaj;
        bestRoot = r;
        bestMode = 'major';
      }
      if (sMin > bestScore) {
        bestScore = sMin;
        bestRoot = r;
        bestMode = 'minor';
      }
    }
    return { root: bestRoot, mode: bestMode };
  }

  function matchChord(chroma, keyRoot, keyMode) {
    const scale = keyMode === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    let best = { root: keyRoot, quality: keyMode === 'minor' ? 'min' : 'maj', score: -1 };
    for (let r = 0; r < 12; r++) {
      QUALITIES.slice(0, 7).forEach((q) => {
        const tpl = new Array(12).fill(0);
        q.intervals.forEach((semi, idx) => {
          tpl[(r + semi) % 12] = idx === 0 ? 1.15 : 0.9;
        });
        let inKey = 0;
        q.intervals.forEach((semi) => {
          if (scale.indexOf((r + semi - keyRoot + 12) % 12) !== -1) inKey++;
        });
        const bonus = (inKey / q.intervals.length) * 0.08 + (q.id === 'maj' || q.id === 'min' ? 0.05 : 0);
        const score = cosineSim(chroma, tpl) + bonus;
        if (score > best.score) {
          best = { root: r, quality: q.id, score };
        }
      });
    }
    const conf = Math.max(0.28, Math.min(0.99, (best.score - 0.3) / 0.72));
    return { root: best.root, quality: best.quality, confidence: conf };
  }

  function buildSuggestions(keyRoot, keyMode) {
    const wrap = document.getElementById('suggestions-grid');
    if (!wrap) return;
    clearEl(wrap);

    const patterns =
      keyMode === 'minor'
        ? [
            {
              style: 'Emotional Pop',
              title: 'i – bVI – bIII – bVII',
              steps: [
                { off: 0, q: 'min' },
                { off: 8, q: 'maj' },
                { off: 3, q: 'maj' },
                { off: 10, q: 'maj' },
              ],
            },
            {
              style: 'Indie Acoustic',
              title: 'i – iv – bVII – bIII',
              steps: [
                { off: 0, q: 'min' },
                { off: 5, q: 'min' },
                { off: 10, q: 'maj' },
                { off: 3, q: 'maj' },
              ],
            },
            {
              style: 'Smooth Ballad',
              title: 'i7 – iv7 – bVI – V7',
              steps: [
                { off: 0, q: 'min7' },
                { off: 5, q: 'min7' },
                { off: 8, q: 'maj' },
                { off: 7, q: '7' },
              ],
            },
          ]
        : [
            {
              style: 'Anthem Pop',
              title: 'I – V – vi – IV',
              steps: [
                { off: 0, q: 'maj' },
                { off: 7, q: 'maj' },
                { off: 9, q: 'min' },
                { off: 5, q: 'maj' },
              ],
            },
            {
              style: 'Warm Folk',
              title: 'vi – IV – I – V',
              steps: [
                { off: 9, q: 'min' },
                { off: 5, q: 'maj' },
                { off: 0, q: 'maj' },
                { off: 7, q: 'maj' },
              ],
            },
            {
              style: 'Jazz Groove',
              title: 'ii7 – V7 – Imaj7 – vi7',
              steps: [
                { off: 2, q: 'min7' },
                { off: 7, q: '7' },
                { off: 0, q: 'maj7' },
                { off: 9, q: 'min7' },
              ],
            },
          ];

    patterns.forEach((pat) => {
      const chords = pat.steps.map((s) => ({ root: (keyRoot + s.off) % 12, quality: s.q }));
      const card = document.createElement('div');
      card.className = 'sug-card';

      const info = document.createElement('div');
      const styleEl = document.createElement('p');
      styleEl.className = 'sug-style';
      styleEl.textContent = pat.style;
      const nameEl = document.createElement('h5');
      nameEl.className = 'sug-name';
      nameEl.textContent = pat.title;
      const chordEl = document.createElement('p');
      chordEl.className = 'mono sug-chords';
      chordEl.textContent = chords.map((c) => getChordName(c.root, c.quality)).join(' · ');
      info.appendChild(styleEl);
      info.appendChild(nameEl);
      info.appendChild(chordEl);

      const btns = document.createElement('div');
      btns.className = 'toolbar';
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'btn-secondary';
      prevBtn.textContent = 'Preview';
      prevBtn.addEventListener('click', () => {
        chords.forEach((c, idx) => {
          window.setTimeout(() => playChord(c.root, c.quality), idx * 900);
        });
      });

      const useBtn = document.createElement('button');
      useBtn.type = 'button';
      useBtn.className = 'btn-primary';
      useBtn.textContent = 'Load';
      useBtn.addEventListener('click', () => {
        state.progression = chords;
        renderProgression();
        switchTab('progression');
      });

      btns.appendChild(prevBtn);
      btns.appendChild(useBtn);
      card.appendChild(info);
      card.appendChild(btns);
      wrap.appendChild(card);
    });
  }

  function computePeaks(buffer, count) {
    const ch = buffer.getChannelData(0);
    const block = Math.max(1, Math.floor(ch.length / count));
    const peaks = [];
    for (let i = 0; i < count; i++) {
      let max = 0;
      const start = i * block;
      for (let j = 0; j < block && start + j < ch.length; j += Math.max(1, Math.floor(block / 64))) {
        const v = Math.abs(ch[start + j]);
        if (v > max) max = v;
      }
      peaks.push(max);
    }
    return peaks;
  }

  function drawWaveform(progress) {
    const canvas = document.getElementById('waveform-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const peaks = state.audio.peaks;
    if (!peaks.length) return;
    const barW = w / peaks.length;
    const playX = w * Math.max(0, Math.min(1, progress));

    peaks.forEach((p, idx) => {
      const x = idx * barW;
      const barH = Math.max(4, p * (h - 14));
      ctx.fillStyle = x <= playX ? '#e5a13d' : '#3a4150';
      ctx.fillRect(x, (h - barH) / 2, Math.max(1.5, barW - 1), barH);
    });

    ctx.fillStyle = '#f1f2f5';
    ctx.fillRect(playX, 0, 2, h);
  }

  function stopAudioPlayback(resetOffset) {
    if (state.audio.raf !== null) {
      cancelAnimationFrame(state.audio.raf);
      state.audio.raf = null;
    }
    if (state.audio.source) {
      try {
        state.audio.source.onended = null;
        state.audio.source.stop();
        state.audio.source.disconnect();
      } catch {
        // Already stopped
      }
      state.audio.source = null;
    }
    if (state.audio.analyser) {
      try {
        state.audio.analyser.disconnect();
      } catch {
        // Already disconnected
      }
      state.audio.analyser = null;
    }
    state.audio.playing = false;
    if (resetOffset) {
      state.audio.offset = 0;
      state.audio.smoothed.fill(0);
      updateChromaBars(state.audio.smoothed, -1);
      drawWaveform(0);
      const timeEl = document.getElementById('audio-time');
      if (timeEl && state.audio.buffer) {
        timeEl.textContent = `0:00 / ${formatTime(state.audio.buffer.duration)}`;
      }
      const readout = document.getElementById('live-fft-readout');
      if (readout) readout.textContent = 'Waiting for playback...';
    }
    const playBtn = document.getElementById('audio-play-btn');
    if (playBtn) playBtn.textContent = 'Play';
  }

  function startAudioPlayback(startSec) {
    const buf = state.audio.buffer;
    if (!buf) return;
    stopAudioPlayback(false);

    const { ctx, master } = ensureAudio();
    const source = ctx.createBufferSource();
    source.buffer = buf;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.72;

    // Connect source -> analyser -> master so live FFT still reads when muted
    source.connect(analyser);
    analyser.connect(master);

    const safeStart = Math.max(0, Math.min(buf.duration - 0.05, startSec));
    state.audio.source = source;
    state.audio.analyser = analyser;
    state.audio.offset = safeStart;
    state.audio.startedAt = ctx.currentTime;
    state.audio.playing = true;

    const playBtn = document.getElementById('audio-play-btn');
    if (playBtn) playBtn.textContent = 'Pause';

    source.onended = () => {
      if (state.audio.source === source) {
        stopAudioPlayback(true);
      }
    };
    source.start(0, safeStart);

    const freqBuf = new Float32Array(analyser.frequencyBinCount);
    const binHz = ctx.sampleRate / analyser.fftSize;
    const minBin = Math.max(1, Math.floor(75 / binHz));
    const maxBin = Math.min(analyser.frequencyBinCount - 1, Math.ceil(1200 / binHz));

    const tick = () => {
      if (!state.audio.playing) return;
      const pos = Math.min(buf.duration, state.audio.offset + (ctx.currentTime - state.audio.startedAt));
      drawWaveform(pos / buf.duration);
      const timeEl = document.getElementById('audio-time');
      if (timeEl) timeEl.textContent = `${formatTime(pos)} / ${formatTime(buf.duration)}`;

      const nowMs = performance.now();
      if (nowMs - state.audio.lastDraw >= 55) {
        state.audio.lastDraw = nowMs;
        analyser.getFloatFrequencyData(freqBuf);
        const raw = new Array(12).fill(0);
        let rawMax = 0;
        for (let b = minBin; b <= maxBin; b++) {
          const db = freqBuf[b];
          if (db <= -82 || !Number.isFinite(db)) continue;
          const lin = Math.pow(10, (db + 82) / 36) - 1;
          if (lin <= 0) continue;
          const freq = b * binHz;
          const midi = 69 + 12 * Math.log2(freq / 440);
          const pc = ((Math.round(midi) % 12) + 12) % 12;
          raw[pc] += lin * (freq >= 150 && freq <= 520 ? 1.15 : 0.85);
        }
        for (let pc = 0; pc < 12; pc++) if (raw[pc] > rawMax) rawMax = raw[pc];
        let sMax = 0;
        let sSum = 0;
        for (let pc = 0; pc < 12; pc++) {
          const norm = rawMax > 0.001 ? raw[pc] / rawMax : 0;
          state.audio.smoothed[pc] = state.audio.smoothed[pc] * 0.72 + norm * 0.28;
          if (state.audio.smoothed[pc] > sMax) sMax = state.audio.smoothed[pc];
          sSum += state.audio.smoothed[pc];
        }
        const disp = sMax > 0.02 ? state.audio.smoothed.map((v) => v / sMax) : new Array(12).fill(0);

        if (nowMs - state.audio.lastDetect >= 140) {
          state.audio.lastDetect = nowMs;
          const readout = document.getElementById('live-fft-readout');
          if (rawMax > 0.025 && sSum > 0.45) {
            const matched = matchChord(disp, state.audio.keyRoot, state.audio.keyMode);
            updateChromaBars(disp, matched.root);
            if (readout) {
              readout.textContent = `Live FFT: ${getChordName(matched.root, matched.quality)} · ${Math.round(matched.confidence * 100)}%`;
            }
          } else {
            updateChromaBars(disp, -1);
            if (readout) readout.textContent = 'Listening to frequency...';
          }
        } else {
          updateChromaBars(disp, -1);
        }
      }

      state.audio.raf = requestAnimationFrame(tick);
    };
    state.audio.raf = requestAnimationFrame(tick);
  }

  async function handleAudioFile(file) {
    if (!file) return;
    const status = document.getElementById('audio-status');
    if (status) status.textContent = `Decoding ${file.name}...`;
    stopAudioPlayback(true);

    try {
      const { ctx } = ensureAudio();
      const arr = await file.arrayBuffer();
      const buffer = await ctx.decodeAudioData(arr.slice(0));
      const key = estimateKey(buffer);

      state.audio.buffer = buffer;
      state.audio.fileName = file.name;
      state.audio.keyRoot = key.root;
      state.audio.keyMode = key.mode;
      state.audio.peaks = computePeaks(buffer, 240);

      document.getElementById('audio-workspace')?.classList.remove('hidden');
      const nameEl = document.getElementById('track-name');
      const keyEl = document.getElementById('track-key');
      const timeEl = document.getElementById('audio-time');
      if (nameEl) nameEl.textContent = file.name;
      if (keyEl) keyEl.textContent = `Estimated Key: ${getNoteName(key.root)} ${key.mode === 'major' ? 'Major' : 'Minor'}`;
      if (timeEl) timeEl.textContent = `0:00 / ${formatTime(buffer.duration)}`;

      drawWaveform(0);
      buildSuggestions(key.root, key.mode);
      if (status) status.textContent = 'Ready — press Play for live FFT chord detection.';
    } catch {
      if (status) status.textContent = 'Could not decode that file. Please try an MP3 or WAV audio file.';
    }
  }

  function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
  }

  function bindEvents() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('mute-btn')?.addEventListener('click', () => {
      state.muted = !state.muted;
      updateMasterGain();
    });
    document.getElementById('vol-down-btn')?.addEventListener('click', () => {
      state.volume = Math.max(0, Math.round((state.volume - 0.1) * 100) / 100);
      if (state.volume === 0) state.muted = true;
      updateMasterGain();
    });
    document.getElementById('vol-up-btn')?.addEventListener('click', () => {
      state.volume = Math.min(1, Math.round((state.volume + 0.1) * 100) / 100);
      state.muted = false;
      updateMasterGain();
    });
    document.getElementById('vol-slider')?.addEventListener('input', (e) => {
      state.volume = Number(e.target.value) / 100;
      state.muted = state.volume <= 0;
      updateMasterGain();
    });

    document.querySelectorAll('[data-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.playStyle = btn.dataset.style;
        document.querySelectorAll('[data-style]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    document.querySelectorAll('[data-pref]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.pref = btn.dataset.pref;
        document.querySelectorAll('[data-pref]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        renderAllStudio();
        renderProgression();
        updateChromaBars(state.audio.smoothed, -1);
      });
    });

    document.getElementById('arp-pattern')?.addEventListener('change', (e) => {
      state.arpPattern = e.target.value;
    });

    document.getElementById('play-chord-btn')?.addEventListener('click', () => {
      playChord(state.root, state.quality);
    });

    document.getElementById('add-to-prog-btn')?.addEventListener('click', () => {
      state.progression.push({ root: state.root, quality: state.quality });
      renderProgression();
      const btn = document.getElementById('add-to-prog-btn');
      if (btn) {
        btn.textContent = 'Added!';
        window.setTimeout(() => {
          btn.textContent = '+ Add to Progression';
        }, 700);
      }
    });

    document.getElementById('bpm-input')?.addEventListener('change', (e) => {
      const val = Math.max(45, Math.min(200, Number(e.target.value) || 100));
      state.bpm = val;
      e.target.value = String(val);
      if (state.progTimer !== null) {
        stopProgression();
        toggleProgression();
      }
    });

    document.getElementById('play-prog-btn')?.addEventListener('click', toggleProgression);
    document.getElementById('clear-prog-btn')?.addEventListener('click', () => {
      stopProgression();
      state.progression = [];
      renderProgression();
    });
    document.getElementById('copy-prog-btn')?.addEventListener('click', async () => {
      const text = state.progression.map((s) => getChordName(s.root, s.quality)).join(' | ');
      const btn = document.getElementById('copy-prog-btn');
      try {
        await navigator.clipboard.writeText(text);
        if (btn) {
          btn.textContent = 'Copied!';
          window.setTimeout(() => {
            btn.textContent = 'Copy Chart';
          }, 1200);
        }
      } catch {
        // Clipboard blocked
      }
    });

    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('audio-file-input');
    dropZone?.addEventListener('click', () => fileInput?.click());
    dropZone?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput?.click();
      }
    });
    dropZone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('dragging');
    });
    dropZone?.addEventListener('dragleave', () => dropZone.classList.remove('dragging'));
    dropZone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('dragging');
      if (e.dataTransfer?.files?.length) {
        void handleAudioFile(e.dataTransfer.files[0]);
      }
    });
    fileInput?.addEventListener('change', (e) => {
      if (e.target.files?.length) {
        void handleAudioFile(e.target.files[0]);
      }
      e.target.value = '';
    });

    document.getElementById('audio-play-btn')?.addEventListener('click', () => {
      if (!state.audio.buffer) return;
      if (state.audio.playing && audioCtx) {
        state.audio.offset = Math.min(
          state.audio.buffer.duration,
          state.audio.offset + (audioCtx.currentTime - state.audio.startedAt)
        );
        stopAudioPlayback(false);
      } else {
        startAudioPlayback(state.audio.offset);
      }
    });

    document.getElementById('audio-stop-btn')?.addEventListener('click', () => {
      stopAudioPlayback(true);
    });

    document.getElementById('waveform-canvas')?.addEventListener('click', (e) => {
      if (!state.audio.buffer) return;
      const rect = e.target.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const seekSec = ratio * state.audio.buffer.duration;
      state.audio.offset = seekSec;
      drawWaveform(ratio);
      if (state.audio.playing) {
        startAudioPlayback(seekSec);
      } else {
        const timeEl = document.getElementById('audio-time');
        if (timeEl) timeEl.textContent = `${formatTime(seekSec)} / ${formatTime(state.audio.buffer.duration)}`;
      }
    });
  }

  initChromaBars();
  updateMasterGain();
  renderAllStudio();
  renderProgression();
  bindEvents();
})();
