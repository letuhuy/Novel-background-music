import type {
  AnalysisWindow,
  DevelopmentalTextureId,
  EngineSettings,
} from '../types/domain.ts';
import {
  DevelopmentalHarmonyEngine,
  type DevelopmentalChord,
} from './developmentalHarmony.ts';
import {
  MotifMemoryBank,
  type RealizedMotifLine,
} from './motifMemory.ts';
import {
  buildScalePitchPool,
  formatKeyName,
  SeededRandom,
  type ModeName,
} from './musicTheory.ts';

export interface DevelopmentalNoteEvent {
  midi: number;
  startTime: number;
  duration: number;
  velocity: number;
  role: 'bass' | 'inner' | 'melody' | 'counter' | 'shimmer';
}

export interface DevelopmentalRenderContext {
  win: AnalysisWindow;
  settings: EngineSettings;
  literaryInfluence: number; // 0 for Condition B, user setting for Condition C
  maxVelocity: number;
  maxTensionDissonance: number;
  maxBpmDelta: number;
  cadenceAvoidance: number;
  chapterChanged: boolean;
}

export interface DevelopmentalTelemetrySnapshot {
  keyName: string;
  chordSymbol: string;
  bpm: number;
  activeTexture: DevelopmentalTextureId;
  activeTextureLabel: string;
  activeMotifLabel: string;
  motifBankSize: number;
  repetitionIndex: number;
  isBreathing: boolean;
  lastNotes: number[];
}

export const TEXTURE_LABELS: Record<DevelopmentalTextureId, string> = {
  'flowing-arpeggios': 'Flowing arpeggios',
  'gentle-counterpoint': 'Gentle counterpoint',
  'sustained-chordal': 'Sustained chordal',
  'independent-melodies': 'Independent melodies',
  'irregular-broken': 'Irregular broken chords',
  'sparse-contemplative': 'Sparse contemplative',
  'rich-polyphonic': 'Rich polyphonic',
};

interface ChordSpan {
  chord: DevelopmentalChord;
  startBeat: number;
  endBeat: number;
}

interface VoiceCursor {
  nextBeat: number;
  lastMidi: number;
  phraseNoteQueue: Array<{ midi: number; durBeats: number; velScale: number; isRest?: boolean }>;
  prominencePhase: number;
  prominenceRate: number;
  lastEntryBeat: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function nearestMidiForPc(pc: number, targetMidi: number, lo: number, hi: number): number {
  let best = clamp(targetMidi, lo, hi);
  let bestDist = 999;
  const targetPc = ((pc % 12) + 12) % 12;
  for (let oct = 2; oct <= 7; oct++) {
    const cand = oct * 12 + targetPc;
    if (cand < lo || cand > hi) continue;
    const d = Math.abs(cand - targetMidi);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

const IRREGULAR_BROKEN_CELLS: number[][] = [
  [0, 2, 1, 3, 2], // 5-note undulating cell
  [0, 1, 3, 2, 1, 3, 2], // 7-note luminous wave
  [0, 2, 3, 1, 2, 0, 3, 2], // 8-note 3+2+3 asymmetric
  [0, 1, 2, 1, 3, 2], // 6-note lyrical swell
  [0, 3, 1, 2, 0, 2, 1], // 7-note cross-voice shimmer
];

const TEXTURE_LIST: DevelopmentalTextureId[] = [
  'flowing-arpeggios',
  'gentle-counterpoint',
  'sustained-chordal',
  'independent-melodies',
  'irregular-broken',
  'sparse-contemplative',
  'rich-polyphonic',
];

/**
 * Developmental Minimalism Engine.
 *
 * Replaces fixed 8-bar loops and single melody-plus-arpeggio textures with:
 *  - Stateful non-repeating harmonic engine (extended chords, suspensions, modal interchange,
 *    secondary dominants, chromatic passing harmonies, pedal points, common-tone modulation)
 *  - Four asynchronously phrased, genuinely independent interacting piano voices
 *  - Persistent multi-hour thematic motif memory & classical transformations
 *  - Seven evolving musical textures shaped organically by literature and memory
 *  - Continuous human rubato, independent voice dynamics, and context-dependent half-pedaling
 *  - Strict decoupling of musical complexity from quiet dynamic intensity
 */
export class DevelopmentalMinimalismEngine {
  readonly harmony: DevelopmentalHarmonyEngine;
  readonly motifBank = new MotifMemoryBank();
  private rng: SeededRandom;

  private beatCursor = 0; // continuous score clock in beats
  private chordSpans: ChordSpan[] = [];
  private activeChordSpan: ChordSpan | null = null;
  private currentTexture: DevelopmentalTextureId = 'independent-melodies';
  private nextTextureEvalBeat = 18;
  private lastMotifLine: RealizedMotifLine | null = null;
  private lastChapterIndex = -1;
  private recentArpCellIdx = -1;
  private lastEffectiveBpm = 68;
  private lastPlayedNotes: number[] = [];
  private isBreathing = false;

  // Four independent voices with non-synchronized phrase cursors & prominence waves
  private soprano: VoiceCursor;
  private alto: VoiceCursor;
  private tenor: VoiceCursor;
  private bass: VoiceCursor;

  constructor(tonicPc: number, mode: ModeName, rng: SeededRandom) {
    this.rng = rng;
    this.harmony = new DevelopmentalHarmonyEngine(tonicPc, mode);
    this.soprano = this.makeVoice(71, 0.0, 0.09);
    this.alto = this.makeVoice(62, 1.9, 0.07);
    this.tenor = this.makeVoice(55, 3.7, 0.06);
    this.bass = this.makeVoice(38, 0.7, 0.05);
  }

  private makeVoice(midi: number, phase: number, rate: number): VoiceCursor {
    return {
      nextBeat: 0,
      lastMidi: midi,
      phraseNoteQueue: [],
      prominencePhase: phase,
      prominenceRate: rate,
      lastEntryBeat: -8,
    };
  }

  reset(tonicPc: number, mode: ModeName, rng: SeededRandom): void {
    this.rng = rng;
    this.harmony.reset(tonicPc, mode);
    this.motifBank.reset();
    this.beatCursor = 0;
    this.chordSpans = [];
    this.activeChordSpan = null;
    this.currentTexture = rng.pick([
      'flowing-arpeggios',
      'independent-melodies',
      'gentle-counterpoint',
      'irregular-broken',
    ]);
    this.nextTextureEvalBeat = 14 + Math.floor(rng.next() * 14);
    this.lastMotifLine = null;
    this.lastChapterIndex = -1;
    this.recentArpCellIdx = -1;
    this.lastPlayedNotes = [];
    this.isBreathing = false;

    const initBass = this.harmony.getLastBassMidi();
    this.soprano = {
      ...this.makeVoice(nearestMidiForPc(tonicPc + 7, 71, 64, 78), 0.1, 0.085),
      nextBeat: rng.range(0.0, 0.5),
    };
    this.alto = {
      ...this.makeVoice(nearestMidiForPc(tonicPc + 3, 62, 55, 69), 1.8, 0.065),
      nextBeat: rng.range(1.0, 2.5),
    };
    this.tenor = {
      ...this.makeVoice(nearestMidiForPc(tonicPc, 55, 48, 62), 3.6, 0.055),
      nextBeat: rng.range(0.5, 1.5),
    };
    this.bass = {
      ...this.makeVoice(initBass, 0.9, 0.045),
      nextBeat: 0,
    };
  }

  /**
   * Ensures at least `lookaheadBeats` of stateful chords exist on the harmonic timeline.
   */
  private ensureHarmonyAhead(
    targetBeat: number,
    ctx: DevelopmentalRenderContext,
  ): void {
    const infl = ctx.literaryInfluence;
    const effValence = lerp(0.08, ctx.win.valence, infl);
    const effTension = clamp(
      lerp(0.22, ctx.win.tension * 0.92, infl),
      0,
      ctx.maxTensionDissonance,
    );
    const effRichness = clamp(
      ctx.settings.harmonicComplexity * 0.72 + lerp(0.45, ctx.win.harmonicComplexity, infl) * 0.28,
      0,
      1,
    );

    let tailBeat =
      this.chordSpans.length > 0
        ? this.chordSpans[this.chordSpans.length - 1].endBeat
        : this.beatCursor;

    while (tailBeat < targetBeat) {
      const chord = this.harmony.nextChord(
        {
          valence: effValence,
          tension: effTension,
          descriptiveDensity: lerp(0.42, ctx.win.descriptiveDensity, infl),
          sentenceLength: lerp(0.45, ctx.win.sentenceLength, infl),
          settingShift: lerp(0.12, ctx.win.settingShift, infl),
          chapterChanged: ctx.chapterChanged && this.chordSpans.length === 0,
          harmonicRichness: effRichness,
          structuralPredictability: ctx.settings.structuralPredictability,
          musicalNovelty: clamp(
            ctx.settings.musicalNovelty * 0.7 + lerp(0.35, ctx.win.thematicNovelty, infl) * 0.3,
            0,
            1,
          ),
          maxDissonance: ctx.maxTensionDissonance,
          cadenceAvoidance: ctx.cadenceAvoidance,
          literaryInfluence: infl,
          isQuietPass: ctx.settings.silenceAmount > 0.45,
        },
        this.rng,
      );

      this.chordSpans.push({
        chord,
        startBeat: tailBeat,
        endBeat: tailBeat + chord.durationBeats,
      });
      tailBeat += chord.durationBeats;
    }

    // Drop old spans cleanly far behind the playhead
    while (this.chordSpans.length > 8 && this.chordSpans[0].endBeat < this.beatCursor - 12) {
      this.chordSpans.shift();
    }
  }

  private getChordSpanAt(beat: number): ChordSpan {
    for (const span of this.chordSpans) {
      if (beat >= span.startBeat && beat < span.endBeat) return span;
    }
    return this.chordSpans[this.chordSpans.length - 1];
  }

  private maybeTransitionTexture(beat: number, ctx: DevelopmentalRenderContext): void {
    if (beat < this.nextTextureEvalBeat && !ctx.chapterChanged) return;

    const infl = ctx.literaryInfluence;
    const desc = lerp(0.4, ctx.win.descriptiveDensity, infl);
    const dlg = lerp(0.25, ctx.win.dialogueFreq, infl);
    const tension = lerp(0.22, ctx.win.tension, infl);
    const syn = lerp(0.45, ctx.win.syntacticComplexity, infl);
    const poly = ctx.settings.polyphonicRichness;
    const silence = ctx.settings.silenceAmount;

    const scores = TEXTURE_LIST.map((tex) => {
      let w = 1.0;
      if (tex === 'sparse-contemplative') w += silence * 2.2 + desc * 0.9 - tension * 0.5;
      if (tex === 'sustained-chordal') w += desc * 1.8 + (1 - ctx.settings.rhythmicDensity) * 1.1;
      if (tex === 'independent-melodies') w += dlg * 2.1 + poly * 0.9;
      if (tex === 'gentle-counterpoint') w += poly * 1.5 + syn * 1.4 + ctx.settings.rhythmicIndependence * 0.9;
      if (tex === 'rich-polyphonic') w += poly * 1.8 + syn * 1.0 + tension * 0.5 - silence * 1.2;
      if (tex === 'flowing-arpeggios') w += ctx.settings.rhythmicDensity * 1.4 + (1 - tension) * 0.6;
      if (tex === 'irregular-broken') w += ctx.settings.rhythmicDensity * 1.1 + ctx.settings.musicalNovelty * 1.2 + (1 - ctx.settings.structuralPredictability) * 0.9;

      // Penalize recently overused textures so form evolves continuously!
      const overuse = this.motifBank.guard.getTextureOveruse(tex);
      w *= Math.pow(0.42, overuse);
      if (tex === this.currentTexture) w *= 0.35;
      return { tex, w: Math.max(0.08, w) };
    });

    const total = scores.reduce((a, b) => a + b.w, 0);
    let r = this.rng.next() * total;
    let next = scores[0].tex;
    for (const sc of scores) {
      r -= sc.w;
      if (r <= 0) {
        next = sc.tex;
        break;
      }
    }

    this.currentTexture = next;
    this.motifBank.guard.recordTexture(next);
    // Irregular texture durations (14..34 beats) avoid mechanical section restarts
    const span =
      ctx.settings.structuralPredictability > 0.65
        ? 16 + Math.floor(this.rng.next() * 2) * 8
        : 14 + Math.floor(this.rng.next() * 22);
    this.nextTextureEvalBeat = beat + span;
  }

  private getEffectiveBpm(ctx: DevelopmentalRenderContext, activeSpan: ChordSpan | null): number {
    const infl = ctx.literaryInfluence;
    const litDelta =
      (ctx.win.linguisticRhythm * 0.55 + ctx.win.tension * 0.45 - 0.38) *
      ctx.maxBpmDelta *
      infl;
    // Continuous subtle organic rubato (slow breathing wave + slight poise on suspensions)
    const phraseRubato = Math.sin(this.beatCursor * 0.19) * 2.1 + Math.cos(this.beatCursor * 0.073) * 1.1;
    const suspensionPoise = activeSpan?.chord.suspension ? -1.4 : 0;
    const bpm = clamp(
      ctx.settings.tempo + litDelta + phraseRubato + suspensionPoise,
      44,
      112,
    );
    this.lastEffectiveBpm = bpm;
    return bpm;
  }

  private voiceProminence(v: VoiceCursor, beat: number): number {
    return 0.68 + 0.32 * Math.sin(beat * v.prominenceRate + v.prominencePhase);
  }

  private realizeMotifToPitches(
    line: RealizedMotifLine,
    startMidi: number,
    chord: DevelopmentalChord,
    lowMidi: number,
    highMidi: number,
    beatOffsetStart: number,
  ): Array<{ midi: number; durBeats: number; velScale: number }> {
    const pool = buildScalePitchPool(chord.tonicPc, chord.mode, lowMidi, highMidi);
    if (pool.length < 4) return [];

    // Start smoothly near a consonant chord tone (or common tone)
    const anchorTarget = clamp(startMidi, lowMidi + 2, highMidi - 2);
    const chordAnchorPc = this.rng.pick(chord.pcs.slice(0, 3));
    const startPitch = nearestMidiForPc(chordAnchorPc, anchorTarget, lowMidi, highMidi);
    let idx = pool.findIndex((m) => m >= startPitch);
    if (idx === -1) idx = Math.floor(pool.length / 2);
    idx = clamp(idx + line.transposeSteps, 1, pool.length - 2);

    const out: Array<{ midi: number; durBeats: number; velScale: number }> = [];
    let runningBeat = beatOffsetStart;

    for (let i = 0; i < line.intervals.length; i++) {
      const iv = line.intervals[i];
      const dur = line.rhythmBeats[i] ?? 1.5;
      idx = clamp(idx + iv, 0, pool.length - 1);

      let midi = pool[idx];
      const span = this.getChordSpanAt(runningBeat);
      const c = span.chord;

      // On longer accented notes, gently snap 1 scale step if needed to maintain serene consonance
      // while allowing tasteful passing tones, suspensions, and 9th/11th tensions!
      if (dur >= 1.5 && i !== 1) {
        const pc = midi % 12;
        const consonant = c.pcs.includes(pc) || c.extensions.includes(pc);
        if (!consonant && i > 0) {
          // Check neighbor tones for gentle resolution onto chord/extension tone
          const up = idx + 1 < pool.length ? pool[idx + 1] : midi;
          const dn = idx - 1 >= 0 ? pool[idx - 1] : midi;
          if (c.pcs.includes(up % 12) || c.extensions.includes(up % 12)) {
            midi = up;
            idx = Math.min(pool.length - 1, idx + 1);
          } else if (c.pcs.includes(dn % 12) || c.extensions.includes(dn % 12)) {
            midi = dn;
            idx = Math.max(0, idx - 1);
          }
        }
      }

      // Expressive dynamic arch across the motif phrase (peaks softly toward midpoint, tapers on end)
      const frac = line.intervals.length > 1 ? i / (line.intervals.length - 1) : 0.5;
      const arch = 0.8 + 0.24 * Math.sin(frac * Math.PI);
      out.push({ midi, durBeats: dur, velScale: arch * (line.isLongTermRecall ? 1.06 : 1.0) });
      runningBeat += dur;
    }

    return out;
  }

  /**
   * Advances the continuous composition forward by one irregular harmonic span or chunk
   * (typically 3–6 beats), returning audio-clock scheduled piano events and pedal cues.
   */
  renderNextChunk(
    chunkStartTime: number,
    ctx: DevelopmentalRenderContext,
  ): {
    events: DevelopmentalNoteEvent[];
    pedalChanges: Array<{ atTime: number; down: boolean }>;
    chunkDurationSec: number;
    telemetry: DevelopmentalTelemetrySnapshot;
  } {
    const infl = ctx.literaryInfluence;
    const effPoly = ctx.settings.polyphonicRichness;
    const effIndep = ctx.settings.rhythmicIndependence;
    const effMelody = ctx.settings.melodicProminence;
    const effDensity = clamp(
      ctx.settings.rhythmicDensity * 0.7 + lerp(0.42, ctx.win.musicalDensity, infl) * 0.3,
      0.14,
      0.96,
    );
    const effSilence = ctx.settings.silenceAmount;

    this.ensureHarmonyAhead(this.beatCursor + 20, ctx);
    const activeSpan = this.getChordSpanAt(this.beatCursor);
    this.activeChordSpan = activeSpan;

    const chapterChanged =
      this.lastChapterIndex !== -1 && ctx.win.chapterIndex !== this.lastChapterIndex;
    this.lastChapterIndex = ctx.win.chapterIndex;

    this.maybeTransitionTexture(this.beatCursor, { ...ctx, chapterChanged });

    // Chunk boundary follows the natural irregular harmonic rhythm (never locked to 4-bar loops!)
    const chunkStartBeat = this.beatCursor;
    const chunkEndBeat = Math.max(chunkStartBeat + 2, Math.min(activeSpan.endBeat, chunkStartBeat + 6));
    const chunkBeats = chunkEndBeat - chunkStartBeat;

    const bpm = this.getEffectiveBpm(ctx, activeSpan);
    const beatSec = 60 / bpm;

    // Gentle phrase breathing flag (never hard empty bars)
    this.isBreathing =
      this.currentTexture === 'sparse-contemplative' ||
      (effSilence > 0.35 && this.rng.next() < effSilence * 0.45);

    // Base velocity strictly driven by intensity (COMPLETELY decoupled from harmonic/polyphonic complexity!)
    const baseVel = clamp(
      (0.18 + ctx.settings.intensity * 0.38 + (ctx.win.intensity - 0.32) * 0.06 * infl) *
        (this.isBreathing ? 0.84 : 1.0),
      0.12,
      ctx.maxVelocity,
    );

    const events: DevelopmentalNoteEvent[] = [];
    const pedalChanges: Array<{ atTime: number; down: boolean }> = [];

    const toTime = (beat: number, humanJitterSec = 0) =>
      chunkStartTime + Math.max(0, (beat - chunkStartBeat) * beatSec + humanJitterSec);

    const emit = (
      midi: number,
      beat: number,
      durBeats: number,
      vel: number,
      role: DevelopmentalNoteEvent['role'],
      jitterSec = 0,
    ) => {
      events.push({
        midi: clamp(Math.round(midi), 30, 88),
        startTime: toTime(beat, jitterSec),
        duration: Math.max(0.24, durBeats * beatSec),
        velocity: clamp(vel, 0.06, ctx.maxVelocity),
        role,
      });
      this.lastPlayedNotes.push(Math.round(midi));
    };

    // Context-dependent damper half-pedaling aligned cleanly to harmonic arrivals
    if (Math.abs(chunkStartBeat - activeSpan.startBeat) < 0.05) {
      const wantPedal =
        this.currentTexture === 'gentle-counterpoint'
          ? effIndep < 0.78 // lighter pedal on crisp counterpoint so voices stay crystalline!
          : activeSpan.chord.isPassing
            ? false // quick lift through chromatic passing harmony prevents mud!
            : true;
      pedalChanges.push({
        atTime: Math.max(chunkStartTime - 0.014, 0),
        down: wantPedal,
      });
    }

    const chord = activeSpan.chord;
    const tex = this.currentTexture;
    const isDialogue = lerp(0.2, ctx.win.dialogueFreq, infl) > 0.48;

    // ------------------------------------------------------------------
    // VOICE D: EXPRESSIVE BASS (pedal points, stepwise inversions, warm arrivals)
    // ------------------------------------------------------------------
    while (this.bass.nextBeat < chunkEndBeat) {
      const bBeat = Math.max(this.bass.nextBeat, chunkStartBeat);
      const bSpan = this.getChordSpanAt(bBeat);
      const c = bSpan.chord;
      const bProm = this.voiceProminence(this.bass, bBeat);

      // On pedal point: hold deeply resonant bass note softly across multiple chords!
      if (c.pedalPc !== null) {
        const dur = Math.min(bSpan.endBeat - bBeat + 1.2, 5.5);
        emit(c.bassMidi, bBeat, dur, baseVel * 0.78 * bProm, 'bass', 0.004);
        this.bass.lastMidi = c.bassMidi;
        this.bass.nextBeat = bSpan.endBeat;
        continue;
      }

      const bassGap =
        tex === 'sparse-contemplative' || tex === 'sustained-chordal'
          ? bSpan.endBeat - bBeat
          : this.rng.pick(
              effIndep > 0.6 ? [2.5, 3, 4, bSpan.endBeat - bBeat] : [2, 3, 4],
            );
      const hold = Math.max(1.5, bassGap);
      emit(
        c.bassMidi,
        bBeat,
        hold * 1.18,
        baseVel * (0.76 + (bBeat === bSpan.startBeat ? 0.1 : 0)) * bProm,
        'bass',
        this.rng.range(-0.004, 0.008),
      );
      this.bass.lastMidi = c.bassMidi;

      // Occasional expressive bass fifth or chromatic/stepwise passing tone into next chord
      if (
        !this.isBreathing &&
        tex !== 'sparse-contemplative' &&
        bBeat + 2.5 < bSpan.endBeat &&
        effPoly > 0.35
      ) {
        const nextSpan = this.getChordSpanAt(bSpan.endBeat + 0.1);
        const approachMidi =
          nextSpan && nextSpan.chord.bassMidi !== c.bassMidi && Math.abs(nextSpan.chord.bassMidi - c.bassMidi) <= 3
            ? c.bassMidi + Math.sign(nextSpan.chord.bassMidi - c.bassMidi)
            : c.bassMidi + 7 <= 52
              ? c.bassMidi + 7
              : c.bassMidi + 12;
        emit(
          approachMidi,
          bBeat + Math.max(1.8, hold * 0.58),
          Math.max(1.0, hold * 0.55),
          baseVel * 0.48 * bProm,
          'bass',
          this.rng.range(-0.005, 0.007),
        );
      }

      this.bass.nextBeat = bBeat + Math.max(1.5, hold);
    }

    // ------------------------------------------------------------------
    // VOICE A: SUBTLE UPPER MELODIC VOICE (persistent motif development!)
    // ------------------------------------------------------------------
    while (this.soprano.nextBeat < chunkEndBeat) {
      const sBeat = Math.max(this.soprano.nextBeat, chunkStartBeat);
      const sSpan = this.getChordSpanAt(sBeat);
      const sProm = this.voiceProminence(this.soprano, sBeat);

      if (this.soprano.phraseNoteQueue.length === 0) {
        // Gentle breathing pause before launching a new transformed motif phrase
        const breatheBeats =
          tex === 'sparse-contemplative'
            ? this.rng.range(1.5, 3.5)
            : this.rng.range(0.5, 1.5 + effSilence * 1.8);
        if (sBeat - this.soprano.lastEntryBeat > 0.5 && this.rng.next() < 0.38 + effSilence * 0.45) {
          this.soprano.phraseNoteQueue.push({ midi: 0, durBeats: breatheBeats, velScale: 0, isRest: true });
        }

        const line = this.motifBank.developNextPhrase(sBeat, {
          label: ctx.win.topMotifWord || 'theme',
          valence: lerp(0.08, ctx.win.valence, infl),
          tension: lerp(0.22, ctx.win.tension, infl),
          descriptiveDensity: lerp(0.42, ctx.win.descriptiveDensity, infl),
          syntacticComplexity: lerp(0.45, ctx.win.syntacticComplexity, infl),
          characterRecurrence: lerp(0.22, ctx.win.characterRecurrence, infl),
          thematicDevelopment: ctx.settings.thematicDevelopment,
          musicalNovelty: ctx.settings.musicalNovelty,
          chapterChanged,
          rng: this.rng,
        });
        this.lastMotifLine = line;
        this.soprano.lastEntryBeat = sBeat;

        // Expressive delayed entry offset decoupled from downbeats when rhythmicIndependence is high
        const realized = this.realizeMotifToPitches(
          line,
          this.soprano.lastMidi,
          sSpan.chord,
          64,
          82,
          sBeat + (effIndep > 0.45 ? this.rng.pick([0, 0.5, 0.75, 1.0]) : 0),
        );
        for (const n of realized) {
          this.soprano.phraseNoteQueue.push(n);
        }
      }

      const nextNote = this.soprano.phraseNoteQueue.shift();
      if (!nextNote) break;

      if (nextNote.isRest) {
        this.soprano.nextBeat = sBeat + nextNote.durBeats;
        continue;
      }

      if (effMelody > 0.05) {
        // Legato expressive overlap within phrase (1.18x duration)
        const dur = nextNote.durBeats * (1.16 + ctx.win.sentenceLength * 0.2 * infl);
        const vel =
          baseVel *
          (0.68 + effMelody * 0.46) *
          nextNote.velScale *
          sProm *
          this.rng.range(0.93, 1.06);
        emit(nextNote.midi, sBeat, dur, vel, 'melody', this.rng.range(-0.008, 0.011));
        this.soprano.lastMidi = nextNote.midi;

        // Subtle delayed suspension resolution in upper voice when harmony calls for it
        if (sSpan.chord.suspension && Math.abs(sBeat - sSpan.startBeat) < 1.0) {
          const susMidi = nearestMidiForPc(sSpan.chord.suspension.suspendedPc, nextNote.midi, 64, 81);
          const resMidi = nearestMidiForPc(sSpan.chord.suspension.resolutionPc, susMidi - 1, 63, 80);
          emit(susMidi, sBeat + 0.02, 1.4, vel * 0.72, 'melody', 0.008);
          emit(resMidi, sBeat + 1.45, 1.8, vel * 0.58, 'melody', 0.005);
        }

        // Occasional tender octave harmonic during high melodic prominence / long-term recall
        if (
          this.lastMotifLine?.isLongTermRecall &&
          effMelody > 0.48 &&
          nextNote.durBeats >= 1.75 &&
          nextNote.midi <= 73 &&
          this.rng.next() < 0.35
        ) {
          emit(nextNote.midi + 12, sBeat + 0.012, dur * 0.9, vel * 0.38, 'shimmer', 0.004);
        }
      }

      this.soprano.nextBeat = sBeat + Math.max(0.5, nextNote.durBeats);
    }

    // ------------------------------------------------------------------
    // VOICE B: ALTO (independent upper-inner counterpoint / dialogue / irregular wave)
    // ------------------------------------------------------------------
    if (effPoly > 0.25) {
      while (this.alto.nextBeat < chunkEndBeat) {
        const aBeat = Math.max(this.alto.nextBeat, chunkStartBeat);
        const aSpan = this.getChordSpanAt(aBeat);
        const c = aSpan.chord;
        const aProm = this.voiceProminence(this.alto, aBeat);

        if (tex === 'flowing-arpeggios' || tex === 'irregular-broken') {
          // Asymmetric, evolving broken figures — never repeats identical cell back-to-back!
          const cellChoices = IRREGULAR_BROKEN_CELLS.map((_, i) => i).filter(
            (i) => i !== this.recentArpCellIdx,
          );
          const cellIdx = this.rng.pick(cellChoices);
          this.recentArpCellIdx = cellIdx;
          const cell = IRREGULAR_BROKEN_CELLS[cellIdx];
          const stepBeats = effDensity > 0.55 ? 0.5 : 0.75;
          const pool = c.voicing.length >= 3 ? c.voicing : [55, 60, 64, 67];

          let cursor = aBeat + (effIndep > 0.55 ? this.rng.pick([0, 0.25, 0.5]) : 0);
          for (let i = 0; i < cell.length && cursor < chunkEndBeat + 0.1; i++) {
            const m = pool[cell[i] % pool.length];
            const wave = 0.7 + 0.28 * Math.sin(((i + 0.5) / cell.length) * Math.PI);
            emit(
              m,
              cursor,
              stepBeats * 2.15,
              baseVel * 0.56 * wave * aProm,
              'inner',
              this.rng.range(-0.006, 0.008),
            );
            this.alto.lastMidi = m;
            cursor += stepBeats;
          }
          this.alto.nextBeat = Math.max(aBeat + stepBeats * 2, cursor);
        } else if (tex === 'sustained-chordal') {
          // Lush staggered felt chord tones (never slammed simultaneously!)
          const upper = c.voicing.slice(Math.min(1, c.voicing.length - 1));
          upper.forEach((m, idx) => {
            emit(
              m,
              aBeat + idx * 0.055,
              (aSpan.endBeat - aBeat) * 1.05,
              baseVel * (0.48 - idx * 0.03) * aProm,
              'inner',
              idx * 0.006,
            );
          });
          this.alto.nextBeat = Math.max(aBeat + 2.5, aSpan.endBeat);
        } else if (tex === 'sparse-contemplative') {
          // Single singing harmonic interval / suspended color note
          const pc = c.extensions.length > 0 ? c.extensions[0] : c.pcs[1] ?? c.rootPc;
          const m = nearestMidiForPc(pc, this.alto.lastMidi, 55, 69);
          emit(m, aBeat + 0.25, 2.8, baseVel * 0.44 * aProm, 'counter', 0.008);
          this.alto.lastMidi = m;
          this.alto.nextBeat = aBeat + this.rng.range(2.5, 4.5);
        } else {
          // Gentle counterpoint / independent melodies / rich polyphonic:
          // Real imitative or contrary-motion alto melody answering the soprano!
          if (this.alto.phraseNoteQueue.length === 0) {
            const imitate = (isDialogue || tex === 'gentle-counterpoint') && this.lastMotifLine && this.rng.next() < 0.65;
            if (imitate && this.lastMotifLine) {
              const canonLine: RealizedMotifLine = {
                ...this.lastMotifLine,
                transform: 'contrapuntal',
                intervals: this.lastMotifLine.intervals.map((iv) => (this.rng.next() < 0.5 ? -iv : iv)),
                rhythmBeats: this.lastMotifLine.rhythmBeats.map((b) => clamp(b * 1.08, 0.75, 2.75)),
                transposeSteps: -2,
              };
              const notes = this.realizeMotifToPitches(
                canonLine,
                this.soprano.lastMidi > 72 ? 59 : 64,
                c,
                55,
                69,
                aBeat,
              );
              this.alto.phraseNoteQueue.push(...notes.slice(0, 4));
            } else {
              // Stepwise lyrical inner voice moving in gentle contrary motion to soprano
              const pool = buildScalePitchPool(c.tonicPc, c.mode, 55, 69);
              let idx = pool.findIndex((m) => m >= this.alto.lastMidi);
              if (idx === -1) idx = Math.floor(pool.length / 2);
              const dir = this.soprano.lastMidi > 71 ? -1 : 1;
              const len = this.rng.pick([2, 3, 4]);
              for (let k = 0; k < len; k++) {
                idx = clamp(idx + (k % 2 === 0 ? dir : -dir * 0), 0, pool.length - 1);
                this.alto.phraseNoteQueue.push({
                  midi: pool[idx],
                  durBeats: this.rng.pick([1.0, 1.25, 1.5, 2.0]),
                  velScale: 0.9 - k * 0.05,
                });
              }
            }
          }

          const note = this.alto.phraseNoteQueue.shift();
          if (!note) break;
          emit(
            note.midi,
            aBeat,
            note.durBeats * 1.2,
            baseVel * (0.48 + effPoly * 0.16) * note.velScale * aProm,
            'counter',
            this.rng.range(-0.008, 0.01),
          );
          this.alto.lastMidi = note.midi;
          this.alto.nextBeat = aBeat + Math.max(0.75, note.durBeats);
        }
      }
    } else {
      this.alto.nextBeat = chunkEndBeat;
    }

    // ------------------------------------------------------------------
    // VOICE C: TENOR (warm lower-inner counterweight, ties & imitative echoes)
    // ------------------------------------------------------------------
    const tenorActive =
      effPoly > 0.5 && tex !== 'sparse-contemplative';

    if (tenorActive) {
      while (this.tenor.nextBeat < chunkEndBeat) {
        const tBeat = Math.max(this.tenor.nextBeat, chunkStartBeat);
        const tSpan = this.getChordSpanAt(tBeat);
        const c = tSpan.chord;
        const tProm = this.voiceProminence(this.tenor, tBeat);

        // Favor common tones held smoothly across harmonic changes for Brahms/Glass warmth!
        const fifthOrThird = c.pcs[1] ?? c.rootPc;
        const target = clamp((this.alto.lastMidi + this.bass.lastMidi) * 0.5, 49, 62);
        const m = nearestMidiForPc(fifthOrThird, target, 48, 63);
        const hold =
          tex === 'rich-polyphonic' || tex === 'gentle-counterpoint'
            ? this.rng.pick([1.5, 2.0, 2.5, 3.0])
            : this.rng.pick([2.5, 3.5, 4.0]);

        emit(
          m,
          tBeat + (effIndep > 0.5 ? 0.25 : 0),
          hold * 1.15,
          baseVel * (0.42 + effPoly * 0.14) * tProm,
          'inner',
          this.rng.range(-0.005, 0.009),
        );
        this.tenor.lastMidi = m;
        this.tenor.nextBeat = tBeat + hold;
      }
    } else {
      this.tenor.nextBeat = chunkEndBeat;
    }

    this.beatCursor = chunkEndBeat;
    this.lastPlayedNotes = Array.from(new Set(this.lastPlayedNotes.slice(-16)));

    return {
      events,
      pedalChanges,
      chunkDurationSec: chunkBeats * beatSec,
      telemetry: {
        keyName: formatKeyName(chord.tonicPc, chord.mode),
        chordSymbol: chord.symbol,
        bpm: Math.round(bpm),
        activeTexture: tex,
        activeTextureLabel: TEXTURE_LABELS[tex],
        activeMotifLabel: this.lastMotifLine
          ? `${this.lastMotifLine.label} (${this.lastMotifLine.transform}${this.lastMotifLine.isLongTermRecall ? ' · recall' : ''})`
          : 'Opening theme',
        motifBankSize: this.motifBank.getMotifCount(),
        repetitionIndex: clamp(
          this.motifBank.guard.getRollingRepetitionIndex() * 0.55 +
            this.harmony.getProgressionRepetitionScore() * 0.45,
          0,
          1,
        ),
        isBreathing: this.isBreathing,
        lastNotes: this.lastPlayedNotes.slice(-10),
      },
    };
  }
}
