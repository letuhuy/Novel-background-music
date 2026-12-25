/**
 * Zero-dependency Web Audio API Felt & Grand Piano Synthesizer.
 *
 * Acoustic design:
 * - Multi-partial harmonic voice with register-dependent piano string inharmonicity
 * - Subtle unison string pair detuning (±1.8–2.6 cents) for authentic warmth
 * - Soft velocity-scaled hammer-felt noise transient
 * - Stereo keyboard panning (bass gently left, treble gently right)
 * - Procedurally generated wood-study convolution reverb IR
 * - Anti-fatigue felt damping low-pass filter and transparent dynamics limiter
 * - Automatic node disposal on end to prevent memory leaks during 8+ hour sessions
 */

export interface PianoVoiceParams {
  midi: number;
  startTime: number;
  duration: number;
  velocity: number; // 0..1
  role: 'bass' | 'inner' | 'melody' | 'counter' | 'shimmer';
}

export class AcousticPianoSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private feltFilter: BiquadFilterNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private warmthShelf: BiquadFilterNode | null = null;
  private airShelf: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private activeVoiceCount = 0;
  private readonly maxVoices = 38;
  private volume = 0.72;
  private reverbMix = 0.45;
  private feltCutoffHz = 2600;

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'playback' });
      this.buildGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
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
    this.feltFilter = ctx.createBiquadFilter();
    this.feltFilter.type = 'lowpass';
    this.feltFilter.frequency.value = this.feltCutoffHz;
    this.feltFilter.Q.value = 0.55;

    // Gentle body resonance warmth & anti-fatigue treble attenuation
    this.warmthShelf = ctx.createBiquadFilter();
    this.warmthShelf.type = 'lowshelf';
    this.warmthShelf.frequency.value = 190;
    this.warmthShelf.gain.value = 1.6;

    this.airShelf = ctx.createBiquadFilter();
    this.airShelf.type = 'highshelf';
    this.airShelf.frequency.value = 4600;
    this.airShelf.gain.value = -3.2;

    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.dryGain.gain.value = 1 - this.reverbMix * 0.45;
    this.wetGain.gain.value = this.reverbMix * 0.65;

    this.convolver = ctx.createConvolver();
    this.convolver.buffer = this.createStudyReverbIR(ctx, 3.1, 2.7);

    // Transparent mastering compressor to prevent intrusive peaks
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -16;
    this.compressor.knee.value = 24;
    this.compressor.ratio.value = 3.2;
    this.compressor.attack.value = 0.018;
    this.compressor.release.value = 0.28;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.volume * 0.72;

    // Routing
    this.feltFilter.connect(this.warmthShelf);
    this.warmthShelf.connect(this.airShelf);
    this.airShelf.connect(this.dryGain);
    this.airShelf.connect(this.convolver);
    this.convolver.connect(this.wetGain);

    this.dryGain.connect(this.compressor);
    this.wetGain.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Pre-generate short hammer-felt noise buffer
    const nLen = Math.floor(ctx.sampleRate * 0.09);
    const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
    const nData = nBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) {
      const env = Math.pow(1 - i / nLen, 3.2);
      nData[i] = (Math.random() * 2 - 1) * env;
    }
    this.noiseBuffer = nBuf;
  }

  /**
   * Procedurally synthesizes a natural intimate wood-paneled chamber hall IR
   * with gentle early reflections and frequency-damped late tail.
   */
  private createStudyReverbIR(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * durationSec);
    const ir = ctx.createBuffer(2, len, rate);

    const earlyTaps = [0.013, 0.021, 0.034, 0.049, 0.071, 0.094];

    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / rate;
        const env = Math.pow(1 - t / durationSec, decay) * Math.min(1, t / 0.014);
        const white = Math.random() * 2 - 1;
        // One-pole low-pass filtering for velvet acoustic damping
        const damp = 0.24 - 0.14 * (t / durationSec);
        lp = lp + damp * (white - lp);
        data[i] = lp * env * 0.65;
      }

      // Subtle early wood reflections
      for (let k = 0; k < earlyTaps.length; k++) {
        const tapTime = earlyTaps[k] + (ch === 1 ? 0.0025 : 0);
        const idx = Math.floor(tapTime * rate);
        if (idx < len - 1) {
          data[idx] += (0.28 / (k + 1.4)) * (k % 2 === 0 ? 1 : -1);
        }
      }
    }
    return ir;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.72, this.ctx.currentTime, 0.08);
    }
  }

  setStyleAcoustics(reverbMix: number, feltCutoffHz: number): void {
    this.reverbMix = Math.max(0.15, Math.min(0.7, reverbMix));
    this.feltCutoffHz = Math.max(1200, Math.min(4800, feltCutoffHz));
    if (this.ctx && this.dryGain && this.wetGain && this.feltFilter) {
      const now = this.ctx.currentTime;
      this.dryGain.gain.setTargetAtTime(1 - this.reverbMix * 0.45, now, 0.35);
      this.wetGain.gain.setTargetAtTime(this.reverbMix * 0.65, now, 0.35);
      this.feltFilter.frequency.setTargetAtTime(this.feltCutoffHz, now, 0.4);
    }
  }

  scheduleNote(p: PianoVoiceParams): void {
    if (!this.ctx || !this.feltFilter) return;
    if (this.activeVoiceCount >= this.maxVoices) return;

    const ctx = this.ctx;
    const midi = Math.max(24, Math.min(96, p.midi));
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const vel = Math.max(0.03, Math.min(0.85, p.velocity));
    const start = Math.max(ctx.currentTime + 0.008, p.startTime);

    // Register normalization: lower notes decay longer and carry slightly more partials
    const reg = (midi - 24) / 72; // 0 = low, 1 = high
    const naturalDecay =
      (p.role === 'bass' ? 4.8 : p.role === 'inner' ? 3.2 : p.role === 'shimmer' ? 2.4 : 3.0) *
      (1.3 - reg * 0.55);
    const holdDur = Math.max(0.28, p.duration);
    const totalDur = holdDur + Math.min(naturalDecay, 3.6);
    const stopTime = start + totalDur + 0.08;

    // Piano string inharmonicity coefficient (higher on lower thick strings)
    const inharmB = 0.00018 * Math.pow(1 - reg * 0.65, 1.4);

    // Velocity-dependent per-note brightness envelope
    const noteFilter = ctx.createBiquadFilter();
    noteFilter.type = 'lowpass';
    const peakCut = Math.min(
      5200,
      freq * (2.6 + vel * 4.4) * (p.role === 'shimmer' ? 1.15 : p.role === 'bass' ? 0.78 : 1.0),
    );
    const settleCut = Math.min(2600, Math.max(240, freq * (1.25 + vel * 1.1)));
    noteFilter.frequency.setValueAtTime(peakCut, start);
    noteFilter.frequency.exponentialRampToValueAtTime(settleCut, start + 0.35 + naturalDecay * 0.4);
    noteFilter.Q.value = 0.6;

    // Stereo keyboard placement (restrained for long focus comfort)
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.52, Math.min(0.52, (reg - 0.5) * 0.88));

    // Voice envelope gain
    const amp = ctx.createGain();
    const roleGain =
      p.role === 'bass'
        ? 0.25
        : p.role === 'inner'
          ? 0.145
          : p.role === 'melody'
            ? 0.21
            : p.role === 'counter'
              ? 0.135
              : 0.1;
    const peakGain = roleGain * Math.pow(vel, 1.32) * (1.12 - reg * 0.22);
    const attack = p.role === 'bass' ? 0.018 : p.role === 'shimmer' ? 0.022 : 0.012;

    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.linearRampToValueAtTime(peakGain, start + attack);
    // Natural piano dual-stage decay (prompt sound followed by warm singing sustain)
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakGain * 0.44), start + Math.min(0.45, holdDur * 0.6));
    amp.gain.exponentialRampToValueAtTime(0.0001, stopTime - 0.02);

    noteFilter.connect(amp);
    amp.connect(panner);
    panner.connect(this.feltFilter);

    // Build harmonic partials (fundamental + detuned unison + 2nd, 3rd, 4th partials)
    const partials: Array<{ n: number; level: number; type: OscillatorType; detuneCents: number }> = [
      { n: 1, level: 1.0, type: 'triangle', detuneCents: -1.6 },
      { n: 1, level: 0.62, type: 'sine', detuneCents: 1.9 },
      { n: 2, level: 0.34 * (1 - reg * 0.25), type: 'sine', detuneCents: 0.8 },
    ];
    if (reg < 0.78) {
      partials.push({ n: 3, level: 0.15 * (0.65 + vel * 0.45), type: 'sine', detuneCents: -0.6 });
    }
    if (reg < 0.52 && vel > 0.25) {
      partials.push({ n: 4, level: 0.075 * vel, type: 'sine', detuneCents: 1.2 });
    }

    const oscs: OscillatorNode[] = [];
    for (const part of partials) {
      const osc = ctx.createOscillator();
      const pGain = ctx.createGain();
      osc.type = part.type;
      const stretched = freq * part.n * Math.sqrt(1 + inharmB * part.n * part.n);
      osc.frequency.setValueAtTime(stretched, start);
      osc.detune.setValueAtTime(part.detuneCents, start);
      pGain.gain.setValueAtTime(part.level, start);
      osc.connect(pGain);
      pGain.connect(noteFilter);
      osc.start(start);
      osc.stop(stopTime);
      oscs.push(osc);
    }

    // Soft hammer-felt transient noise burst
    let noiseSrc: AudioBufferSourceNode | null = null;
    if (this.noiseBuffer && p.role !== 'shimmer') {
      noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.noiseBuffer;
      const hFilter = ctx.createBiquadFilter();
      hFilter.type = 'bandpass';
      hFilter.frequency.value = Math.min(2600, 360 + reg * 1800);
      hFilter.Q.value = 1.4;
      const hGain = ctx.createGain();
      hGain.gain.value = peakGain * (0.28 + vel * 0.22);
      noiseSrc.connect(hFilter);
      hFilter.connect(hGain);
      hGain.connect(panner);
      noiseSrc.start(start);
      noiseSrc.stop(start + 0.085);
    }

    this.activeVoiceCount++;
    const primaryOsc = oscs[0];
    primaryOsc.onended = () => {
      this.activeVoiceCount = Math.max(0, this.activeVoiceCount - 1);
      try {
        noteFilter.disconnect();
        amp.disconnect();
        panner.disconnect();
        if (noiseSrc) noiseSrc.disconnect();
      } catch {
        // node already disconnected
      }
    };
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.activeVoiceCount = 0;
  }
}
