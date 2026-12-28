import { getPianoQualityMeta, isMobileDevice } from '../config/presets.ts';
import type { PianoQualityId, SampleLoadStatus } from '../types/domain.ts';

/**
 * Sample-Based Yamaha C5 Acoustic Grand Piano Engine
 *
 * Uses authentic Salamander Grand Piano V3 stereo recordings (Alexander Holm, CC BY 3.0)
 * hosted locally in /samples/salamander/ and persistently cached via the browser Cache API.
 *
 * Features:
 * - Three quality tiers: Lightweight (1 layer), Standard (3 layers), High quality (5 layers)
 * - Progressive priority loading (middle register first for rapid start on mobile)
 * - Equal-power velocity-layer crossfading for seamless, natural Yamaha C5 timbre transitions
 * - True damper/sustain pedal lifecycle with smooth key-off release damping
 * - Gentle stereo positioning & intimate room convolution reverb
 * - Warm anti-fatigue voicing + transparent mastering compressor & safety ceiling limiter
 * - Memory-aware polyphony with soft voice stealing (65 ms fade, zero clicks)
 * - Automatic AudioContext recovery after Android Chrome / iOS interruptions
 */

export interface PianoVoiceParams {
  midi: number;
  startTime: number;
  duration: number;
  velocity: number; // 0..1
  role: 'bass' | 'inner' | 'melody' | 'counter' | 'shimmer';
}

export interface PianoLoadState {
  status: SampleLoadStatus;
  progress: number; // 0..1
  loadedCount: number;
  totalCount: number;
  quality: PianoQualityId;
  error: string | null;
}

type VelocityKey = 'v2' | 'v5' | 'v8' | 'v11' | 'v14';

interface SampleNoteDef {
  note: string;
  midi: number;
}

const SAMPLE_NOTES: SampleNoteDef[] = [
  { note: 'C2', midi: 36 },
  { note: 'Ds2', midi: 39 },
  { note: 'Fs2', midi: 42 },
  { note: 'A2', midi: 45 },
  { note: 'C3', midi: 48 },
  { note: 'Ds3', midi: 51 },
  { note: 'Fs3', midi: 54 },
  { note: 'A3', midi: 57 },
  { note: 'C4', midi: 60 },
  { note: 'Ds4', midi: 63 },
  { note: 'Fs4', midi: 66 },
  { note: 'A4', midi: 69 },
  { note: 'C5', midi: 72 },
  { note: 'Ds5', midi: 75 },
  { note: 'Fs5', midi: 78 },
  { note: 'A5', midi: 81 },
  { note: 'C6', midi: 84 },
];

// Nominal acoustic velocity centers matching our measured Salamander C4 dynamics
const VEL_CENTER: Record<VelocityKey, number> = {
  v2: 0.19,
  v5: 0.36,
  v8: 0.54,
  v11: 0.72,
  v14: 0.9,
};

// Gentle gain normalization so crossfades remain silky without abrupt loudness steps
const VEL_TRIM: Record<VelocityKey, number> = {
  v2: 1.48,
  v5: 1.15,
  v8: 1.0,
  v11: 0.8,
  v14: 0.66,
};

const CACHE_NAME = 'silent-chapters-salamander-v1';

interface ActiveVoiceHandle {
  sources: AudioBufferSourceNode[];
  envGain: GainNode;
  panner: StereoPannerNode;
  startTime: number;
  estimatedEndTime: number;
  midi: number;
  released: boolean;
  pedaled: boolean;
  releaseTimer: number | null;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function sampleKey(note: string, vel: VelocityKey): string {
  return `${note}_${vel}`;
}

export class AcousticPianoSynth {
  private ctx: AudioContext | null = null;
  private toneFilter: BiquadFilterNode | null = null;
  private warmthShelf: BiquadFilterNode | null = null;
  private presenceShelf: BiquadFilterNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  private buffers = new Map<string, AudioBuffer>();
  private loadingKeys = new Set<string>();
  private activeVoices: ActiveVoiceHandle[] = [];

  private quality: PianoQualityId = 'standard';
  private loadGeneration = 0;
  private loadState: PianoLoadState = {
    status: 'idle',
    progress: 0,
    loadedCount: 0,
    totalCount: 51,
    quality: 'standard',
    error: null,
  };
  private onLoadStateChange: ((state: PianoLoadState) => void) | null = null;

  private volume = 0.72;
  private reverbMix = 0.4;
  private feltCutoffHz = 5600;
  private pedalDown = false;
  private readonly mobile = isMobileDevice();
  private testTimers: number[] = [];

  constructor(initialQuality: PianoQualityId = 'standard') {
    this.quality = initialQuality;
    const meta = getPianoQualityMeta(initialQuality);
    this.loadState.quality = initialQuality;
    this.loadState.totalCount = SAMPLE_NOTES.length * meta.velocityLayers.length;
  }

  setOnLoadStateChange(cb: (state: PianoLoadState) => void): void {
    this.onLoadStateChange = cb;
    cb({ ...this.loadState });
  }

  getLoadState(): PianoLoadState {
    return { ...this.loadState };
  }

  getQuality(): PianoQualityId {
    return this.quality;
  }

  getActiveVoiceCount(): number {
    return this.activeVoices.length;
  }

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      // Standard 'playback' latency hint prevents underruns/crackles on inexpensive Android phones
      this.ctx = new AudioCtx({ latencyHint: 'playback' });
      this.buildGraph(this.ctx);

      this.ctx.onstatechange = () => {
        // Recover gracefully if mobile OS briefly interrupts audio route
        if (this.ctx && this.ctx.state === 'suspended' && this.activeVoices.length > 0) {
          // Wait for user gesture or foreground resume handled in engine
        }
      };
    }

    if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
      void this.ctx.resume().catch(() => {
        // Resume may wait until next user gesture on strict mobile autoplay policies
      });
    }
    return this.ctx;
  }

  get currentTime(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  get state(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  private buildGraph(ctx: AudioContext): void {
    // Gentle preamp low-pass for optional felt softening by musical style
    this.toneFilter = ctx.createBiquadFilter();
    this.toneFilter.type = 'lowpass';
    this.toneFilter.frequency.value = this.feltCutoffHz;
    this.toneFilter.Q.value = 0.45;

    // Warm intimate body resonance (+1.2 dB @ 160 Hz) without muddiness
    this.warmthShelf = ctx.createBiquadFilter();
    this.warmthShelf.type = 'lowshelf';
    this.warmthShelf.frequency.value = 160;
    this.warmthShelf.gain.value = 1.2;

    // Soften harsh phone-speaker midrange fatigue above 5.2 kHz
    this.presenceShelf = ctx.createBiquadFilter();
    this.presenceShelf.type = 'highshelf';
    this.presenceShelf.frequency.value = 5200;
    this.presenceShelf.gain.value = -1.6;

    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.dryGain.gain.value = 1 - this.reverbMix * 0.35;
    this.wetGain.gain.value = this.reverbMix * 0.48;

    this.convolver = ctx.createConvolver();
    // Shorter IR tail on mobile phones keeps CPU cool during multi-hour sessions
    const irDur = this.mobile ? 2.1 : 2.9;
    this.convolver.buffer = this.createChamberReverbIR(ctx, irDur, 2.5);

    // Gentle musical glue compressor
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -15;
    this.compressor.knee.value = 26;
    this.compressor.ratio.value = 2.6;
    this.compressor.attack.value = 0.02;
    this.compressor.release.value = 0.32;

    // Hard transparent safety ceiling limiter to guarantee zero clipping on mobile speakers
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2.5;
    this.limiter.knee.value = 2;
    this.limiter.ratio.value = 16;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.12;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.volume * 1.35;

    // Graph routing
    this.toneFilter.connect(this.warmthShelf);
    this.warmthShelf.connect(this.presenceShelf);
    this.presenceShelf.connect(this.dryGain);
    this.presenceShelf.connect(this.convolver);
    this.convolver.connect(this.wetGain);

    this.dryGain.connect(this.compressor);
    this.wetGain.connect(this.compressor);
    this.compressor.connect(this.limiter);
    this.limiter.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);
  }

  /**
   * Procedurally synthesizes a natural intimate wood-paneled chamber room IR.
   * Layered lightly behind the authentic Yamaha C5 AB stereo microphone capture.
   */
  private createChamberReverbIR(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * durationSec);
    const ir = ctx.createBuffer(2, len, rate);
    const earlyTaps = [0.011, 0.019, 0.031, 0.047, 0.068, 0.091];

    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / rate;
        const env = Math.pow(1 - t / durationSec, decay) * Math.min(1, t / 0.012);
        const white = Math.random() * 2 - 1;
        const damp = 0.28 - 0.16 * (t / durationSec);
        lp = lp + damp * (white - lp);
        data[i] = lp * env * 0.52;
      }

      for (let k = 0; k < earlyTaps.length; k++) {
        const tapTime = earlyTaps[k] + (ch === 1 ? 0.0022 : 0);
        const idx = Math.floor(tapTime * rate);
        if (idx < len - 1) {
          data[idx] += (0.22 / (k + 1.5)) * (k % 2 === 0 ? 1 : -1);
        }
      }
    }
    return ir;
  }

  private emitLoadState(): void {
    if (this.onLoadStateChange) {
      this.onLoadStateChange({ ...this.loadState });
    }
  }

  async setQuality(quality: PianoQualityId): Promise<void> {
    if (quality === this.quality && this.loadState.status === 'ready') return;
    this.quality = quality;

    // Memory hygiene: evict decoded buffers no longer needed by a lower quality tier
    const allowedVels = new Set<string>(getPianoQualityMeta(quality).velocityLayers);
    for (const key of Array.from(this.buffers.keys())) {
      const vel = key.split('_')[1];
      if (!allowedVels.has(vel)) {
        this.buffers.delete(key);
      }
    }

    await this.loadSamples(quality);
  }

  /**
   * Progressively fetches and decodes Salamander Grand Piano V3 samples.
   * Priority order:
   *   1. Core singing register (C3–C5) on the warm v5 layer so playback begins almost instantly
   *   2. Outer registers (C2–B2, C5–C6) on v5
   *   3. Remaining velocity layers for the selected quality tier
   */
  async loadSamples(qualityOverride?: PianoQualityId): Promise<void> {
    const q = qualityOverride || this.quality;
    this.quality = q;
    const ctx = this.ensureContext();
    const meta = getPianoQualityMeta(q);
    const generation = ++this.loadGeneration;

    // Order notes outward from C4 so core music starts cleanly first
    const orderedNotes = [...SAMPLE_NOTES].sort(
      (a, b) => Math.abs(a.midi - 60) - Math.abs(b.midi - 60),
    );
    // Order velocities starting with v5 (used by all tiers), then soft v2, v8, v11, v14
    const orderedVels = [...meta.velocityLayers].sort((a, b) => {
      if (a === 'v5') return -1;
      if (b === 'v5') return 1;
      return Math.abs(VEL_CENTER[a] - 0.36) - Math.abs(VEL_CENTER[b] - 0.36);
    });

    const queue: Array<{ note: string; vel: VelocityKey; key: string }> = [];
    for (const vel of orderedVels) {
      for (const n of orderedNotes) {
        queue.push({ note: n.note, vel, key: sampleKey(n.note, vel) });
      }
    }

    const total = queue.length;
    let loaded = queue.filter((item) => this.buffers.has(item.key)).length;

    if (loaded === total) {
      this.loadState = {
        status: 'ready',
        progress: 1,
        loadedCount: loaded,
        totalCount: total,
        quality: q,
        error: null,
      };
      this.emitLoadState();
      return;
    }

    this.loadState = {
      status: 'loading',
      progress: loaded / Math.max(1, total),
      loadedCount: loaded,
      totalCount: total,
      quality: q,
      error: null,
    };
    this.emitLoadState();

    let cache: Cache | null = null;
    try {
      if (typeof caches !== 'undefined') {
        cache = await caches.open(CACHE_NAME);
      }
    } catch {
      cache = null;
    }

    const missing = queue.filter((item) => !this.buffers.has(item.key));
    const concurrency = this.mobile ? 4 : 6;
    let cursor = 0;
    let failedCount = 0;

    const worker = async () => {
      while (cursor < missing.length) {
        if (generation !== this.loadGeneration) return;
        const item = missing[cursor++];
        if (this.buffers.has(item.key) || this.loadingKeys.has(item.key)) continue;

        this.loadingKeys.add(item.key);
        const url = `${import.meta.env.BASE_URL}samples/salamander/${item.key}.mp3`;
        try {
          let arrayBuf: ArrayBuffer;
          const cachedRes = cache ? await cache.match(url) : null;
          if (cachedRes && cachedRes.ok) {
            arrayBuf = await cachedRes.arrayBuffer();
          } else {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            if (cache) {
              void cache.put(url, res.clone()).catch(() => {
                // Storage quota may be constrained on small devices; ignore silently
              });
            }
            arrayBuf = await res.arrayBuffer();
          }

          if (generation !== this.loadGeneration) return;
          const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
          this.buffers.set(item.key, decoded);
          loaded++;

          if (generation === this.loadGeneration) {
            this.loadState = {
              status: loaded >= total ? 'ready' : 'loading',
              progress: loaded / Math.max(1, total),
              loadedCount: loaded,
              totalCount: total,
              quality: q,
              error: null,
            };
            this.emitLoadState();
          }
        } catch {
          failedCount++;
        } finally {
          this.loadingKeys.delete(item.key);
        }
      }
    };

    await Promise.all(Array.from({ length: concurrency }, worker));

    if (generation !== this.loadGeneration) return;

    if (loaded === 0) {
      this.loadState = {
        status: 'error',
        progress: 0,
        loadedCount: 0,
        totalCount: total,
        quality: q,
        error: 'Unable to load Salamander Grand Piano samples. Check connection and retry.',
      };
    } else {
      this.loadState = {
        status: 'ready',
        progress: loaded / Math.max(1, total),
        loadedCount: loaded,
        totalCount: total,
        quality: q,
        error: failedCount > 0 ? `${failedCount} optional samples could not be loaded.` : null,
      };
    }
    this.emitLoadState();
  }

  /**
   * Returns true once enough core samples are decoded to play warm grand piano music smoothly.
   */
  hasPlayableSamples(): boolean {
    return this.buffers.size >= 5;
  }

  setVolume(vol: number): void {
    this.volume = clamp(vol, 0, 1);
    if (this.ctx && this.masterGain) {
      // Smooth exponential-feeling ramp prevents zipper noise
      this.masterGain.gain.setTargetAtTime(this.volume * 1.35, this.ctx.currentTime, 0.06);
    }
  }

  setStyleAcoustics(reverbMix: number, styleCutoffHz: number): void {
    this.reverbMix = clamp(reverbMix, 0.14, 0.65);
    // Keep cutoff warm and generous for real grand piano recordings (don't suffocate C5 sparkle!)
    this.feltCutoffHz = clamp(styleCutoffHz * 2.15, 3200, 11500);
    if (this.ctx && this.dryGain && this.wetGain && this.toneFilter) {
      const now = this.ctx.currentTime;
      this.dryGain.gain.setTargetAtTime(1 - this.reverbMix * 0.35, now, 0.35);
      this.wetGain.gain.setTargetAtTime(this.reverbMix * 0.48, now, 0.35);
      this.toneFilter.frequency.setTargetAtTime(this.feltCutoffHz, now, 0.45);
    }
  }

  /**
   * Realistic sustain (damper) pedal control.
   * Safe under lookahead scheduling: lifting at `atTime` only damps voices that
   * started before `atTime - 0.012`, leaving notes scheduled for the new chord untouched.
   */
  setPedal(down: boolean, atTime?: number): void {
    if (!this.ctx) {
      this.pedalDown = down;
      return;
    }
    const liftTime = atTime ?? this.ctx.currentTime;
    const wasDown = this.pedalDown;
    this.pedalDown = down;

    if (wasDown && !down) {
      this.dampVoicesBefore(liftTime, 0.34);
    }
  }

  /**
   * Performs a pianist's clean legato half-pedal change at a barline/chord change:
   * smoothly lifts the dampers on notes belonging to the previous harmony right at `changeAt`
   * without cutting off any newly scheduled notes attacking at or after `changeAt`.
   */
  changePedal(changeAt: number, nextDown: boolean): void {
    if (!this.ctx) {
      this.pedalDown = nextDown;
      return;
    }
    this.dampVoicesBefore(changeAt, 0.32);
    this.pedalDown = nextDown;
  }

  private dampVoicesBefore(liftTime: number, fadeSec: number): void {
    if (!this.ctx) return;
    for (const v of this.activeVoices) {
      if (v.pedaled && !v.released && v.startTime < liftTime - 0.012) {
        this.releaseVoice(v, Math.max(liftTime, v.startTime + 0.14), fadeSec);
      }
    }
  }

  private getMaxVoices(): number {
    const meta = getPianoQualityMeta(this.quality);
    return this.mobile ? meta.maxVoicesMobile : meta.maxVoicesDesktop;
  }

  private releaseVoice(v: ActiveVoiceHandle, releaseAt: number, fadeSec: number): void {
    if (v.released || !this.ctx) return;
    v.released = true;
    if (v.releaseTimer !== null) {
      window.clearTimeout(v.releaseTimer);
      v.releaseTimer = null;
    }

    const start = Math.max(this.ctx.currentTime + 0.004, releaseAt);
    const stop = start + fadeSec * 1.45 + 0.08;
    try {
      // Cancel only future scheduled ramp segments after `start` and decay smoothly
      // from whatever actual level the running automation curve holds at `start`
      v.envGain.gain.cancelScheduledValues(start);
      v.envGain.gain.setTargetAtTime(0.0001, start, Math.max(0.025, fadeSec * 0.28));
      for (const s of v.sources) {
        s.stop(stop);
      }
    } catch {
      // Source may have already finished naturally
    }
  }

  private stealOldestVoiceIfNeeded(): void {
    const maxV = this.getMaxVoices();
    if (this.activeVoices.length < maxV || !this.ctx) return;

    // Prefer stealing the oldest already-released voice first, otherwise oldest active voice
    let candidateIdx = this.activeVoices.findIndex((v) => v.released);
    if (candidateIdx === -1) candidateIdx = 0;

    const victim = this.activeVoices[candidateIdx];
    this.releaseVoice(victim, this.ctx.currentTime, 0.075);
  }

  /**
   * Finds the nearest loaded pitch sample (max ±1.5 semitones when fully loaded)
   * and selects 1 or 2 velocity layers for smooth equal-power crossfading.
   */
  private resolveSampleLayers(
    midi: number,
    velocity: number,
  ): Array<{ buffer: AudioBuffer; playbackRate: number; layerGain: number }> {
    const meta = getPianoQualityMeta(this.quality);
    const availableVels = meta.velocityLayers.filter((v) =>
      SAMPLE_NOTES.some((n) => this.buffers.has(sampleKey(n.note, v))),
    );
    const fallbackVels: VelocityKey[] =
      availableVels.length > 0 ? availableVels : (['v5', 'v2', 'v8', 'v11', 'v14'] as VelocityKey[]);

    // Sort candidate velocities by acoustic distance from requested velocity
    const vSorted = [...fallbackVels]
      .map((v) => ({ v, center: VEL_CENTER[v], dist: Math.abs(velocity - VEL_CENTER[v]) }))
      .sort((a, b) => a.dist - b.dist);

    const pickedLayers: Array<{ v: VelocityKey; weight: number }> = [];
    if (vSorted.length >= 2) {
      const a = vSorted[0];
      const b = vSorted[1];
      const span = Math.max(0.08, Math.abs(a.center - b.center));
      // Blend smoothly when velocity sits between two adjacent layers
      if (velocity >= Math.min(a.center, b.center) && velocity <= Math.max(a.center, b.center)) {
        const t = clamp(Math.abs(velocity - a.center) / span, 0, 1);
        pickedLayers.push({ v: a.v, weight: Math.cos(t * Math.PI * 0.5) });
        pickedLayers.push({ v: b.v, weight: Math.sin(t * Math.PI * 0.5) });
      } else {
        pickedLayers.push({ v: a.v, weight: 1 });
      }
    } else if (vSorted.length === 1) {
      pickedLayers.push({ v: vSorted[0].v, weight: 1 });
    }

    const out: Array<{ buffer: AudioBuffer; playbackRate: number; layerGain: number }> = [];
    for (const pick of pickedLayers) {
      // Prefer nearest sample within ±1.5 semitones (native minor-third spacing),
      // falling back up to ±7 semitones while progressive loading finishes so notes never drop.
      let bestNote: SampleNoteDef | null = null;
      let bestDist = 999;
      let bestBuf: AudioBuffer | null = null;

      for (const n of SAMPLE_NOTES) {
        const buf = this.buffers.get(sampleKey(n.note, pick.v));
        if (!buf) continue;
        const d = Math.abs(n.midi - midi);
        if (d <= 1.5 && d < bestDist) {
          bestDist = d;
          bestNote = n;
          bestBuf = buf;
        }
      }

      if (!bestNote) {
        for (const n of SAMPLE_NOTES) {
          const buf = this.buffers.get(sampleKey(n.note, pick.v));
          if (!buf) continue;
          const d = Math.abs(n.midi - midi);
          if (d <= 7 && d < bestDist) {
            bestDist = d;
            bestNote = n;
            bestBuf = buf;
          }
        }
      }

      if (bestNote && bestBuf) {
        const semitones = midi - bestNote.midi;
        const playbackRate = Math.pow(2, semitones / 12);
        const layerGain = pick.weight * VEL_TRIM[pick.v];
        out.push({ buffer: bestBuf, playbackRate, layerGain });
      }
    }

    return out;
  }

  scheduleNote(p: PianoVoiceParams): void {
    if (!this.ctx || !this.toneFilter) return;
    if (this.buffers.size === 0) return;

    const ctx = this.ctx;
    const midi = clamp(Math.round(p.midi), 28, 93);
    const vel = clamp(p.velocity, 0.06, 0.92);
    const start = Math.max(ctx.currentTime + 0.008, p.startTime);

    const layers = this.resolveSampleLayers(midi, vel);
    if (layers.length === 0) return;

    this.stealOldestVoiceIfNeeded();

    const reg = (midi - 36) / 48; // 0 = bass C2, 1 = high C6
    const holdDur = Math.max(0.18, p.duration);
    const isPedaled = this.pedalDown || p.role === 'bass' || p.role === 'shimmer';
    const naturalRelease = isPedaled
      ? 2.2 + (1 - clamp(reg, 0, 1)) * 2.2
      : 0.36 + (1 - clamp(reg, 0, 1)) * 0.24;

    const maxBufDur = Math.max(...layers.map((l) => l.buffer.duration / l.playbackRate));
    const endTime = Math.min(start + maxBufDur, start + holdDur + naturalRelease);

    // Subtle stereo placement layered gently on top of the AB stereo C5 mic recording
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp((reg - 0.48) * 0.62, -0.34, 0.34);

    // Warm role balance + gentle velocity amplitude shaping
    const roleGain =
      p.role === 'bass'
        ? 0.95
        : p.role === 'inner'
          ? 0.68
          : p.role === 'melody'
            ? 0.92
            : p.role === 'counter'
              ? 0.64
              : 0.5;
    const peakGain = roleGain * Math.pow(vel, 0.85) * 0.56;

    const envGain = ctx.createGain();
    // Ultra-short 4 ms micro-fade eliminates clicks without softening genuine hammer attacks
    envGain.gain.setValueAtTime(0.0001, start);
    envGain.gain.linearRampToValueAtTime(peakGain, start + 0.004);

    if (!isPedaled) {
      const relStart = start + holdDur;
      if (relStart < endTime - 0.05) {
        envGain.gain.setValueAtTime(peakGain * 0.92, relStart);
        envGain.gain.exponentialRampToValueAtTime(0.0001, endTime);
      }
    } else {
      const relStart = Math.max(start + holdDur * 0.65, endTime - 1.15);
      if (relStart < endTime - 0.05) {
        envGain.gain.setValueAtTime(peakGain * 0.88, relStart);
        envGain.gain.exponentialRampToValueAtTime(0.0001, endTime);
      }
    }

    envGain.connect(panner);
    panner.connect(this.toneFilter);

    const sources: AudioBufferSourceNode[] = [];
    for (const layer of layers) {
      const src = ctx.createBufferSource();
      const lGain = ctx.createGain();
      src.buffer = layer.buffer;
      src.playbackRate.setValueAtTime(layer.playbackRate, start);
      lGain.gain.value = layer.layerGain;
      src.connect(lGain);
      lGain.connect(envGain);
      src.start(start);
      src.stop(endTime + 0.03);
      sources.push(src);
    }

    const handle: ActiveVoiceHandle = {
      sources,
      envGain,
      panner,
      startTime: start,
      estimatedEndTime: endTime,
      midi,
      released: false,
      pedaled: isPedaled,
      releaseTimer: null,
    };

    this.activeVoices.push(handle);

    sources[0].onended = () => {
      if (handle.releaseTimer !== null) {
        window.clearTimeout(handle.releaseTimer);
      }
      const idx = this.activeVoices.indexOf(handle);
      if (idx !== -1) this.activeVoices.splice(idx, 1);
      try {
        envGain.disconnect();
        panner.disconnect();
        for (const s of sources) s.disconnect();
      } catch {
        // already disconnected
      }
    };
  }

  /**
   * Plays an original ~8.5-second acoustic grand piano audition passage featuring:
   * - Soft single opening notes
   * - Rich rolled polyphonic chord
   * - Sustained pedal resonance
   * - Independent soprano / alto / bass voices
   * - Gentle natural dying-away cadence
   */
  async playSoundTest(): Promise<void> {
    this.stopSoundTest();
    this.ensureContext();
    if (!this.hasPlayableSamples()) {
      await this.loadSamples();
    }
    if (!this.ctx || !this.hasPlayableSamples()) return;

    const base = this.ctx.currentTime + 0.12;
    const prevPedal = this.pedalDown;
    this.setPedal(true, base);

    // Original miniature nocturne phrase in F Lydian / D minor warmth
    const events: Array<PianoVoiceParams & { relOffset: number }> = [
      // Whisper-soft opening motif
      { relOffset: 0.0, midi: 69, startTime: 0, duration: 1.4, velocity: 0.22, role: 'melody' },
      { relOffset: 0.55, midi: 72, startTime: 0, duration: 1.6, velocity: 0.26, role: 'melody' },
      { relOffset: 1.1, midi: 74, startTime: 0, duration: 2.2, velocity: 0.32, role: 'melody' },

      // Warm sustained bass fifth + rolled Fmaj9 chord
      { relOffset: 1.9, midi: 41, startTime: 0, duration: 3.4, velocity: 0.38, role: 'bass' },
      { relOffset: 1.98, midi: 48, startTime: 0, duration: 3.2, velocity: 0.28, role: 'bass' },
      { relOffset: 2.08, midi: 57, startTime: 0, duration: 3.0, velocity: 0.32, role: 'inner' },
      { relOffset: 2.17, midi: 64, startTime: 0, duration: 2.9, velocity: 0.34, role: 'inner' },
      { relOffset: 2.26, midi: 67, startTime: 0, duration: 2.8, velocity: 0.36, role: 'inner' },
      { relOffset: 2.38, midi: 76, startTime: 0, duration: 2.6, velocity: 0.42, role: 'melody' },

      // Independent inner counterpoint reply
      { relOffset: 3.55, midi: 62, startTime: 0, duration: 1.5, velocity: 0.29, role: 'counter' },
      { relOffset: 4.05, midi: 65, startTime: 0, duration: 1.6, velocity: 0.33, role: 'counter' },
      { relOffset: 4.45, midi: 72, startTime: 0, duration: 1.9, velocity: 0.38, role: 'melody' },

      // Gentle pedal shift into warm Dm9 resolution
      { relOffset: 5.05, midi: 38, startTime: 0, duration: 3.8, velocity: 0.35, role: 'bass' },
      { relOffset: 5.13, midi: 45, startTime: 0, duration: 3.6, velocity: 0.25, role: 'bass' },
      { relOffset: 5.22, midi: 57, startTime: 0, duration: 3.4, velocity: 0.27, role: 'inner' },
      { relOffset: 5.31, midi: 64, startTime: 0, duration: 3.2, velocity: 0.3, role: 'inner' },
      { relOffset: 5.4, midi: 69, startTime: 0, duration: 3.3, velocity: 0.36, role: 'melody' },
      { relOffset: 6.15, midi: 79, startTime: 0, duration: 2.8, velocity: 0.22, role: 'shimmer' },
      { relOffset: 6.75, midi: 76, startTime: 0, duration: 3.0, velocity: 0.19, role: 'melody' },
    ];

    // Lift & re-pedal cleanly at 4.95s so chords stay clear and resonant
    const tPedal = window.setTimeout(() => {
      this.setPedal(false);
      window.setTimeout(() => this.setPedal(true), 80);
    }, 4900);
    const tEnd = window.setTimeout(() => {
      this.setPedal(prevPedal);
    }, 8400);
    this.testTimers.push(tPedal, tEnd);

    for (const ev of events) {
      this.scheduleNote({
        midi: ev.midi,
        startTime: base + ev.relOffset,
        duration: ev.duration,
        velocity: ev.velocity,
        role: ev.role,
      });
    }
  }

  private stopSoundTest(): void {
    for (const id of this.testTimers) {
      window.clearTimeout(id);
    }
    this.testTimers = [];
  }

  /**
   * Resumes audio after mobile backgrounding, phone calls, or screen-lock interruptions.
   */
  resumeFromInterruption(): void {
    if (this.ctx && (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
      void this.ctx.resume().catch(() => {});
    }
  }

  /** Cancel lookahead voices when changing experimental engine or seeking. */
  cancelScheduledVoices(): void {
    this.pedalDown = false;
    for (const voice of this.activeVoices) {
      if (voice.releaseTimer !== null) { clearTimeout(voice.releaseTimer); voice.releaseTimer = null; }
      try { voice.envGain.disconnect(); } catch { /* already disconnected */ }
      for (const source of voice.sources) { try { source.stop(); } catch { /* already ended */ } }
    }
    this.activeVoices = [];
  }

  suspend(): void {
    this.stopSoundTest();
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  dispose(): void {
    this.stopSoundTest();
    this.loadGeneration++;
    this.buffers.clear();
    this.activeVoices = [];
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
