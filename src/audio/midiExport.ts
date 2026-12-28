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

export function exportEventsToMidiBlob(events: RecordedMidiEvent[], bpm: number, title: string): Blob {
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
  const safeTitle = title.slice(0, 60);
  const nameBytes = Array.from(safeTitle).map((c) => c.charCodeAt(0) & 0x7f);
  trackData.push(0x00, 0xff, 0x03, ...writeVarLen(nameBytes.length), ...nameBytes);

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

export type VoiceRole = 'bass' | 'inner' | 'melody' | 'counter' | 'shimmer';
export interface ResearchCapture {
  notes: Array<RecordedMidiEvent & { role: VoiceRole }>;
  pedals: Array<{timeSec: number; down: boolean}>;
  measures: Array<{timeSec: number; bpm: number; chapterIndex: number; progress: number; measure: number; emae?: {target:number[]; actual:number[]; offset:number[]; targetError:number}}>;
}

// Format 1, one role per track/channel, one millisecond per tick.
export function exportResearchMidi(capture: ResearchCapture, title: string, duration: number): Blob {
  if (!capture.notes.length || !(duration > 0)) throw new Error('No research notes in the requested interval.');
  const roles: VoiceRole[] = ['bass','inner','melody','counter','shimmer'];
  const endTick = Math.max(1, Math.round(duration * 1000));
  const tick = (t:number) => Math.max(0,Math.min(endTick,Math.round(t*1000)));
  type Msg = { tick: number; priority: number; bytes: number[] };
  const tracks: number[][] = [];
  const trackName = (name:string) => {
    const text = Array.from(new TextEncoder().encode(name));
    return [0,255,3,...writeVarLen(text.length),...text];
  };
  const conductor = [...trackName(title.slice(0,80)),0,255,81,3,15,66,64]; // 1,000,000 us/beat
  conductor.push(...writeVarLen(endTick),255,47,0);
  tracks.push(conductor);
  roles.forEach((role,ch) => {
    const notes = capture.notes.filter(n => n.role === role && n.timeSec < duration)
      .sort((a,b)=>a.timeSec-b.timeSec);
    if (!notes.length) return;
    const messages: Msg[] = [];
    const byPitch = new Map<number, typeof notes>();
    for (const n of notes) {
      const pitch = Math.max(0,Math.min(127,Math.round(n.midi)));
      const list = byPitch.get(pitch) || [];
      list.push(n); byPitch.set(pitch,list);
    }
    for (const [pitch,list] of byPitch) {
      for (let i=0;i<list.length;i++) {
        const n=list[i]; const start=tick(n.timeSec);
        if (start>=endTick) continue;
        const next=i+1<list.length?tick(list[i+1].timeSec):endTick;
        // MIDI cannot represent independent same-channel same-pitch overlapping releases.
        if (next<=start) continue;
        const stop=Math.min(next,endTick,Math.max(start+1,tick(n.timeSec+n.durationSec)));
        const velocity=Math.max(1,Math.min(127,Math.round(n.velocity*127)));
        messages.push({tick:start,priority:3,bytes:[0x90|ch,pitch,velocity]},
          {tick:stop,priority:0,bytes:[0x80|ch,pitch,0]});
      }
    }
    for (const p of capture.pedals) {
      if (p.timeSec<duration) messages.push({tick:tick(p.timeSec),priority:p.down?2:1,bytes:[0xb0|ch,64,p.down?127:0]});
    }
    messages.push({tick:endTick,priority:1,bytes:[0xb0|ch,64,0]});
    messages.sort((a,b)=>a.tick-b.tick||a.priority-b.priority);
    const data=[...trackName(role),0,0xc0|ch,0]; let last=0;
    for(const m of messages){data.push(...writeVarLen(m.tick-last),...m.bytes);last=m.tick;}
    data.push(...writeVarLen(endTick-last),255,47,0);
    tracks.push(data);
  });
  const header=[0x4d,0x54,0x68,0x64]; pushU32(header,6); pushU16(header,1);pushU16(header,tracks.length);pushU16(header,1000);
  const parts: ArrayBuffer[]=[Uint8Array.from(header).buffer];
  for(const data of tracks){
    const h=[0x4d,0x54,0x72,0x6b];pushU32(h,data.length);
    parts.push(Uint8Array.from(h).buffer,Uint8Array.from(data).buffer);
  }
  return new Blob(parts,{type:'audio/midi'});
}
