/**
 * Zero-dependency Standard MIDI File (Format 0) exporter.
 * Captures generated polyphonic events into a downloadable .mid file.
 */

export interface RecordedMidiEvent {
  timeSec: number;
  midi: number;
  durationSec: number;
  velocity: number; // 0..1
}

function writeVarLen(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function pushU32(out: number[], v: number): void {
  out.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
}

function pushU16(out: number[], v: number): void {
  out.push((v >>> 8) & 0xff, v & 0xff);
}

function toAsciiBytes(text: string): number[] {
  const safe = text.slice(0, 180);
  const out: number[] = [];
  for (let i = 0; i < safe.length; i++) {
    const code = safe.charCodeAt(i);
    out.push(code >= 32 && code <= 126 ? code : 0x3f);
  }
  return out;
}

export interface MidiExportMetadata {
  engineMode?: string;
  engineName?: string;
  modelId?: string;
  modelVersion?: string;
  source?: string;
  style?: string;
  listeningMode?: string;
  seed?: string;
  bookTitle?: string;
  bookAuthor?: string;
  chapterTitle?: string;
  progressPercent?: number;
  keyName?: string;
  temperature?: number;
  harmonicRichness?: number;
  polyphonicComplexity?: number;
  literaryInfluence?: number;
  tension?: number;
  valence?: number;
}

export function exportEventsToMidiBlob(
  events: RecordedMidiEvent[],
  bpm: number,
  title: string,
  metadata?: MidiExportMetadata,
): Blob {
  const ticksPerBeat = 480;
  const safeBpm = Math.max(40, Math.min(140, Math.round(bpm)));
  const usPerBeat = Math.round(60000000 / safeBpm);

  if (events.length === 0) {
    throw new Error('No notes recorded yet. Play for a few moments before exporting MIDI.');
  }

  const t0 = events[0].timeSec;
  const rawMsgs: Array<{ tick: number; bytes: number[] }> = [];

  for (const ev of events) {
    const startSec = Math.max(0, ev.timeSec - t0);
    const endSec = startSec + Math.max(0.12, ev.durationSec);
    const startTick = Math.round(startSec * (safeBpm / 60) * ticksPerBeat);
    const endTick = Math.round(endSec * (safeBpm / 60) * ticksPerBeat);
    const midi = Math.max(21, Math.min(108, Math.round(ev.midi)));
    const vel = Math.max(12, Math.min(110, Math.round(ev.velocity * 105)));

    rawMsgs.push({ tick: startTick, bytes: [0x90, midi, vel] });
    rawMsgs.push({ tick: Math.max(startTick + 10, endTick), bytes: [0x80, midi, 0] });
  }

  rawMsgs.sort((a, b) => a.tick - b.tick || a.bytes[0] - b.bytes[0]);

  const trackData: number[] = [];

  // Track name meta event
  const nameBytes = toAsciiBytes(title.slice(0, 64));
  trackData.push(0x00, 0xff, 0x03, ...writeVarLen(nameBytes.length), ...nameBytes);

  // Research metadata as standard MIDI Text Meta Events (0xFF 0x01)
  if (metadata) {
    const lines = [
      `SilentChapters engine=${metadata.engineName || metadata.engineMode || 'unknown'} model=${metadata.modelId || 'none'} version=${metadata.modelVersion || 'n/a'} source=${metadata.source || 'n/a'}`,
      `style=${metadata.style || 'unknown'} mode=${metadata.listeningMode || 'unknown'} seed=${metadata.seed || 'random'} key=${metadata.keyName || 'unknown'} bpm=${safeBpm}`,
      `book=${metadata.bookTitle || 'unknown'} author=${metadata.bookAuthor || 'unknown'} chapter=${metadata.chapterTitle || 'unknown'} progress=${metadata.progressPercent ?? 0}%`,
      `params temp=${(metadata.temperature ?? 0).toFixed(2)} harm=${(metadata.harmonicRichness ?? 0).toFixed(2)} poly=${(metadata.polyphonicComplexity ?? 0).toFixed(2)} lit=${(metadata.literaryInfluence ?? 0).toFixed(2)} tension=${(metadata.tension ?? 0).toFixed(2)} valence=${(metadata.valence ?? 0).toFixed(2)}`,
    ];
    for (const line of lines) {
      const textBytes = toAsciiBytes(line);
      trackData.push(0x00, 0xff, 0x01, ...writeVarLen(textBytes.length), ...textBytes);
    }
  }

  // Tempo meta event
  trackData.push(
    0x00,
    0xff,
    0x51,
    0x03,
    (usPerBeat >>> 16) & 0xff,
    (usPerBeat >>> 8) & 0xff,
    usPerBeat & 0xff,
  );

  // Program change: Acoustic Grand Piano (0)
  trackData.push(0x00, 0xc0, 0x00);

  let lastTick = 0;
  for (const m of rawMsgs) {
    const delta = Math.max(0, m.tick - lastTick);
    trackData.push(...writeVarLen(delta), ...m.bytes);
    lastTick = m.tick;
  }

  // End of track
  trackData.push(0x00, 0xff, 0x2f, 0x00);

  const bytes: number[] = [];
  // MThd header
  bytes.push(0x4d, 0x54, 0x68, 0x64);
  pushU32(bytes, 6);
  pushU16(bytes, 0); // Format 0
  pushU16(bytes, 1); // 1 track
  pushU16(bytes, ticksPerBeat);

  // MTrk header
  bytes.push(0x4d, 0x54, 0x72, 0x6b);
  pushU32(bytes, trackData.length);
  bytes.push(...trackData);

  return new Blob([new Uint8Array(bytes)], { type: 'audio/midi' });
}
