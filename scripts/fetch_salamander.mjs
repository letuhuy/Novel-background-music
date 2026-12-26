import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const NOTES = [
  'C2', 'Ds2', 'Fs2', 'A2',
  'C3', 'Ds3', 'Fs3', 'A3',
  'C4', 'Ds4', 'Fs4', 'A4',
  'C5', 'Ds5', 'Fs5', 'A5',
  'C6',
];

const NOTE_TO_MIDI = {
  C2: 36, Ds2: 39, Fs2: 42, A2: 45,
  C3: 48, Ds3: 51, Fs3: 54, A3: 57,
  C4: 60, Ds4: 63, Fs4: 66, A4: 69,
  C5: 72, Ds5: 75, Fs5: 78, A5: 81,
  C6: 84,
};

// 5 evenly-spaced authentic Yamaha C5 velocity layers from Salamander Grand Piano V3
// Lightweight = [v5]
// Standard    = [v2, v5, v8]
// High        = [v2, v5, v8, v11, v14]
const VELOCITY_LAYERS = ['v2', 'v5', 'v8', 'v11', 'v14'];

const rawCacheDir = '/tmp/salamander_raw';
const outDir = path.resolve(process.cwd(), 'public/samples/salamander');
fs.mkdirSync(rawCacheDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

async function downloadFile(note, vel) {
  const filename = `${note}${vel}.mp3`;
  const cached = path.join(rawCacheDir, filename);
  if (fs.existsSync(cached) && fs.statSync(cached).size > 5000) {
    return cached;
  }
  const url = `https://raw.githubusercontent.com/tambien/Piano/master/audio/${filename}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(cached, buf);
  return cached;
}

async function optimizeSample(inputPath, note, vel) {
  const outName = `${note}_${vel}.mp3`;
  const outPath = path.join(outDir, outName);
  const midi = NOTE_TO_MIDI[note];

  // Register-dependent natural sustain trim (bass rings longer, upper treble decays faster)
  const trimSec = midi <= 48 ? 6.5 : midi <= 60 ? 5.6 : midi <= 72 ? 4.6 : 3.8;
  const fadeStart = trimSec - 1.1;

  // Clean stereo 44.1kHz @ 64kbps MP3 — remarkably transparent for warm grand piano background listening
  await execFileAsync('ffmpeg', [
    '-y',
    '-loglevel', 'error',
    '-i', inputPath,
    '-t', String(trimSec),
    '-af', `afade=t=out:st=${fadeStart.toFixed(2)}:d=1.1`,
    '-ac', '2',
    '-ar', '44100',
    '-b:a', '64k',
    '-codec:a', 'libmp3lame',
    '-write_xing', '1',
    outPath,
  ]);

  return {
    outName,
    bytes: fs.statSync(outPath).size,
  };
}

async function runPool(items, concurrency, fn) {
  const results = [];
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
}

async function main() {
  const tasks = [];
  for (const vel of VELOCITY_LAYERS) {
    for (const note of NOTES) {
      tasks.push({ note, vel });
    }
  }

  console.log(`Downloading & compressing ${tasks.length} Salamander Grand Piano V3 (Yamaha C5) samples...`);
  let done = 0;
  const results = await runPool(tasks, 6, async ({ note, vel }) => {
    const raw = await downloadFile(note, vel);
    const opt = await optimizeSample(raw, note, vel);
    done++;
    if (done % 17 === 0 || done === tasks.length) {
      console.log(`  Progress: ${done}/${tasks.length}`);
    }
    return { note, midi: NOTE_TO_MIDI[note], vel, file: opt.outName, bytes: opt.bytes };
  });

  const totals = {
    lightweight: results.filter((r) => r.vel === 'v5').reduce((a, b) => a + b.bytes, 0),
    standard: results.filter((r) => ['v2', 'v5', 'v8'].includes(r.vel)).reduce((a, b) => a + b.bytes, 0),
    high: results.reduce((a, b) => a + b.bytes, 0),
  };

  const manifest = {
    instrument: 'Salamander Grand Piano V3 (Yamaha C5)',
    author: 'Alexander Holm',
    license: 'Creative Commons Attribution 3.0 Unported (CC BY 3.0)',
    source: 'https://archive.org/details/SalamanderGrandPianoV3',
    webRepackage: 'https://github.com/tambien/Piano',
    format: 'MP3 stereo 44.1 kHz 64 kbps',
    notes: NOTES.map((note) => ({ note, midi: NOTE_TO_MIDI[note] })),
    velocityLayers: {
      v2: { index: 0, gainDb: 0, targetVel: 0.2 },
      v5: { index: 1, gainDb: 0, targetVel: 0.38 },
      v8: { index: 2, gainDb: 0, targetVel: 0.56 },
      v11: { index: 3, gainDb: 0, targetVel: 0.74 },
      v14: { index: 4, gainDb: 0, targetVel: 0.9 },
    },
    tiers: {
      lightweight: ['v5'],
      standard: ['v2', 'v5', 'v8'],
      high: ['v2', 'v5', 'v8', 'v11', 'v14'],
    },
    sizeBytes: totals,
  };

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  const attribution = `# Salamander Grand Piano V3 — Attribution & License

These compressed MP3 samples are derived from **Salamander Grand Piano V3** (recordings of a Yamaha C5 grand piano, captured with two AKG C414 microphones in an AB stereo pair).

- **Original Creator / Recordist**: Alexander Holm
- **Source Archive**: https://archive.org/details/SalamanderGrandPianoV3
- **Web Audio MP3 Source**: https://github.com/tambien/Piano
- **License**: Creative Commons Attribution 3.0 Unported (CC BY 3.0) — https://creativecommons.org/licenses/by/3.0/

## Modifications Made for Silent Chapters
- Selected 17 pitches spaced in minor thirds from **C2 (MIDI 36)** to **C6 (MIDI 84)**.
- Selected 5 representative velocity layers (**v2, v5, v8, v11, v14**) to support Lightweight (1 layer), Standard (3 layers), and High quality (5 layers) playback tiers.
- Applied register-appropriate duration trims (3.8 s – 6.5 s) with smooth 1.1 s exponential fade-outs and transcoded to stereo 44.1 kHz / 64 kbps MP3 via FFmpeg for fast progressive loading and low memory usage on mobile Android devices.
`;
  fs.writeFileSync(path.join(outDir, 'ATTRIBUTION.md'), attribution);

  console.log('\nSample pack complete:');
  console.log(`  Lightweight (1 layer,  17 files): ${(totals.lightweight / 1e6).toFixed(2)} MB`);
  console.log(`  Standard    (3 layers, 51 files): ${(totals.standard / 1e6).toFixed(2)} MB`);
  console.log(`  High quality(5 layers, 85 files): ${(totals.high / 1e6).toFixed(2)} MB`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
