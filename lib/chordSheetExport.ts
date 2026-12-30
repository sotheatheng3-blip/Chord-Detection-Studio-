import {
  ChordQualityId,
  GuitarTuning,
  NotePreference,
  getChordName,
  getChordPitchClasses,
  getGuitarVoicings,
  getNoteName,
} from './musicTheory';

export interface PrintableChordCard {
  displayName: string;
  originalName?: string;
  secondaryLabel?: string; // e.g. "sounds D" or "capo C"
  badge: string;           // e.g. "I · ×2" or "01 · 0:00–0:04"
  isOpenShape: boolean;
  soundingRoot: number;
  displayRoot: number;
  quality: ChordQualityId;
  notes: string[];
}

export interface ChordSheetExportData {
  title: string;
  subtitle: string;
  keyLabel: string;
  bpm: number;
  capo: number;
  tuningLabel: string;
  instrumentMode: 'both' | 'guitar' | 'piano' | 'names';
  simplified: boolean;
  sequenceLine: string[];
  cards: PrintableChordCard[];
  tuning: GuitarTuning;
  notePref: NotePreference;
}

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_KEY_OFFSETS: Array<{ pc: number; x: number }> = [
  { pc: 1, x: 11.5 },
  { pc: 3, x: 28.5 },
  { pc: 6, x: 62.5 },
  { pc: 8, x: 79.5 },
  { pc: 10, x: 96.5 },
];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawGuitarBoxOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  root: number,
  quality: ChordQualityId,
  tuning: GuitarTuning,
  capo: number
) {
  const voicing = getGuitarVoicings(root, quality, tuning, capo)[0];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  if (!voicing) {
    ctx.fillStyle = '#f3f4f6';
    drawRoundedRect(ctx, 0, 0, 80, 84, 4);
    ctx.fill();
    ctx.fillStyle = '#6b7280';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No shape', 40, 45);
    ctx.restore();
    return;
  }

  const baseFret = voicing.baseFret;

  // Open / mute markers
  voicing.frets.forEach((fret, sIdx) => {
    const sx = 14 + sIdx * 10.5;
    if (fret === -1) {
      ctx.fillStyle = '#6b7280';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('×', sx, 9.5);
    } else if (fret === 0) {
      ctx.strokeStyle = '#374151';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, 6.5, 2.7, 0, Math.PI * 2);
      ctx.stroke();
    }
  });

  // Nut or base fret
  if (baseFret === 1) {
    ctx.fillStyle = '#111827';
    ctx.fillRect(12, 13, 56, 3);
  } else {
    ctx.strokeStyle = '#4b5563';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(12, 14);
    ctx.lineTo(68, 14);
    ctx.stroke();
    ctx.fillStyle = '#374151';
    ctx.font = 'bold 8.5px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(baseFret), 8.5, 24);
  }

  // Fret wires
  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 1;
  for (let f = 1; f <= 4; f++) {
    const fy = 14 + f * 15;
    ctx.beginPath();
    ctx.moveTo(14, fy);
    ctx.lineTo(66.5, fy);
    ctx.stroke();
  }

  // Vertical strings
  for (let s = 0; s < 6; s++) {
    const sx = 14 + s * 10.5;
    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = 1.2 - s * 0.08;
    ctx.beginPath();
    ctx.moveTo(sx, 14);
    ctx.lineTo(sx, 74);
    ctx.stroke();
  }

  // Finger dots
  voicing.frets.forEach((fret, sIdx) => {
    if (fret <= 0) return;
    const rel = fret - baseFret + 1;
    if (rel < 1 || rel > 4) return;
    const sx = 14 + sIdx * 10.5;
    const sy = 14 + rel * 15 - 7.5;
    const pc = (tuning.midi[sIdx] + capo + fret) % 12;
    const isRoot = pc === root;
    ctx.fillStyle = isRoot ? '#c77d14' : '#2563eb';
    ctx.beginPath();
    ctx.arc(sx, sy, 4.3, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();
}

function drawPianoRollOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  root: number,
  quality: ChordQualityId
) {
  const pcs = new Set(getChordPitchClasses(root, quality));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 119, h / 42);

  WHITE_PCS.forEach((pc, idx) => {
    const active = pcs.has(pc);
    const isRoot = pc === root;
    ctx.fillStyle = active ? (isRoot ? '#e5a13d' : '#5f97de') : '#ffffff';
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, idx * 17 + 0.5, 0.5, 16, 41, 1.5);
    ctx.fill();
    ctx.stroke();
  });

  BLACK_KEY_OFFSETS.forEach(({ pc, x: bx }) => {
    const active = pcs.has(pc);
    const isRoot = pc === root;
    ctx.fillStyle = active ? (isRoot ? '#c77d14' : '#2563eb') : '#1f2937';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, bx, 0.5, 11, 25, 1.2);
    ctx.fill();
    ctx.stroke();
  });

  ctx.restore();
}

/**
 * Generates and downloads a crisp, print-ready white-paper PNG chord sheet
 * with guitar box diagrams, piano key rolls, capo shapes, and chord sequence barline.
 */
export function downloadChordSheetPng(data: ChordSheetExportData): void {
  const isNamesOnly = data.instrumentMode === 'names';
  const cols = isNamesOnly ? 5 : 4;
  const pageWidth = 1240;
  const padX = 56;
  const padY = 52;
  const gap = isNamesOnly ? 14 : 18;
  const cardW = Math.floor((pageWidth - padX * 2 - gap * (cols - 1)) / cols);
  const cardH = isNamesOnly
    ? 76
    : data.instrumentMode === 'piano'
      ? 168
      : data.instrumentMode === 'guitar'
        ? 210
        : 190;

  const rows = Math.max(1, Math.ceil(data.cards.length / cols));

  // Estimate chord sequence wrapping lines
  const seqText = data.sequenceLine.join('   |   ');
  const maxSeqChars = 92;
  const seqLines: string[] = [];
  if (seqText.length > 0) {
    let current = '';
    for (const token of data.sequenceLine) {
      const addition = current ? `  |  ${token}` : token;
      if (current && (current + addition).length > maxSeqChars) {
        seqLines.push(current);
        current = token;
      } else {
        current += addition;
      }
    }
    if (current) seqLines.push(current);
  }

  const headerH = 120;
  const seqBoxH = seqLines.length > 0 ? 44 + seqLines.length * 24 : 0;
  const gridTop = padY + headerH + (seqBoxH > 0 ? seqBoxH + 28 : 16);
  const gridH = rows * cardH + (rows - 1) * gap;
  const footerH = 44;
  const pageHeight = gridTop + gridH + footerH + padY;

  const scale = 2; // Retina crisp output
  const canvas = document.createElement('canvas');
  canvas.width = pageWidth * scale;
  canvas.height = pageHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  // Crisp white printable paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pageWidth, pageHeight);

  // Accent bar at top
  ctx.fillStyle = '#111214';
  ctx.fillRect(padX, padY, 44, 5);
  ctx.fillStyle = '#c77d14';
  ctx.fillRect(padX + 44, padY, 26, 5);

  // Title & Subtitle
  ctx.fillStyle = '#111827';
  ctx.font = '700 30px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(data.title, padX, padY + 42);

  ctx.fillStyle = '#4b5563';
  ctx.font = '500 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(data.subtitle, padX, padY + 66);

  // Right-side metadata summary
  ctx.textAlign = 'right';
  ctx.fillStyle = '#111827';
  ctx.font = '600 14px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `${data.keyLabel}  ·  ${data.bpm} BPM`,
    pageWidth - padX,
    padY + 42
  );
  ctx.fillStyle = '#6b7280';
  ctx.font = '500 12px ui-monospace, SFMono-Regular, monospace';
  const metaRight = [
    data.capo > 0 ? `Capo ${data.capo}` : 'No Capo',
    data.tuningLabel,
    data.simplified ? 'Simplified' : 'Original',
  ].join('  ·  ');
  ctx.fillText(metaRight, pageWidth - padX, padY + 64);

  // Divider line
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, padY + 90);
  ctx.lineTo(pageWidth - padX, padY + 90);
  ctx.stroke();

  // Chord sequence box
  if (seqLines.length > 0) {
    const sy = padY + headerH - 6;
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, padX, sy, pageWidth - padX * 2, seqBoxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#6b7280';
    ctx.font = '600 10.5px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('CHORD SEQUENCE', padX + 18, sy + 20);

    ctx.fillStyle = '#111827';
    ctx.font = '600 14px ui-monospace, SFMono-Regular, monospace';
    seqLines.forEach((line, idx) => {
      ctx.fillText(line, padX + 18, sy + 44 + idx * 24);
    });
  }

  // Draw chord cards grid
  data.cards.forEach((card, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = padX + col * (cardW + gap);
    const cy = gridTop + row * (cardH + gap);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#d1d5db';
    ctx.lineWidth = 1.2;
    drawRoundedRect(ctx, cx, cy, cardW, cardH, 8);
    ctx.fill();
    ctx.stroke();

    // Top metadata line
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6b7280';
    ctx.font = '500 10.5px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(card.badge, cx + 14, cy + 20);

    ctx.textAlign = 'right';
    ctx.fillStyle = card.isOpenShape ? '#047857' : '#6b7280';
    ctx.fillText(card.isOpenShape ? 'Open' : 'Barre', cx + cardW - 14, cy + 20);

    // Primary chord name
    ctx.textAlign = 'left';
    ctx.fillStyle = '#111827';
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(card.displayName, cx + 14, cy + 48);

    const nameW = ctx.measureText(card.displayName).width;
    let cursorX = cx + 14 + nameW + 8;

    if (card.originalName) {
      ctx.fillStyle = '#9ca3af';
      ctx.font = '500 11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(card.originalName, cursorX, cy + 46);
      const ow = ctx.measureText(card.originalName).width;
      ctx.strokeStyle = '#9ca3af';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cursorX, cy + 42.5);
      ctx.lineTo(cursorX + ow, cy + 42.5);
      ctx.stroke();
      cursorX += ow + 8;
    }

    if (card.secondaryLabel) {
      ctx.fillStyle = '#2563eb';
      ctx.font = '500 10.5px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(card.secondaryLabel, cursorX, cy + 46);
    }

    if (data.instrumentMode !== 'names') {
      // Thin divider
      ctx.strokeStyle = '#f3f4f6';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + 14, cy + 60);
      ctx.lineTo(cx + cardW - 14, cy + 60);
      ctx.stroke();

      // Diagrams
      if (data.instrumentMode === 'both') {
        drawGuitarBoxOnCanvas(
          ctx,
          cx + 12,
          cy + 70,
          1.12,
          card.soundingRoot,
          card.quality,
          data.tuning,
          data.capo
        );
        drawPianoRollOnCanvas(
          ctx,
          cx + cardW - 134,
          cy + 86,
          120,
          42,
          card.soundingRoot,
          card.quality
        );
        ctx.textAlign = 'right';
        ctx.fillStyle = '#4b5563';
        ctx.font = '500 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(card.notes.join(' · '), cx + cardW - 14, cy + 152);
      } else if (data.instrumentMode === 'guitar') {
        drawGuitarBoxOnCanvas(
          ctx,
          cx + (cardW - 104) / 2,
          cy + 68,
          1.32,
          card.soundingRoot,
          card.quality,
          data.tuning,
          data.capo
        );
        ctx.textAlign = 'center';
        ctx.fillStyle = '#4b5563';
        ctx.font = '500 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(card.notes.join(' · '), cx + cardW / 2, cy + 194);
      } else {
        drawPianoRollOnCanvas(
          ctx,
          cx + 16,
          cy + 72,
          cardW - 32,
          58,
          card.soundingRoot,
          card.quality
        );
        ctx.textAlign = 'left';
        ctx.fillStyle = '#4b5563';
        ctx.font = '500 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(card.notes.join(' · '), cx + 16, cy + 150);
      }
    }
  });

  // Footer
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9ca3af';
  ctx.font = '500 11px system-ui, -apple-system, sans-serif';
  ctx.fillText('Fret & Ivory · Printable Chord Sheet', padX, pageHeight - padY + 12);

  ctx.textAlign = 'right';
  ctx.fillText(
    `${data.cards.length} chords · ${new Date().toLocaleDateString()}`,
    pageWidth - padX,
    pageHeight - padY + 12
  );

  const safeSlug = data.title
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-z0-9-_]+/gi, '-')
    .toLowerCase();
  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeSlug || 'fret-ivory'}-chord-sheet.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Helper to format chord card note spellings consistently with Capo/Piano naming rules.
 */
export function buildChordDisplayInfo(
  soundingRoot: number,
  quality: ChordQualityId,
  originalQuality: ChordQualityId,
  capo: number,
  instrumentMode: 'both' | 'guitar' | 'piano' | 'names',
  notePref: NotePreference
) {
  const soundingName = getChordName(soundingRoot, quality, notePref);
  const capoShapeRoot = ((soundingRoot - capo) % 12 + 12) % 12;
  const capoShapeName = getChordName(capoShapeRoot, quality, notePref);
  const showCapoAsPrimary = capo > 0 && instrumentMode !== 'piano';
  const displayName = showCapoAsPrimary ? capoShapeName : soundingName;
  const displayRoot = showCapoAsPrimary ? capoShapeRoot : soundingRoot;
  const wasSimplified = originalQuality !== quality;
  const originalName = wasSimplified
    ? getChordName(showCapoAsPrimary ? capoShapeRoot : soundingRoot, originalQuality, notePref)
    : undefined;
  const secondaryLabel =
    capo > 0
      ? showCapoAsPrimary
        ? `sounds ${soundingName}`
        : `capo ${capoShapeName}`
      : undefined;
  const notes = getChordPitchClasses(displayRoot, quality).map((pc) =>
    getNoteName(pc, notePref)
  );
  return {
    displayName,
    displayRoot,
    soundingName,
    capoShapeName,
    showCapoAsPrimary,
    originalName,
    secondaryLabel,
    notes,
  };
}
