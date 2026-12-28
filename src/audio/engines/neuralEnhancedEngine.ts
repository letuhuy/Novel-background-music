import type { MusicalStyleId, NeuralSourceId } from '../../types/domain.ts';
import type { DevelopmentalNoteEvent } from '../developmentalEngine.ts';
import {
  DevelopmentalHarmonyEngine,
  type DevelopmentalChord,
} from '../developmentalHarmony.ts';
import {
  buildScalePitchPool,
  formatKeyName,
  SeededRandom,
  type ModeName,
} from '../musicTheory.ts';
import { MagentaWorkerClient } from './magentaClient.ts';
import { getStyleProfile, type StyleCompositionProfile } from './styleProfiles.ts';
import type {
  EngineRenderContext,
  EngineRenderResult,
  GeneratedNeuralNote,
  NeuralChordSpec,
} from './types.ts';

interface BufferedNeuralPhrase {
  chords: DevelopmentalChord[];
  notes: GeneratedNeuralNote[];
  fingerprint: string;
  source: NeuralSourceId;
  label: string;
  score: number;
  isRecalledMotif: boolean;
}

interface StoredMotif {
  notes: GeneratedNeuralNote[];
  fingerprint: string;
  originRootPc: number;
  label: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function pcMod(n: number): number {
  return ((n % 12) + 12) % 12;
}

function nearestMidiForPc(pc: number, targetMidi: number, lo: number, hi: number): number {
  let best = clamp(targetMidi, lo, hi);
  let bestDist = 999;
  const tpc = pcMod(pc);
  for (let oct = 2; oct <= 7; oct++) {
    const cand = oct * 12 + tpc;
    if (cand < lo || cand > hi) continue;
    const d = Math.abs(cand - targetMidi);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

const FLOWING_WAVES: number[][] = [
  [0, 1, 2, 3, 2, 1, 2, 1],
  [0, 2, 1, 3, 2, 1, 3, 2],
  [0, 1, 3, 2, 1, 2, 3, 2],
];

const IRREGULAR_CELLS: number[][] = [
  [0, 2, 1, 3, 2],
  [0, 1, 3, 2, 1, 3, 2],
  [0, 2, 3, 1, 2, 0, 3, 2],
];

/**
 * Neural Enhanced polyphonic piano engine.
 *
 * Combines:
 *  - Official Google Magenta ImprovRNN (`chord_pitches_improv`, 5.35 MB) running
 *    ahead-of-playback in a dedicated Web Worker with persistent Cache API storage
 *  - Stateful non-repeating harmonic engine (7th/9th/11th, suspensions, modal
 *    interchange, secondary dominants, inversions, common-tone modulations)
 *  - Truly differentiated symbolic grammars for all 8 musical styles
 *  - Long-duration phrase memory, motif transformation, repetition avoidance
 *  - Seamless Classic melodic fallback whenever the neural queue is still warming
 */
export class NeuralEnhancedEngine {
  private harmony: DevelopmentalHarmonyEngine;
  private rng = new SeededRandom('neural-enhanced');
  private client: MagentaWorkerClient;
  private seedBase = 'neural-enhanced';

  private phraseQueue: BufferedNeuralPhrase[] = [];
  private pendingChordSets: DevelopmentalChord[][] = [];
  private inFlightRequests = 0;
  private readonly maxQueueDepth = 2;
  private readonly maxInFlight = 1;
  private requestCounter = 0;

  private motifBank: StoredMotif[] = [];
  private recentFingerprints: string[] = [];
  private primerMidis: number[] = [];
  private lastMelodyMidi = 69;
  private phraseIndex = 0;
  private waveIdx = 0;
  private lastSource: NeuralSourceId = 'classic-fallback';
  private experimentalBoost = false;

  private lastContext: EngineRenderContext | null = null;

  constructor(tonicPc: number, mode: ModeName, client: MagentaWorkerClient) {
    this.client = client;
    this.harmony = new DevelopmentalHarmonyEngine(tonicPc, mode);
  }

  setExperimentalBoost(enabled: boolean): void {
    this.experimentalBoost = enabled;
  }

  reset(tonicPc: number, mode: ModeName, seed: string): void {
    this.seedBase = seed || 'neural-enhanced';
    this.rng = new SeededRandom(`${this.seedBase}:harmony`);
    this.harmony = new DevelopmentalHarmonyEngine(tonicPc, mode);
    this.phraseQueue = [];
    this.pendingChordSets = [];
    this.motifBank = [];
    this.recentFingerprints = [];
    this.phraseIndex = 0;
    this.waveIdx = Math.floor(this.rng.next() * FLOWING_WAVES.length);
    const fifthPc = pcMod(tonicPc + 7);
    const startMidi = nearestMidiForPc(fifthPc, 71, 62, 79);
    this.primerMidis = [startMidi];
    this.lastMelodyMidi = startMidi;
    this.lastSource = this.client.isReady() ? 'magenta-improv-rnn' : 'classic-fallback';
  }

  getQueueDepth(): number {
    return this.phraseQueue.length;
  }

  getLastSource(): NeuralSourceId {
    return this.lastSource;
  }

  private planUpcomingChords(ctx: EngineRenderContext): DevelopmentalChord[] {
    const profile = getStyleProfile(ctx.settings.style);
    const win = ctx.win;
    const infl = ctx.literaryInfluence;
    const chordCount = profile.id === 'ambient' ? 1 : profile.id === 'minimalist' ? 2 : 2;
    const chords: DevelopmentalChord[] = [];

    for (let i = 0; i < chordCount; i++) {
      const ch = this.harmony.nextChord(
        {
          valence: lerp(0.08, win.valence, infl),
          tension: clamp(
            lerp(0.16, win.tension, infl) * (0.45 + ctx.settings.intensity * 0.55),
            0,
            ctx.maxTensionDissonance,
          ),
          descriptiveDensity: lerp(0.45, win.descriptiveDensity, infl),
          sentenceLength: lerp(0.45, win.sentenceLength, infl),
          settingShift: lerp(0.12, win.settingShift, infl),
          chapterChanged: i === 0 && ctx.chapterChanged,
          harmonicRichness: clamp(
            ctx.settings.harmonicComplexity * 0.65 + profile.preferredExtensionDepth * 0.35,
            0,
            1,
          ),
          structuralPredictability: ctx.settings.structuralPredictability,
          musicalNovelty: clamp(
            ctx.settings.musicalNovelty * 0.7 + lerp(0.3, win.thematicNovelty, infl) * 0.3,
            0,
            1,
          ),
          maxDissonance: ctx.maxTensionDissonance,
          cadenceAvoidance: clamp(
            ctx.cadenceAvoidance * 0.5 + profile.cadenceAvoidanceBias * 0.5,
            0,
            1,
          ),
          literaryInfluence: infl,
          isQuietPass: ctx.settings.silenceAmount > 0.45 && this.phraseIndex % 4 === 3,
        },
        this.rng,
      );

      // Apply style-specific chord hold duration range for authentic harmonic rhythm
      const targetDur = Math.round(
        lerp(
          profile.chordHoldBeatsMin,
          profile.chordHoldBeatsMax,
          clamp(
            0.35 + (1 - ctx.settings.rhythmicDensity) * 0.4 + this.rng.next() * 0.25,
            0,
            1,
          ),
        ),
      );
      chords.push({ ...ch, durationBeats: clamp(targetDur, 2, 12) });
    }

    return chords;
  }

  private toChordSpecs(chords: DevelopmentalChord[]): NeuralChordSpec[] {
    return chords.map((ch) => ({
      symbol: ch.symbol,
      rootPc: ch.rootPc,
      bassPc: ch.bassPc,
      pcs: ch.pcs,
      durationBeats: ch.durationBeats,
    }));
  }

  private buildWarmupFallbackPhrase(
    chords: DevelopmentalChord[],
    ctx: EngineRenderContext,
  ): BufferedNeuralPhrase {
    const profile = getStyleProfile(ctx.settings.style);
    const notes: GeneratedNeuralNote[] = [];
    let cursor = 0;

    for (const ch of chords) {
      const pool = buildScalePitchPool(
        ch.tonicPc,
        ch.mode,
        profile.registerLow,
        profile.registerHigh,
      );
      const chordPool = pool.filter((m) => ch.pcs.includes(pcMod(m)));
      const usable = chordPool.length > 0 ? chordPool : pool;
      if (usable.length === 0) continue;

      const noteCount =
        profile.id === 'ambient'
          ? 1
          : Math.max(2, Math.round(ch.durationBeats * (0.35 + profile.noteDensityTarget * 0.7)));
      const step = ch.durationBeats / noteCount;

      for (let i = 0; i < noteCount; i++) {
        // Choose smooth voice-led pitch nearest previous melody note
        let best = usable[0];
        let bestScore = 999;
        for (const cand of usable) {
          const dist = Math.abs(cand - this.lastMelodyMidi);
          const score = dist === 0 ? 4.5 : dist + (dist > profile.maxLeapSemitones ? 8 : 0);
          if (score < bestScore) {
            bestScore = score;
            best = cand;
          }
        }
        this.lastMelodyMidi = best;
        notes.push({
          midi: best,
          startBeat: cursor + i * step,
          durationBeats: Math.max(0.75, step * (profile.id === 'baroque' ? 0.92 : 1.18)),
          velocityScale: i === 0 ? 1.06 : 0.92,
        });
      }
      cursor += ch.durationBeats;
    }

    const fp = notes
      .slice(0, 8)
      .map((n, i) => (i === 0 ? String(n.midi % 12) : String(n.midi - notes[i - 1].midi)))
      .join(',');

    return {
      chords,
      notes,
      fingerprint: fp,
      source: 'classic-fallback',
      label: 'Classic transition line',
      score: 0,
      isRecalledMotif: false,
    };
  }

  private pumpQueue(ctx: EngineRenderContext): void {
    this.lastContext = ctx;
    if (!this.client.isReady()) return;

    while (
      this.phraseQueue.length + this.inFlightRequests < this.maxQueueDepth &&
      this.inFlightRequests < this.maxInFlight
    ) {
      const chords = this.planUpcomingChords(ctx);
      this.pendingChordSets.push(chords);
      this.inFlightRequests++;

      const profile = getStyleProfile(ctx.settings.style);
      const infl = ctx.literaryInfluence;
      const win = ctx.win;
      const reqId = `ph-${++this.requestCounter}`;

      const effTemp = clamp(
        ctx.settings.neuralTemperature +
          profile.temperatureOffset +
          (lerp(0.25, win.thematicNovelty, infl) - 0.35) * 0.14 +
          (this.experimentalBoost ? 0.08 : 0),
        0.55,
        1.32,
      );

      const effDensity = clamp(
        profile.noteDensityTarget * 0.6 +
          ctx.settings.rhythmicDensity * 0.25 +
          lerp(0.4, win.musicalDensity, infl) * 0.15,
        0.14,
        0.85,
      );

      const effRest = clamp(
        profile.restRatioTarget * 0.65 + ctx.settings.silenceAmount * 0.35,
        0.12,
        0.72,
      );

      const valenceShift = Math.round(lerp(0, win.valence, infl) * 3);
      const regLow = clamp(profile.registerLow + valenceShift, 50, 72);
      const regHigh = clamp(profile.registerHigh + valenceShift, regLow + 10, 83);

      const candidates = clamp(
        profile.candidateCount + (this.experimentalBoost ? 2 : 0),
        2,
        6,
      );

      const targetChords = chords;
      void this.client
        .generatePhrase({
          requestId: reqId,
          chords: this.toChordSpecs(targetChords),
          primerMidis: this.primerMidis.slice(-4),
          style: ctx.settings.style,
          seed: `${this.seedBase}:${reqId}`,
          temperature: effTemp,
          stepsPerQuarter: 2,
          candidates,
          literaryTension: lerp(0.2, win.tension, infl),
          literaryValence: lerp(0.1, win.valence, infl),
          literaryDensity: lerp(0.35, win.musicalDensity, infl),
          literaryInfluence: infl,
          recentFingerprints: this.recentFingerprints.slice(-10),
          targetRegisterLow: regLow,
          targetRegisterHigh: regHigh,
          noteDensityTarget: effDensity,
          restRatioTarget: effRest,
          maxLeapSemitones: profile.maxLeapSemitones,
          chordToneWeight: profile.chordToneWeight,
          stepwiseWeight: profile.stepwiseWeight,
          contourArchBias: profile.contourArchBias,
        })
        .then((res) => {
          this.inFlightRequests = Math.max(0, this.inFlightRequests - 1);
          this.pendingChordSets.shift();

          if (res.notes.length > 0) {
            this.primerMidis = res.notes.slice(-4).map((n) => n.midi);
            this.recentFingerprints.push(res.fingerprint);
            if (this.recentFingerprints.length > 18) this.recentFingerprints.shift();

            // Remember strong neural motifs for long-duration coherence (30m–8h listening)
            if (res.notes.length >= 3 && res.score > 2.2) {
              this.motifBank.push({
                notes: res.notes,
                fingerprint: res.fingerprint,
                originRootPc: targetChords[0]?.rootPc ?? 2,
                label: `Neural motif #${this.motifBank.length + 1}`,
              });
              if (this.motifBank.length > 24) this.motifBank.shift();
            }

            this.phraseQueue.push({
              chords: targetChords,
              notes: res.notes,
              fingerprint: res.fingerprint,
              source: 'magenta-improv-rnn',
              label: this.experimentalBoost
                ? `Neural extended (${res.candidateCount} cands)`
                : `ImprovRNN phrase (${res.candidateCount} cands)`,
              score: res.score,
              isRecalledMotif: false,
            });
          } else if (this.lastContext) {
            this.phraseQueue.push(this.buildWarmupFallbackPhrase(targetChords, this.lastContext));
          }
        })
        .catch(() => {
          this.inFlightRequests = Math.max(0, this.inFlightRequests - 1);
          this.pendingChordSets.shift();
          if (this.lastContext) {
            this.phraseQueue.push(this.buildWarmupFallbackPhrase(targetChords, this.lastContext));
          }
        });
    }
  }

  private maybeRecallTransformedMotif(
    chords: DevelopmentalChord[],
    profile: StyleCompositionProfile,
    ctx: EngineRenderContext,
  ): BufferedNeuralPhrase | null {
    if (this.motifBank.length < 3) return null;
    const chance = profile.motifRecallRate * ctx.settings.thematicDevelopment * 0.42;
    if (this.rng.next() >= chance) return null;

    const motif = this.motifBank[Math.floor(this.rng.next() * this.motifBank.length)];
    const targetRoot = chords[0]?.rootPc ?? motif.originRootPc;
    let shift = pcMod(targetRoot - motif.originRootPc);
    if (shift > 6) shift -= 12;

    const doInversion = this.rng.next() < 0.35;
    const pivot = motif.notes[0]?.midi ?? 69;

    const transformed: GeneratedNeuralNote[] = motif.notes.map((n) => {
      let m = doInversion ? pivot - (n.midi - pivot) : n.midi + shift;
      while (m < profile.registerLow) m += 12;
      while (m > profile.registerHigh) m -= 12;
      return {
        midi: m,
        startBeat: n.startBeat,
        durationBeats: n.durationBeats * (doInversion ? 1.0 : 1.05),
        velocityScale: n.velocityScale * 0.96,
      };
    });

    return {
      chords,
      notes: transformed,
      fingerprint: `${motif.fingerprint}:${doInversion ? 'inv' : 'tr'}`,
      source: 'magenta-improv-rnn',
      label: doInversion ? `${motif.label} (inverted)` : `${motif.label} (transposed)`,
      score: 4,
      isRecalledMotif: true,
    };
  }

  renderNextChunk(startTime: number, ctx: EngineRenderContext): EngineRenderResult {
    const profile = getStyleProfile(ctx.settings.style);
    const win = ctx.win;
    const infl = ctx.literaryInfluence;

    // Continuously keep ahead-of-playback neural buffer full
    this.pumpQueue(ctx);

    let phrase: BufferedNeuralPhrase | undefined = this.phraseQueue.shift();
    if (!phrase) {
      const chords = this.planUpcomingChords(ctx);
      phrase =
        this.maybeRecallTransformedMotif(chords, profile, ctx) ||
        this.buildWarmupFallbackPhrase(chords, ctx);
    } else {
      // Occasional subtle thematic recall blended alongside live Magenta generation
      const recalled = this.maybeRecallTransformedMotif(phrase.chords, profile, ctx);
      if (recalled) {
        phrase = recalled;
      }
    }

    // Re-trigger background generation immediately for upcoming phrases
    this.pumpQueue(ctx);

    this.lastSource = phrase.source;
    const baseBpm = ctx.settings.tempo;
    const litBpmDelta =
      (win.linguisticRhythm * 0.55 + win.tension * 0.45 - 0.4) * ctx.maxBpmDelta * infl;
    const rubatoWave =
      Math.sin(this.phraseIndex * 0.78) * 2.8 * profile.rubatoAmount;
    const bpm = clamp(baseBpm + litBpmDelta + rubatoWave, 44, 112);
    const beatSec = 60 / bpm;

    const events: DevelopmentalNoteEvent[] = [];
    const pedalChanges: Array<{ atTime: number; down: boolean }> = [];
    const playedNotes: number[] = [];

    const effIntensity = ctx.settings.intensity;
    const effPoly = ctx.settings.polyphonicRichness;
    const effMelody = ctx.settings.melodicProminence;
    const baseVel = clamp(
      (0.2 + effIntensity * 0.36 + (win.intensity - 0.3) * 0.08 * infl) *
        profile.dynamicsScale,
      0.13,
      ctx.maxVelocity,
    );

    const pushNote = (
      midi: number,
      offsetSec: number,
      durSec: number,
      vel: number,
      role: DevelopmentalNoteEvent['role'],
    ) => {
      const safeMidi = clamp(Math.round(midi), 28, 92);
      const safeVel = clamp(vel, 0.06, ctx.maxVelocity);
      events.push({
        midi: safeMidi,
        startTime: startTime + Math.max(0, offsetSec),
        duration: Math.max(0.18, durSec),
        velocity: safeVel,
        role,
      });
      playedNotes.push(safeMidi);
    };

    const swingDelay = (idx: number) =>
      idx % 2 === 1 ? profile.swing * beatSec : 0;

    // ------------------------------------------------------------------
    // 1. BASS + HARMONIC ACCOMPANIMENT (distinct per musical style!)
    // ------------------------------------------------------------------
    let beatCursor = 0;
    const activeChord = phrase.chords[0];

    for (let cIdx = 0; cIdx < phrase.chords.length; cIdx++) {
      const ch = phrase.chords[cIdx];
      const chordStartSec = beatCursor * beatSec;
      const chordDurSec = ch.durationBeats * beatSec;

      if (profile.useDamperPedal) {
        pedalChanges.push({
          atTime: Math.max(startTime, startTime + chordStartSec - 0.015),
          down: true,
        });
      } else {
        pedalChanges.push({
          atTime: Math.max(startTime, startTime + chordStartSec),
          down: false,
        });
      }

      // Build open resonant voicing [low, mid, high, top]
      const openShape = ch.voicing.length >= 4
        ? ch.voicing
        : [
            ch.bassMidi + 12,
            nearestMidiForPc(ch.pcs[1] ?? ch.rootPc + 4, 57, 50, 67),
            nearestMidiForPc(ch.pcs[2] ?? ch.rootPc + 7, 62, 54, 72),
            nearestMidiForPc(ch.extensions[0] ?? ch.pcs[0], 67, 58, 76),
          ];

      // Bass foundation tailored by style grammar
      const bassVel = baseVel * 0.78;
      if (profile.bassMotion === 'walking-soft') {
        const steps = Math.max(2, Math.round(ch.durationBeats));
        const scalePool = buildScalePitchPool(ch.tonicPc, ch.mode, 36, 52);
        for (let b = 0; b < steps; b++) {
          const midi =
            b === 0
              ? ch.bassMidi
              : scalePool[(b * 2 + this.phraseIndex) % Math.max(1, scalePool.length)] ?? ch.bassMidi;
          pushNote(midi, chordStartSec + b * beatSec, beatSec * 0.94, bassVel * (b === 0 ? 1 : 0.72), 'bass');
        }
      } else if (profile.bassMotion === 'root-fifth') {
        pushNote(ch.bassMidi, chordStartSec, chordDurSec * 0.65, bassVel, 'bass');
        if (ch.durationBeats >= 3) {
          pushNote(ch.bassMidi + 7, chordStartSec + beatSec * 2, beatSec * 1.4, bassVel * 0.7, 'bass');
        }
      } else if (profile.bassMotion === 'contrapuntal') {
        const bassSteps = Math.max(2, Math.round(ch.durationBeats));
        for (let b = 0; b < bassSteps; b++) {
          const m = b === 0 ? ch.bassMidi : b % 2 === 1 ? ch.bassMidi + 7 : ch.bassMidi + 12;
          pushNote(clamp(m, 36, 55), chordStartSec + b * beatSec, beatSec * 0.88, bassVel * (b === 0 ? 0.95 : 0.76), 'bass');
        }
      } else {
        pushNote(ch.bassMidi, chordStartSec, chordDurSec * 1.06, bassVel, 'bass');
        if (effPoly > 0.45 && ch.durationBeats >= 4 && profile.arpeggioGrammar !== 'sustained-cloud') {
          pushNote(ch.bassMidi + 7 <= 52 ? ch.bassMidi + 7 : ch.bassMidi + 12, chordStartSec + 0.02, chordDurSec * 0.88, bassVel * 0.56, 'bass');
        }
      }

      // Style-specific inner accompaniment texture
      const accVel = baseVel * profile.accompanimentVelScale;
      if (profile.arpeggioGrammar === 'sustained-cloud') {
        openShape.forEach((m, i) => {
          pushNote(m, chordStartSec + i * beatSec * 0.38, chordDurSec * 1.12, accVel * (1 - i * 0.06), 'inner');
        });
      } else if (profile.arpeggioGrammar === 'rootless-comp') {
        openShape.forEach((m, i) => {
          pushNote(m, chordStartSec + i * 0.02, beatSec * 2.1, accVel * 0.95, 'inner');
        });
        if (ch.durationBeats >= 3) {
          const compAt = chordStartSec + 2.5 * beatSec + swingDelay(1);
          openShape.slice(0, 3).forEach((m, i) => {
            pushNote(m, compAt + i * 0.018, beatSec * 1.35, accVel * 0.76, 'inner');
          });
        }
      } else if (profile.arpeggioGrammar === 'alberti') {
        const pat = [0, 2, 1, 2];
        const total = Math.max(4, Math.round(ch.durationBeats * profile.stepsPerBeat));
        const stepSec = chordDurSec / total;
        for (let i = 0; i < total; i++) {
          const m = openShape[pat[i % pat.length] % openShape.length];
          pushNote(m, chordStartSec + i * stepSec, stepSec * 1.35, accVel * (i % 2 === 0 ? 1.0 : 0.78), 'inner');
        }
      } else if (profile.arpeggioGrammar === 'contrapuntal-weave') {
        const pat = [0, 1, 2, 1, 3, 2, 1, 0];
        const total = Math.max(4, Math.round(ch.durationBeats * profile.stepsPerBeat));
        const stepSec = chordDurSec / total;
        for (let i = 0; i < total; i++) {
          const m = openShape[pat[i % pat.length] % openShape.length];
          pushNote(m, chordStartSec + i * stepSec, stepSec * 1.25, accVel * (i % 2 === 0 ? 0.98 : 0.8), 'counter');
        }
      } else {
        const pattern =
          profile.arpeggioGrammar === 'irregular-cell'
            ? IRREGULAR_CELLS[this.waveIdx % IRREGULAR_CELLS.length]
            : FLOWING_WAVES[this.waveIdx % FLOWING_WAVES.length];
        const total = Math.max(4, Math.round(ch.durationBeats * profile.stepsPerBeat));
        const stepSec = chordDurSec / total;
        for (let i = 0; i < total; i++) {
          const m = openShape[pattern[i % pattern.length] % openShape.length];
          const swell = 0.76 + 0.28 * Math.sin(((i + 0.5) / total) * Math.PI);
          const jitter = Math.sin(i * 1.7 + this.phraseIndex) * 0.006 * profile.rubatoAmount;
          pushNote(m, chordStartSec + i * stepSec + jitter, stepSec * 2.1, accVel * swell, 'inner');
        }
      }

      // Independent delayed suspension resolution when present on the chord
      if (ch.suspension && effPoly > 0.38) {
        const suspMidi = nearestMidiForPc(ch.suspension.suspendedPc, 66, 56, 74);
        const resMidi = nearestMidiForPc(ch.suspension.resolutionPc, suspMidi, 55, 73);
        const split = ch.suspension.resolveAtFraction;
        pushNote(suspMidi, chordStartSec + 0.04, chordDurSec * split, accVel * 0.88, 'counter');
        pushNote(resMidi, chordStartSec + chordDurSec * split, chordDurSec * (1 - split) * 1.05, accVel * 0.76, 'counter');
      }

      // Subtle inner contrary-motion counterpoint for high polyphony settings
      if (effPoly > 0.56 && profile.counterpointStrength > 0.4 && ch.durationBeats >= 3) {
        const counterMidi = nearestMidiForPc(
          ch.pcs[1] ?? ch.rootPc,
          this.lastMelodyMidi > 71 ? 57 : 62,
          52,
          68,
        );
        pushNote(
          counterMidi,
          chordStartSec + beatSec * 1.5,
          beatSec * 1.9,
          accVel * (0.72 + profile.counterpointStrength * 0.25),
          'counter',
        );
      }

      beatCursor += ch.durationBeats;
    }

    // ------------------------------------------------------------------
    // 2. NEURAL MELODIC LINE (Magenta ImprovRNN or smooth Classic fallback)
    // ------------------------------------------------------------------
    const totalBeats = beatCursor;
    if (effMelody > 0.05) {
      for (let i = 0; i < phrase.notes.length; i++) {
        const n = phrase.notes[i];
        if (n.startBeat >= totalBeats - 0.15) continue;
        this.lastMelodyMidi = n.midi;
        const offsetSec = n.startBeat * beatSec + (profile.swing > 0 ? swingDelay(i) : 0);
        const durSec = Math.min(totalBeats - n.startBeat + 0.8, n.durationBeats) * beatSec * (1.06 + win.sentenceLength * 0.2 * infl);
        const melVel = clamp(
          baseVel * profile.melodyVelScale * (0.78 + effMelody * 0.42) * n.velocityScale,
          0.12,
          ctx.maxVelocity,
        );
        pushNote(n.midi, offsetSec, durSec, melVel, 'melody');

        // Emotional octave doubling on phrase peak (Campion / Glass / Romantic shimmer)
        if (
          i === 0 &&
          n.midi <= 72 &&
          this.rng.next() < profile.octaveDoublingChance * (0.5 + effMelody * 0.6)
        ) {
          pushNote(n.midi + 12, offsetSec + 0.012, durSec * 0.9, melVel * 0.42, 'melody');
        }
      }
    }

    // Delicate impressionist / minimalist upper resonance bloom
    if (
      (profile.id === 'impressionist' || profile.id === 'minimalist' || profile.id === 'ambient') &&
      effPoly > 0.45 &&
      activeChord &&
      this.phraseIndex % 2 === 1
    ) {
      const shimmerMidi = nearestMidiForPc(activeChord.extensions[0] ?? activeChord.rootPc + 7, 79, 72, 84);
      pushNote(shimmerMidi, beatSec * 2.5, beatSec * 2.2, baseVel * 0.3, 'shimmer');
    }

    this.phraseIndex++;
    if (this.phraseIndex % 4 === 0) {
      this.waveIdx = (this.waveIdx + 1) % FLOWING_WAVES.length;
    }

    // Compute rolling repetition index from recent fingerprints
    const matches = this.recentFingerprints.filter((f) => f === phrase!.fingerprint).length;
    const repetitionIndex = clamp((matches - 1) * 0.22 + (phrase.isRecalledMotif ? 0.14 : 0.04), 0.02, 0.9);

    return {
      events,
      pedalChanges,
      chunkDurationSec: totalBeats * beatSec,
      keyName: formatKeyName(activeChord?.tonicPc ?? 2, activeChord?.mode ?? 'aeolian'),
      chordSymbol: activeChord?.symbol || 'Dm9',
      bpm: Math.round(bpm),
      activeTextureLabel: profile.label,
      activeMotifLabel: phrase.label,
      motifBankSize: this.motifBank.length,
      repetitionIndex,
      isBreathing: ctx.settings.silenceAmount > 0.45 && this.phraseIndex % 4 === 0,
      lastNotes: Array.from(new Set(playedNotes)).slice(-12),
      source: phrase.source,
      queueDepth: this.phraseQueue.length,
    };
  }
}
