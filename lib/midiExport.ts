import { ProgressionSlot, getPianoChordMidi } from './musicTheory';

function encodeVarLen(value: number): number[] {
  const bytes: number[] = [value & 0x7f];
  let v = value >> 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

/**
 * Generates a downloadable Standard MIDI File (Format 0) binary blob
 * from the active chord progression.
 */
export function buildProgressionMidiBlob(
  slots: ProgressionSlot[],
  bpm: number
): Blob {
  const ticksPerBeat = 480;
  const microsecPerBeat = Math.round(60_000_000 / Math.max(40, Math.min(240, bpm)));

  const events: number[] = [];

  // Set Tempo Meta Event (FF 51 03 tt tt tt)
  events.push(
    0x00,
    0xff,
    0x51,
    0x03,
    (microsecPerBeat >> 16) & 0xff,
    (microsecPerBeat >> 8) & 0xff,
    microsecPerBeat & 0xff
  );

  // Program Change -> Acoustic Grand Piano (0)
  events.push(0x00, 0xc0, 0x00);

  for (const slot of slots) {
    const midis = getPianoChordMidi(slot.root, slot.quality, slot.inversion ?? 0, 'close', 3);
    const durationTicks = Math.max(ticksPerBeat, Math.round(slot.beats * ticksPerBeat));

    // Note On events at delta 0
    midis.forEach((m) => {
      events.push(0x00, 0x90, m & 0x7f, 0x5c);
    });

    // Note Off events (first note holds durationTicks, rest delta 0)
    midis.forEach((m, idx) => {
      const delta = idx === 0 ? encodeVarLen(durationTicks) : [0x00];
      events.push(...delta, 0x80, m & 0x7f, 0x00);
    });
  }

  // End of track Meta Event
  events.push(0x00, 0xff, 0x2f, 0x00);

  // Header chunk: MThd
  const header = [
    0x4d, 0x54, 0x68, 0x64,
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00, // Format 0
    0x00, 0x01, // 1 track
    (ticksPerBeat >> 8) & 0xff,
    ticksPerBeat & 0xff,
  ];

  const trackLen = events.length;
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b,
    (trackLen >> 24) & 0xff,
    (trackLen >> 16) & 0xff,
    (trackLen >> 8) & 0xff,
    trackLen & 0xff,
  ];

  const bytes = new Uint8Array([...header, ...trackHeader, ...events]);
  return new Blob([bytes], { type: 'audio/midi' });
}

export function triggerMidiDownload(
  slots: ProgressionSlot[],
  bpm: number,
  fileName = 'chord-progression.mid'
): void {
  const blob = buildProgressionMidiBlob(slots, bpm);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
