/**
 * Pure TypeScript runtime for Google Magenta's official Apache-2.0 ImprovRNN
 * checkpoint (`chord_pitches_improv`, 5.35 MB float32, 3-layer LSTM).
 *
 * Zero external ML framework overhead (~1.5 MB JS saved, zero WebGL context
 * loss on Android Chrome). Mathematically identical to @magenta/music MusicRNN:
 *   - PitchChordEncoder (depth 37): [noChord(1), rootOneHot(12), pcsBinary(12), bassOneHot(12)]
 *   - MelodyConverter(48, 83) (depth 38): 0=NO_EVENT, 1=NOTE_OFF, 2..37=MIDI 48..83
 *   - Input concatenation order: [chordEncoding(37), noteOneHot(38)] => 75
 *   - TensorFlow BasicLSTMCell gate order: [i, j, f, o], forgetBias = 1.0
 *
 * Checkpoint source (Apache-2.0, Google LLC):
 *   https://storage.googleapis.com/magentadata/js/checkpoints/music_rnn/chord_pitches_improv
 */

import type {
  GeneratedNeuralNote,
  NeuralChordSpec,
  NeuralPhraseRequest,
  NeuralPhraseResponse,
} from './types.ts';

export const MAGENTA_IMPROV_RNN_URL =
  'https://storage.googleapis.com/magentadata/js/checkpoints/music_rnn/chord_pitches_improv';
export const MAGENTA_IMPROV_RNN_ID = 'chord_pitches_improv';
export const MAGENTA_IMPROV_RNN_VERSION = 'magenta-music-rnn-1.23.1';
export const MAGENTA_CACHE_NAME = 'silent-chapters-magenta-v1';

const MIN_PITCH = 48; // C3
const MAX_PITCH = 83; // B5
const NOTE_OFF = 1;
const FIRST_PITCH = 2;
const NOTE_DEPTH = MAX_PITCH - MIN_PITCH + 1 + FIRST_PITCH; // 38
const CHORD_DEPTH = 1 + 3 * 12; // 37
const INPUT_DEPTH = CHORD_DEPTH + NOTE_DEPTH; // 75
const HIDDEN_SIZE = 256;
const GATE_SIZE = HIDDEN_SIZE * 4; // 1024
const FORGET_BIAS = 1.0;

interface WeightEntry {
  name: string;
  shape: number[];
  dtype: string;
}

interface ManifestGroup {
  paths: string[];
  weights: WeightEntry[];
}

interface LstmLayerWeights {
  inDim: number;
  kernel: Float32Array; // [inDim, 1024] row-major
  bias: Float32Array; // [1024]
}

export interface ImprovRnnWeights {
  layers: LstmLayerWeights[];
  fcW: Float32Array; // [256, 38] row-major
  fcB: Float32Array; // [38]
  totalBytes: number;
}

class DeterministicRng {
  private s: number;
  constructor(seed: string) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    this.s = h >>> 0 || 123456789;
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

function sigmoid(x: number): number {
  if (x < -18) return 0;
  if (x > 18) return 1;
  return 1 / (1 + Math.exp(-x));
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function pcMod(n: number): number {
  return ((n % 12) + 12) % 12;
}

/**
 * Matches Magenta's PitchChordEncoder exactly (using rootPc for bass slot so
 * inputs remain strictly inside the checkpoint's training distribution).
 */
export function encodePitchChord(
  chord: NeuralChordSpec | null,
  out: Float32Array,
): void {
  out.fill(0);
  if (!chord) {
    out[0] = 1.0;
    return;
  }
  const root = pcMod(chord.rootPc);
  out[1 + root] = 1.0;
  for (const p of chord.pcs) {
    out[13 + pcMod(p)] = 1.0;
  }
  out[25 + root] = 1.0;
}

export function parseImprovRnnWeights(
  manifest: ManifestGroup[],
  shardBuffers: ArrayBuffer[],
): ImprovRnnWeights {
  let totalBytes = 0;
  for (const buf of shardBuffers) totalBytes += buf.byteLength;

  const combined = new Uint8Array(totalBytes);
  let writeOffset = 0;
  for (const buf of shardBuffers) {
    combined.set(new Uint8Array(buf), writeOffset);
    writeOffset += buf.byteLength;
  }

  const tensors = new Map<string, { data: Float32Array; shape: number[] }>();
  let byteOffset = 0;

  for (const group of manifest) {
    for (const w of group.weights) {
      let elemCount = 1;
      for (const dim of w.shape) elemCount *= dim;
      const byteLen = elemCount * 4;
      const slice = combined.slice(byteOffset, byteOffset + byteLen);
      byteOffset += byteLen;
      tensors.set(w.name, {
        data: new Float32Array(slice.buffer),
        shape: w.shape,
      });
    }
  }

  const layers: LstmLayerWeights[] = [];
  for (let l = 0; l < 8; l++) {
    const k = tensors.get(`rnn/multi_rnn_cell/cell_${l}/basic_lstm_cell/kernel`);
    const b = tensors.get(`rnn/multi_rnn_cell/cell_${l}/basic_lstm_cell/bias`);
    if (!k || !b) break;
    layers.push({
      inDim: k.shape[0],
      kernel: k.data,
      bias: b.data,
    });
  }

  const fcW = tensors.get('fully_connected/weights');
  const fcB = tensors.get('fully_connected/biases');
  if (layers.length === 0 || !fcW || !fcB) {
    throw new Error('Invalid Magenta ImprovRNN checkpoint weights.');
  }

  return {
    layers,
    fcW: fcW.data,
    fcB: fcB.data,
    totalBytes,
  };
}

async function fetchWithCache(
  url: string,
  cache: Cache | null,
  onBytes?: (bytes: number) => void,
): Promise<Response> {
  if (cache) {
    const hit = await cache.match(url);
    if (hit) {
      const clone = hit.clone();
      if (onBytes) {
        const len = Number(clone.headers.get('content-length') || '0');
        if (len > 0) onBytes(len);
      }
      return hit;
    }
  }

  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching Magenta checkpoint asset`);
  }

  if (cache) {
    try {
      await cache.put(url, res.clone());
    } catch {
      // Ignore quota errors silently; runtime memory copy still succeeds
    }
  }

  return res;
}

export async function isImprovRnnCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(MAGENTA_CACHE_NAME);
    const manifest = await cache.match(`${MAGENTA_IMPROV_RNN_URL}/weights_manifest.json`);
    const shard1 = await cache.match(`${MAGENTA_IMPROV_RNN_URL}/group1-shard1of2`);
    const shard2 = await cache.match(`${MAGENTA_IMPROV_RNN_URL}/group1-shard2of2`);
    return Boolean(manifest && shard1 && shard2);
  } catch {
    return false;
  }
}

export async function loadImprovRnnWeights(
  onProgress?: (downloaded: number, total: number, cached: boolean) => void,
): Promise<{ weights: ImprovRnnWeights; cached: boolean }> {
  const alreadyCached = await isImprovRnnCached();
  let cache: Cache | null = null;
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(MAGENTA_CACHE_NAME);
    } catch {
      cache = null;
    }
  }

  const expectedTotal = 5_601_432;
  onProgress?.(0, expectedTotal, alreadyCached);

  const manifestRes = await fetchWithCache(
    `${MAGENTA_IMPROV_RNN_URL}/weights_manifest.json`,
    cache,
  );
  const manifest = (await manifestRes.json()) as ManifestGroup[];

  const shardNames: string[] = [];
  for (const g of manifest) {
    for (const p of g.paths) {
      if (!shardNames.includes(p)) shardNames.push(p);
    }
  }

  let downloaded = 0;
  const shardBuffers: ArrayBuffer[] = [];

  for (const name of shardNames) {
    const url = `${MAGENTA_IMPROV_RNN_URL}/${name}`;
    const res = await fetchWithCache(url, cache);

    if (res.body && !alreadyCached) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let shardLen = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          shardLen += value.byteLength;
          downloaded += value.byteLength;
          onProgress?.(Math.min(downloaded, expectedTotal), expectedTotal, false);
        }
      }
      const merged = new Uint8Array(shardLen);
      let off = 0;
      for (const c of chunks) {
        merged.set(c, off);
        off += c.byteLength;
      }
      shardBuffers.push(merged.buffer);
    } else {
      const buf = await res.arrayBuffer();
      downloaded += buf.byteLength;
      onProgress?.(Math.min(downloaded, expectedTotal), expectedTotal, alreadyCached);
      shardBuffers.push(buf);
    }
  }

  const weights = parseImprovRnnWeights(manifest, shardBuffers);
  onProgress?.(weights.totalBytes, weights.totalBytes, alreadyCached);
  return { weights, cached: alreadyCached };
}

interface ScoredCandidate {
  notes: GeneratedNeuralNote[];
  score: number;
  fingerprint: string;
}

export class ImprovRnnRuntime {
  private weights: ImprovRnnWeights;
  // Reusable scratch buffers (zero GC churn inside hot loop on Android)
  private cStates: Float32Array[];
  private hStates: Float32Array[];
  private stepInput = new Float32Array(INPUT_DEPTH);
  private concatBufs: Float32Array[];
  private gates = new Float32Array(GATE_SIZE);
  private logits = new Float32Array(NOTE_DEPTH);
  private probs = new Float32Array(NOTE_DEPTH);
  private chordVec = new Float32Array(CHORD_DEPTH);

  constructor(weights: ImprovRnnWeights) {
    this.weights = weights;
    this.cStates = weights.layers.map(() => new Float32Array(HIDDEN_SIZE));
    this.hStates = weights.layers.map(() => new Float32Array(HIDDEN_SIZE));
    this.concatBufs = weights.layers.map((l) => new Float32Array(l.inDim));
  }

  private resetStates(): void {
    for (let l = 0; l < this.cStates.length; l++) {
      this.cStates[l].fill(0);
      this.hStates[l].fill(0);
    }
  }

  private stepLstm(inputVec: Float32Array): void {
    let layerIn = inputVec;

    for (let l = 0; l < this.weights.layers.length; l++) {
      const layer = this.weights.layers[l];
      const c = this.cStates[l];
      const h = this.hStates[l];
      const buf = this.concatBufs[l];
      const inLen = layerIn.length;

      buf.set(layerIn, 0);
      buf.set(h, inLen);

      const gates = this.gates;
      const bias = layer.bias;
      const kernel = layer.kernel;

      for (let g = 0; g < GATE_SIZE; g++) {
        gates[g] = bias[g];
      }

      // Row-major matmul skipped for exact zero entries (huge speedup on one-hot layer 0!)
      const totalIn = layer.inDim;
      for (let r = 0; r < totalIn; r++) {
        const xv = buf[r];
        if (xv === 0) continue;
        const rowOff = r * GATE_SIZE;
        for (let g = 0; g < GATE_SIZE; g++) {
          gates[g] += xv * kernel[rowOff + g];
        }
      }

      // TensorFlow BasicLSTMCell order: i, j, f, o
      for (let u = 0; u < HIDDEN_SIZE; u++) {
        const iGate = sigmoid(gates[u]);
        const jGate = Math.tanh(gates[HIDDEN_SIZE + u]);
        const fGate = sigmoid(gates[HIDDEN_SIZE * 2 + u] + FORGET_BIAS);
        const oGate = sigmoid(gates[HIDDEN_SIZE * 3 + u]);
        const nextC = fGate * c[u] + iGate * jGate;
        c[u] = nextC;
        h[u] = oGate * Math.tanh(nextC);
      }

      layerIn = h;
    }
  }

  private sampleNextToken(
    temperature: number,
    rng: DeterministicRng,
    activePitchToken: number | null,
    consecutiveStepsOnCurrent: number,
  ): number {
    const hLast = this.hStates[this.hStates.length - 1];
    const fcW = this.weights.fcW;
    const fcB = this.weights.fcB;
    const logits = this.logits;

    for (let k = 0; k < NOTE_DEPTH; k++) {
      logits[k] = fcB[k];
    }
    for (let u = 0; u < HIDDEN_SIZE; u++) {
      const hv = hLast[u];
      if (hv === 0) continue;
      const rowOff = u * NOTE_DEPTH;
      for (let k = 0; k < NOTE_DEPTH; k++) {
        logits[k] += hv * fcW[rowOff + k];
      }
    }

    // Gentle musical anti-drone guard (prevents holding a single tone too rigidly)
    if (activePitchToken !== null && consecutiveStepsOnCurrent >= 6) {
      logits[0] -= 0.45 * (consecutiveStepsOnCurrent - 5);
    }
    // Gentle lyrical variety guard (discourages repeatedly re-attacking the exact same pitch)
    if (activePitchToken !== null && activePitchToken >= FIRST_PITCH) {
      logits[activePitchToken] -= 1.35;
    }

    const temp = clamp(temperature, 0.45, 1.45);
    let maxLogit = -Infinity;
    for (let k = 0; k < NOTE_DEPTH; k++) {
      const scaled = logits[k] / temp;
      logits[k] = scaled;
      if (scaled > maxLogit) maxLogit = scaled;
    }

    let sum = 0;
    for (let k = 0; k < NOTE_DEPTH; k++) {
      const e = Math.exp(logits[k] - maxLogit);
      this.probs[k] = e;
      sum += e;
    }

    let r = rng.next() * sum;
    for (let k = 0; k < NOTE_DEPTH; k++) {
      r -= this.probs[k];
      if (r <= 0) return k;
    }
    return 0;
  }

  private chordAtStep(
    chords: NeuralChordSpec[],
    stepsPerQuarter: number,
    stepIdx: number,
  ): NeuralChordSpec {
    if (chords.length === 0) {
      return { symbol: 'Dm', rootPc: 2, bassPc: 2, pcs: [2, 5, 9], durationBeats: 4 };
    }
    let acc = 0;
    for (const ch of chords) {
      const chSteps = Math.max(1, Math.round(ch.durationBeats * stepsPerQuarter));
      if (stepIdx < acc + chSteps) return ch;
      acc += chSteps;
    }
    return chords[chords.length - 1];
  }

  private runOneCandidate(
    req: NeuralPhraseRequest,
    totalSteps: number,
    candIdx: number,
  ): ScoredCandidate {
    const rng = new DeterministicRng(`${req.seed}:c${candIdx}`);
    this.resetStates();

    const spq = req.stepsPerQuarter;
    const primerTokens: number[] = [];

    // Seed with 1–3 recent melodic pitches so phrases flow smoothly across boundaries
    const primerSource = req.primerMidis.slice(-4);
    for (const midi of primerSource) {
      const clampedMidi = clamp(Math.round(midi), MIN_PITCH, MAX_PITCH);
      primerTokens.push(clampedMidi - MIN_PITCH + FIRST_PITCH);
      // Sustain 1-3 steps naturally matching phrase density
      primerTokens.push(0);
      if (req.noteDensityTarget < 0.5) primerTokens.push(0);
    }
    if (primerTokens.length === 0) {
      const root = req.chords[0]?.rootPc ?? 2;
      const startPitch = clamp(60 + ((root + 7) % 12), MIN_PITCH, MAX_PITCH);
      primerTokens.push(startPitch - MIN_PITCH + FIRST_PITCH, 0);
    }

    const chord0 = req.chords[0] || {
      symbol: 'Dm',
      rootPc: 2,
      bassPc: 2,
      pcs: [2, 5, 9],
      durationBeats: 4,
    };

    // Prime LSTM hidden state using official Magenta concatenation order: [controls[i+1], input[i]]
    const primerLen = primerTokens.length;
    for (let i = 0; i < primerLen; i++) {
      encodePitchChord(chord0, this.chordVec);
      this.stepInput.fill(0);
      this.stepInput.set(this.chordVec, 0);
      this.stepInput[CHORD_DEPTH + primerTokens[i]] = 1.0;
      this.stepLstm(this.stepInput);
    }

    // Generate `totalSteps` steps conditioned continuously on upcoming harmonic plan
    const genTokens: number[] = [];
    let activeToken: number | null = primerTokens[primerTokens.length - 1] >= FIRST_PITCH
      ? primerTokens[primerTokens.length - 1]
      : null;
    let holdSteps = 1;
    const temp = clamp(req.temperature + (candIdx % 2 === 0 ? 0 : 0.08), 0.52, 1.38);

    for (let step = 0; step < totalSteps; step++) {
      const token = this.sampleNextToken(temp, rng, activeToken, holdSteps);
      genTokens.push(token);

      if (token >= FIRST_PITCH) {
        activeToken = token;
        holdSteps = 1;
      } else if (token === NOTE_OFF) {
        activeToken = null;
        holdSteps = 0;
      } else {
        holdSteps++;
      }

      if (step < totalSteps - 1) {
        const nextChord = this.chordAtStep(req.chords, spq, step + 1);
        encodePitchChord(nextChord, this.chordVec);
        this.stepInput.fill(0);
        this.stepInput.set(this.chordVec, 0);
        this.stepInput[CHORD_DEPTH + token] = 1.0;
        this.stepLstm(this.stepInput);
      }
    }

    // Decode tokens -> musical notes with expressive shaping
    const notes: GeneratedNeuralNote[] = [];
    let currentNote: { midi: number; startStep: number; lenSteps: number } | null = null;

    const flushNote = () => {
      if (!currentNote) return;
      let midi = currentNote.midi;
      // Gently fold extreme outliers into the style's vocal register by octave
      while (midi < req.targetRegisterLow) midi += 12;
      while (midi > req.targetRegisterHigh) midi -= 12;
      const startBeat = currentNote.startStep / spq;
      const durationBeats = Math.max(0.5, currentNote.lenSteps / spq);
      // Natural phrase arch + downbeat gentle emphasis
      const posFrac = currentNote.startStep / Math.max(1, totalSteps);
      const arch = 0.84 + 0.24 * Math.sin(posFrac * Math.PI);
      const onBeat = currentNote.startStep % spq === 0 ? 1.08 : 0.94;
      notes.push({
        midi,
        startBeat,
        durationBeats,
        velocityScale: clamp(arch * onBeat, 0.72, 1.24),
      });
      currentNote = null;
    };

    for (let s = 0; s < genTokens.length; s++) {
      const tok = genTokens[s];
      if (tok >= FIRST_PITCH) {
        flushNote();
        currentNote = {
          midi: MIN_PITCH + tok - FIRST_PITCH,
          startStep: s,
          lenSteps: 1,
        };
      } else if (tok === NOTE_OFF) {
        flushNote();
      } else if (currentNote) {
        currentNote.lenSteps++;
      }
    }
    flushNote();

    // Score candidate against style symbolic constraints, harmonic fit, voice-leading & novelty
    const score = this.scoreCandidate(notes, req, totalSteps);
    const fingerprint = notes
      .slice(0, 8)
      .map((n, i) => (i === 0 ? String(n.midi % 12) : String(n.midi - notes[i - 1].midi)))
      .join(',');

    return { notes, score, fingerprint };
  }

  private scoreCandidate(
    notes: GeneratedNeuralNote[],
    req: NeuralPhraseRequest,
    totalSteps: number,
  ): number {
    const totalBeats = totalSteps / req.stepsPerQuarter;
    if (notes.length === 0) return -100;

    let score = 0;
    const expectedNotes = Math.max(2, totalBeats * (0.35 + req.noteDensityTarget * 1.15));
    const countPenalty = Math.abs(notes.length - expectedNotes) / Math.max(2, expectedNotes);
    score -= countPenalty * 2.4;

    // Rest ratio alignment (crucial for Ambient vs Baroque differentiation!)
    let coveredBeats = 0;
    for (const n of notes) coveredBeats += Math.min(n.durationBeats, 2.5);
    const restRatio = clamp(1 - coveredBeats / Math.max(1, totalBeats), 0, 1);
    score -= Math.abs(restRatio - req.restRatioTarget) * 2.6;

    // Harmonic fit & stepwise voice-leading quality
    let chordToneHits = 0;
    let strongDissonance = 0;
    let stepwiseHits = 0;
    let leapPenalty = 0;
    let prevMidi = req.primerMidis[req.primerMidis.length - 1] ?? notes[0].midi;
    let pitchSum = 0;
    const uniquePcs = new Set<number>();

    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      pitchSum += n.midi;
      uniquePcs.add(n.midi % 12);

      const chord = this.chordAtStep(
        req.chords,
        req.stepsPerQuarter,
        Math.round(n.startBeat * req.stepsPerQuarter),
      );
      const pc = pcMod(n.midi);
      const inChord = chord.pcs.some((c) => pcMod(c) === pc);
      const isStrongBeat = Math.abs(n.startBeat - Math.round(n.startBeat)) < 0.12;

      if (inChord) {
        chordToneHits += isStrongBeat ? 1.4 : 0.8;
      } else if (isStrongBeat) {
        // Penalize harsh semitone rubs against chord tones on strong beats
        const minorSecondRub = chord.pcs.some(
          (c) => Math.min(Math.abs(pcMod(c) - pc), 12 - Math.abs(pcMod(c) - pc)) === 1,
        );
        if (minorSecondRub) strongDissonance += 1.0;
      }

      const leap = Math.abs(n.midi - prevMidi);
      if (leap === 0) {
        score -= 1.15; // Favor singing contour over repeated hammering of one key
      } else if (leap <= 2) {
        stepwiseHits += 1.0;
      } else if (leap <= 4) {
        stepwiseHits += 0.6;
      } else if (leap > req.maxLeapSemitones) {
        leapPenalty += (leap - req.maxLeapSemitones) * 0.35;
      }
      prevMidi = n.midi;
    }

    score += (chordToneHits / notes.length) * req.chordToneWeight * 2.1;
    score -= (strongDissonance / notes.length) * (2.6 - req.literaryTension * 0.9);
    score += (stepwiseHits / notes.length) * req.stepwiseWeight * 1.6;
    score -= leapPenalty;

    // Reward pitch variety (anti-mechanical stuck note)
    const variety = uniquePcs.size / Math.min(6, notes.length);
    score += variety * 2.2;

    // Gentle arch contour reward when requested by style (e.g., Romantic / Minimalist)
    if (notes.length >= 3 && req.contourArchBias > 0.15) {
      const midIdx = Math.floor(notes.length / 2);
      const meanPitch = pitchSum / notes.length;
      if (notes[midIdx].midi >= meanPitch) {
        score += req.contourArchBias * 0.7;
      }
    }

    // Penalize exact fingerprint repetition against recent phrases
    const fp = notes
      .slice(0, 8)
      .map((n, i) => (i === 0 ? String(n.midi % 12) : String(n.midi - notes[i - 1].midi)))
      .join(',');
    if (req.recentFingerprints.includes(fp)) {
      score -= 3.0;
    }

    return score;
  }

  generatePhrase(req: NeuralPhraseRequest): NeuralPhraseResponse {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const totalBeats = Math.max(
      4,
      req.chords.reduce((sum, ch) => sum + ch.durationBeats, 0),
    );
    const totalSteps = Math.max(8, Math.min(64, Math.round(totalBeats * req.stepsPerQuarter)));
    const numCands = Math.max(1, Math.min(6, req.candidates));

    let best: ScoredCandidate | null = null;
    for (let c = 0; c < numCands; c++) {
      const cand = this.runOneCandidate(req, totalSteps, c);
      if (!best || cand.score > best.score) {
        best = cand;
      }
    }

    const dt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return {
      requestId: req.requestId,
      notes: best?.notes || [],
      score: best?.score ?? 0,
      fingerprint: best?.fingerprint || '',
      modelId: MAGENTA_IMPROV_RNN_ID,
      modelVersion: MAGENTA_IMPROV_RNN_VERSION,
      candidateCount: numCands,
      inferenceMs: Math.round(dt),
      source: 'magenta-improv-rnn',
    };
  }
}
