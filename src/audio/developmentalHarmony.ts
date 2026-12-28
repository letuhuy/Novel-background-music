import {
  isMinorMode,
  MODE_INTERVALS,
  NOTE_NAMES,
  SeededRandom,
  type ModeName,
} from './musicTheory.ts';

export type HarmonicFunctionRole =
  | 'tonic'
  | 'predominant'
  | 'dominant'
  | 'mediant'
  | 'borrowed'
  | 'secondary-dom'
  | 'chromatic-passing'
  | 'pedal-upper';

export type HarmonicEventTag =
  | 'diatonic'
  | 'modal-interchange'
  | 'secondary-dominant'
  | 'chromatic-passing'
  | 'suspension'
  | 'pedal-point'
  | 'common-tone-mod';

export interface DevelopmentalChord {
  symbol: string;
  rootPc: number; // 0..11
  bassPc: number; // 0..11
  bassMidi: number; // 33..52 (smoothly voice-led or pedal point)
  degree: number; // 0..6 diatonic reference
  role: HarmonicFunctionRole;
  tag: HarmonicEventTag;
  pcs: number[]; // core chord pitch classes (3..5)
  extensions: number[]; // 9th/11th/13th color pitch classes
  voicing: number[]; // open, smoothly voice-led MIDI pitches (48..76)
  tensionLevel: number; // 0..1
  /** If true, soprano/inner voice holds a suspended tone that resolves down by step mid-chord */
  suspension?: {
    suspendedPc: number;
    resolutionPc: number;
    resolveAtFraction: number; // 0.45..0.68 of chord duration
  };
  /** Natural irregular chord duration in beats (2..8 beats) */
  durationBeats: number;
  /** Whether a subtle chromatic passing chord precedes the next change */
  isPassing: boolean;
  /** Active pedal bass pitch class if pedal point is engaged */
  pedalPc: number | null;
  /** Harmonic fingerprint token for repetition avoidance */
  fingerprint: string;
  /** Tonal center & mode at this chord */
  tonicPc: number;
  mode: ModeName;
}

export interface HarmonyContextInput {
  valence: number; // -1..1
  tension: number; // 0..1
  descriptiveDensity: number; // 0..1
  sentenceLength: number; // 0..1
  settingShift: number; // 0..1
  chapterChanged: boolean;
  harmonicRichness: number; // 0..1
  structuralPredictability: number; // 0..1 (low = variable asymmetric)
  musicalNovelty: number; // 0..1
  maxDissonance: number; // hard ceiling from listening mode
  cadenceAvoidance: number; // 0..1
  literaryInfluence: number; // 0..1
  isQuietPass: boolean; // from silenceAmount / breathing
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function pcMod(n: number): number {
  return ((n % 12) + 12) % 12;
}

function intervalDist(a: number, b: number): number {
  const d = Math.abs(pcMod(a) - pcMod(b));
  return Math.min(d, 12 - d);
}

/**
 * Stateful, non-looping harmonic engine for Developmental Minimalism.
 *
 * Capabilities:
 *  - Extended 7th / 9th / 11th / 6-9 chords & delayed suspensions
 *  - Modal interchange (borrowed minor/major color)
 *  - Secondary dominants in smooth inversions
 *  - Chromatic passing harmonies across whole-step bass gaps
 *  - Sustained tonic/dominant pedal points
 *  - Independent minimal-motion bass inversions
 *  - Common-tone modulation across related & chromatic-mediant keys
 *  - Multi-length harmonic progression fingerprint avoidance
 */
export class DevelopmentalHarmonyEngine {
  private tonicPc: number;
  private baseMode: ModeName;
  private mode: ModeName;
  private degree = 0;
  private prevVoicing: number[] = [50, 57, 62, 65];
  private prevBassMidi = 38;
  private prevRootPc = 2;
  private prevPcs: number[] = [2, 5, 9];
  private chordIndex = 0;

  // Variable-length sequence planning (lengths 3, 5, 6, 7, 9, 10, 11 — never rigid 8-bar loops!)
  private plannedQueue: Array<{
    degree: number;
    tag: HarmonicEventTag;
    role: HarmonicFunctionRole;
    customRootPc?: number;
    customPcs?: number[];
    customQuality?: string;
    preferBassPc?: number;
    durationBias?: number;
    isPassing?: boolean;
  }> = [];

  // Pedal point state
  private pedalRemaining = 0;
  private pedalPc: number | null = null;
  private pedalBassMidi = 38;

  // Pending delayed resolution target (e.g. secondary dominant -> target degree!)
  private lastModMeasure = -16;
  private lastPedalEnd = -8;

  // Harmonic memory for intelligent repetition avoidance
  private recentFingerprints: string[] = [];
  private recentBigrams = new Map<string, number>();
  private recentTrigrams = new Map<string, number>();
  private recentFourgrams = new Map<string, number>();
  private recentModalColors: number[] = [];

  constructor(tonicPc: number, mode: ModeName) {
    this.tonicPc = pcMod(tonicPc);
    this.baseMode = mode;
    this.mode = mode === 'lydian' || mode === 'mixolydian' ? 'major' : mode;
    this.prevRootPc = this.tonicPc;
    this.prevBassMidi = this.chooseInitialBass(this.tonicPc);
  }

  reset(tonicPc: number, mode: ModeName): void {
    this.tonicPc = pcMod(tonicPc);
    this.baseMode = mode;
    this.mode = mode === 'lydian' || mode === 'mixolydian' ? 'major' : mode;
    this.degree = 0;
    this.prevRootPc = this.tonicPc;
    this.prevBassMidi = this.chooseInitialBass(this.tonicPc);
    this.prevPcs = this.diatonicTriad(this.tonicPc, this.mode, 0).pcs;
    this.prevVoicing = this.voiceLead(this.prevPcs, [], 60);
    this.plannedQueue = [];
    this.pedalRemaining = 0;
    this.pedalPc = null;
    this.chordIndex = 0;
    this.lastModMeasure = -16;
    this.lastPedalEnd = -8;
    this.recentFingerprints = [];
    this.recentBigrams.clear();
    this.recentTrigrams.clear();
    this.recentFourgrams.clear();
    this.recentModalColors = [];
  }

  getTonicPc(): number {
    return this.tonicPc;
  }

  getMode(): ModeName {
    return this.mode;
  }

  getCurrentDegree(): number {
    return this.degree;
  }

  getLastBassMidi(): number {
    return this.prevBassMidi;
  }

  getProgressionRepetitionScore(): number {
    if (this.recentFingerprints.length < 6) return 0;
    const recent = this.recentFingerprints.slice(-16);
    const seen = new Set<string>();
    let dup = 0;
    for (let i = 0; i <= recent.length - 3; i++) {
      const tri = `${recent[i]}>${recent[i + 1]}>${recent[i + 2]}`;
      if (seen.has(tri)) dup++;
      else seen.add(tri);
    }
    return clamp(dup / Math.max(1, recent.length - 4), 0, 1);
  }

  private chooseInitialBass(pc: number): number {
    let m = 36 + pcMod(pc);
    while (m < 34) m += 12;
    while (m > 46) m -= 12;
    return m;
  }

  private diatonicTriad(
    tonicPc: number,
    mode: ModeName,
    degree: number,
  ): { rootPc: number; pcs: number[]; isMinor: boolean; isDim: boolean; seventhPc: number; ninthPc: number; eleventhPc: number } {
    const scale = MODE_INTERVALS[mode];
    const deg = ((degree % 7) + 7) % 7;
    const at = (off: number) => pcMod(tonicPc + scale[(deg + off) % 7]);

    let r = at(0);
    let third = at(2);
    let fifth = at(4);

    // Avoid raw harsh diminished chords on primary functional degrees inside serene modes
    if (mode === 'lydian' && deg === 3) {
      r = pcMod(tonicPc + 5);
      third = pcMod(r + 4);
      fifth = pcMod(r + 7);
    } else if (mode === 'mixolydian' && deg === 2) {
      third = pcMod(r + 3);
      fifth = pcMod(r + 7);
    } else if (mode === 'dorian' && deg === 5) {
      r = pcMod(tonicPc + 8);
      third = pcMod(r + 4);
      fifth = pcMod(r + 7);
    }

    const thirdInt = pcMod(third - r);
    const fifthInt = pcMod(fifth - r);
    return {
      rootPc: r,
      pcs: [r, third, fifth],
      isMinor: thirdInt === 3,
      isDim: fifthInt === 6,
      seventhPc: at(6),
      ninthPc: at(1),
      eleventhPc: at(3),
    };
  }

  private voiceLead(pcs: number[], prev: number[], targetCenter: number): number[] {
    const unique = Array.from(new Set(pcs.map(pcMod))).slice(0, 5);
    if (unique.length === 0) return [60, 64, 67];

    const avg = prev.length > 0 ? prev.reduce((a, b) => a + b, 0) / prev.length : targetCenter;
    const center = clamp(avg * 0.6 + targetCenter * 0.4, 54, 68);
    const out: number[] = [];

    for (let i = 0; i < unique.length; i++) {
      const pc = unique[i];
      const ref = prev[i] !== undefined ? prev[i] : center + (i - 1.5) * 4.5;
      let best = 60 + pc;
      let bestDist = 999;
      for (let oct = 3; oct <= 6; oct++) {
        const cand = oct * 12 + pc;
        if (cand < 48 || cand > 76) continue;
        const d = Math.abs(cand - ref);
        if (d < bestDist) {
          bestDist = d;
          best = cand;
        }
      }
      out.push(best);
    }

    out.sort((a, b) => a - b);
    // Keep lower register clear (avoid muddy close clusters below middle C)
    for (let i = 1; i < out.length; i++) {
      const minGap = out[i - 1] < 57 ? 4 : 2;
      if (out[i] - out[i - 1] < minGap) {
        if (out[i] + 12 <= 79) out[i] += 12;
      }
    }
    out.sort((a, b) => a - b);
    return out;
  }

  private chooseBassMidiSmooth(candidatesPcs: number[], forcePc?: number): { bassPc: number; bassMidi: number } {
    if (forcePc !== undefined) {
      let best = this.prevBassMidi;
      let bestDist = 999;
      for (let oct = 2; oct <= 4; oct++) {
        const cand = oct * 12 + pcMod(forcePc);
        if (cand < 33 || cand > 51) continue;
        const d = Math.abs(cand - this.prevBassMidi);
        if (d < bestDist) {
          bestDist = d;
          best = cand;
        }
      }
      return { bassPc: pcMod(forcePc), bassMidi: best };
    }

    let bestPc = candidatesPcs[0] ?? this.tonicPc;
    let bestMidi = this.prevBassMidi;
    let bestScore = -999;

    candidatesPcs.forEach((pc, idx) => {
      for (let oct = 2; oct <= 4; oct++) {
        const cand = oct * 12 + pcMod(pc);
        if (cand < 33 || cand > 50) continue;
        const dist = Math.abs(cand - this.prevBassMidi);
        // Strongly reward stepwise singing bass motion (1-3 semitones) and occasional smooth 4th/5th
        let score = 0;
        if (dist === 1 || dist === 2) score += 4.2;
        else if (dist === 3 || dist === 4) score += 2.6;
        else if (dist === 5 || dist === 7) score += 1.6;
        else if (dist === 0) score -= 0.8; // gently prefer bass motion unless pedal is active
        else score -= dist * 0.45;

        // Slight grounding favor for root & first inversion over 2nd inversion
        score += idx === 0 ? 1.15 : idx === 1 ? 0.85 : 0.2;
        // Favor warm resonant cello range (36..47)
        if (cand >= 36 && cand <= 47) score += 0.9;
        // Discourage landing on harsh dissonant extensions in the bass
        if (idx >= 3) score -= 1.4;

        if (score > bestScore) {
          bestScore = score;
          bestPc = pcMod(pc);
          bestMidi = cand;
        }
      }
    });

    return { bassPc: bestPc, bassMidi: bestMidi };
  }

  private getDegreeRole(deg: number): HarmonicFunctionRole {
    const d = ((deg % 7) + 7) % 7;
    if (d === 0) return 'tonic';
    if (d === 5 || d === 2) return 'mediant';
    if (d === 3 || d === 1) return 'predominant';
    return 'dominant';
  }

  private recordFingerprint(fp: string): void {
    this.recentFingerprints.push(fp);
    if (this.recentFingerprints.length > 48) this.recentFingerprints.shift();
    const len = this.recentFingerprints.length;
    if (len >= 2) {
      const k2 = `${this.recentFingerprints[len - 2]}>${fp}`;
      this.recentBigrams.set(k2, (this.recentBigrams.get(k2) ?? 0) + 1);
    }
    if (len >= 3) {
      const k3 = `${this.recentFingerprints[len - 3]}>${this.recentFingerprints[len - 2]}>${fp}`;
      this.recentTrigrams.set(k3, (this.recentTrigrams.get(k3) ?? 0) + 1);
    }
    if (len >= 4) {
      const k4 = `${this.recentFingerprints[len - 4]}>${this.recentFingerprints[len - 3]}>${this.recentFingerprints[len - 2]}>${fp}`;
      this.recentFourgrams.set(k4, (this.recentFourgrams.get(k4) ?? 0) + 1);
    }
  }

  private fingerprintPenalty(fp: string): number {
    const len = this.recentFingerprints.length;
    let pen = 0;
    const recentTail = this.recentFingerprints.slice(-6);
    if (recentTail.includes(fp)) pen += 1.4 * recentTail.filter((x) => x === fp).length;
    if (len >= 1) {
      const k2 = `${this.recentFingerprints[len - 1]}>${fp}`;
      pen += (this.recentBigrams.get(k2) ?? 0) * 1.1;
    }
    if (len >= 2) {
      const k3 = `${this.recentFingerprints[len - 2]}>${this.recentFingerprints[len - 1]}>${fp}`;
      pen += (this.recentTrigrams.get(k3) ?? 0) * 2.4;
    }
    if (len >= 3) {
      const k4 = `${this.recentFingerprints[len - 3]}>${this.recentFingerprints[len - 2]}>${this.recentFingerprints[len - 1]}>${fp}`;
      pen += (this.recentFourgrams.get(k4) ?? 0) * 3.5;
    }
    return pen;
  }

  /**
   * Attempts a graceful common-tone modulation to a related or chromatic-mediant key
   * that preserves 1–2 exact pitch classes from the previous chord!
   */
  private tryCommonToneModulation(
    ctx: HarmonyContextInput,
    rng: SeededRandom,
  ): { didModulate: boolean; pivotQuality?: string; pivotPcs?: number[]; pivotRootPc?: number } {
    const minInterval = ctx.structuralPredictability > 0.65 ? 24 : 14;
    const sinceMod = this.chordIndex - this.lastModMeasure;
    if (sinceMod < minInterval) return { didModulate: false };

    const triggerProb =
      (ctx.chapterChanged ? 0.82 : 0) +
      ctx.settingShift * 0.35 * ctx.literaryInfluence +
      ctx.musicalNovelty * 0.14;
    if (rng.next() > clamp(triggerProb, 0.08, 0.9)) return { didModulate: false };

    // Musical candidate keys: dominant (+7), subdominant (+5), relative (±3), chromatic mediant (±4)
    const minorNow = isMinorMode(this.mode);
    const candidates: Array<{ shift: number; mode: ModeName; weight: number }> = minorNow
      ? [
          { shift: 3, mode: 'major', weight: 1.5 }, // relative major
          { shift: 5, mode: 'aeolian', weight: 1.2 }, // subdominant minor
          { shift: 7, mode: 'aeolian', weight: 1.1 }, // dominant minor
          { shift: 8, mode: 'major', weight: 0.95 }, // bVI luminous shift (Brahms / Richter!)
          { shift: 4, mode: 'aeolian', weight: ctx.harmonicRichness > 0.55 ? 0.8 : 0.2 }, // chromatic mediant
        ]
      : [
          { shift: 9, mode: 'aeolian', weight: 1.5 }, // relative minor
          { shift: 7, mode: 'major', weight: 1.2 }, // dominant
          { shift: 5, mode: 'major', weight: 1.25 }, // subdominant
          { shift: 4, mode: 'major', weight: ctx.harmonicRichness > 0.55 ? 0.85 : 0.18 }, // radiant major-3rd mediant
          { shift: 8, mode: 'major', weight: ctx.harmonicRichness > 0.5 ? 0.75 : 0.18 }, // bVI warm filmic turn
        ];

    // Prefer targets whose tonic chord shares at least 1 common tone with prevPcs!
    const valid = candidates.map((c) => {
      const nextTonic = pcMod(this.tonicPc + c.shift);
      const nextTriad = this.diatonicTriad(nextTonic, c.mode, 0);
      const shared = nextTriad.pcs.filter((p) => this.prevPcs.includes(p)).length;
      const valBias =
        ctx.valence > 0.18 && !isMinorMode(c.mode)
          ? 1.35
          : ctx.valence < -0.12 && isMinorMode(c.mode)
            ? 1.35
            : 1.0;
      return { ...c, nextTonic, nextTriad, score: c.weight * valBias * (1 + shared * 0.9) };
    });

    const total = valid.reduce((a, b) => a + b.score, 0);
    let r = rng.next() * total;
    let chosen = valid[0];
    for (const v of valid) {
      r -= v.score;
      if (r <= 0) {
        chosen = v;
        break;
      }
    }

    this.tonicPc = chosen.nextTonic;
    this.baseMode = chosen.mode;
    this.mode = chosen.mode;
    this.degree = 0;
    this.lastModMeasure = this.chordIndex;

    return {
      didModulate: true,
      pivotRootPc: chosen.nextTonic,
      pivotPcs: [
        ...chosen.nextTriad.pcs,
        chosen.nextTriad.isMinor ? chosen.nextTriad.seventhPc : chosen.nextTriad.ninthPc,
      ],
      pivotQuality: chosen.nextTriad.isMinor ? 'm(add9)' : 'maj7',
    };
  }

  /**
   * Builds a fresh variable-length harmonic sub-phrase (3, 5, 6, 7, or 9 chords)
   * with optional secondary dominant, modal interchange, and chromatic passing chord.
   */
  private queueNewSequence(ctx: HarmonyContextInput, rng: SeededRandom): void {
    // Low structuralPredictability favors asymmetric lengths (3, 5, 7, 9); high favors 4/6
    const asymmetric = [3, 5, 6, 7, 5, 9];
    const regular = [4, 6, 4, 8];
    const targetLen =
      rng.next() > ctx.structuralPredictability ? rng.pick(asymmetric) : rng.pick(regular);

    const minor = isMinorMode(this.mode);
    const transitions: Record<number, number[]> = {
      0: [5, 3, 2, 1, 6, 4],
      1: [4, 6, 3, 5, 2],
      2: [5, 3, 1, 6, 0],
      3: [4, 1, 6, 0, 5, 2],
      4: [5, 0, 3, 2, 1],
      5: [3, 1, 2, 4, 6, 0],
      6: [2, 5, 0, 3, 4],
    };

    let cursorDeg = this.degree;
    const seq: typeof this.plannedQueue = [];

    for (let i = 0; i < targetLen; i++) {
      const candidates = transitions[cursorDeg] ?? [5, 3, 0];
      // Evaluate each candidate against harmonic memory & listening context
      let bestDeg = candidates[0];
      let bestScore = -999;

      for (const deg of candidates) {
        const fp = `${this.tonicPc}:${this.mode}:${deg}:d`;
        let score = 3.2 - this.fingerprintPenalty(fp) * (0.45 + ctx.musicalNovelty * 0.75);

        // Gently avoid premature full tonic cadence during deep focus
        if (deg === 0 && cursorDeg === 4) {
          score -= ctx.cadenceAvoidance * 1.4;
        }
        // Favor resolution gently at the end of a sequence when tension drops
        if (i === targetLen - 1 && ctx.tension < 0.35 && (deg === 0 || deg === 5)) {
          score += 1.25;
        }
        // Subtle literary valence & tension pull
        if (ctx.valence > 0.15 && (deg === 3 || deg === 0 || deg === 4)) score += 0.55;
        if (ctx.valence < -0.1 && (deg === 5 || deg === 1 || deg === 2)) score += 0.65;
        if (ctx.tension > 0.45 && (deg === 1 || deg === 4 || deg === 6)) score += 0.5;
        // Avoid repeating same degree back-to-back in planned seq
        if (seq.length > 0 && seq[seq.length - 1].degree === deg) score -= 2.2;
        score += rng.range(-0.45, 0.45);

        if (score > bestScore) {
          bestScore = score;
          bestDeg = deg;
        }
      }

      // Check opportunities for harmonic sophistication (strictly gated by harmonicRichness & maxDissonance)
      const canColor =
        ctx.harmonicRichness > 0.38 &&
        seq.length > 0 &&
        i < targetLen - 1 &&
        this.pedalRemaining <= 0;

      // 1. Secondary dominant leading smoothly into vi, IV, ii, or V
      const wantsSecDom =
        canColor &&
        ctx.harmonicRichness > 0.5 &&
        ctx.maxDissonance > 0.32 &&
        [5, 3, 1, 4].includes(bestDeg) &&
        rng.next() < 0.16 + ctx.tension * 0.16 * ctx.harmonicRichness;

      if (wantsSecDom) {
        const targetTriad = this.diatonicTriad(this.tonicPc, this.mode, bestDeg);
        const domRoot = pcMod(targetTriad.rootPc + 7);
        const domThird = pcMod(domRoot + 4);
        const domFifth = pcMod(domRoot + 7);
        const domSeventh = pcMod(domRoot + 10);
        // Use warm first inversion (3rd in bass) often for buttery classical voice-leading!
        seq.push({
          degree: bestDeg,
          tag: 'secondary-dominant',
          role: 'secondary-dom',
          customRootPc: domRoot,
          customPcs: [domRoot, domThird, domFifth, domSeventh],
          customQuality: '7',
          preferBassPc: rng.next() < 0.62 ? domThird : domRoot,
          durationBias: 0.72,
        });
      }

      // 2. Modal interchange (borrowed chord color)
      const wantsBorrow =
        canColor &&
        !wantsSecDom &&
        ctx.harmonicRichness > 0.45 &&
        rng.next() < 0.14 + ctx.harmonicRichness * 0.14;

      if (wantsBorrow) {
        if (!minor && (bestDeg === 3 || bestDeg === 5 || bestDeg === 6)) {
          // Borrow iv(add9), bVI(maj7), or bVII from parallel minor
          const pick = rng.pick(['iv', 'bVI', 'bVII'] as const);
          if (pick === 'iv') {
            const r = pcMod(this.tonicPc + 5);
            seq.push({
              degree: 3,
              tag: 'modal-interchange',
              role: 'borrowed',
              customRootPc: r,
              customPcs: [r, pcMod(r + 3), pcMod(r + 7), pcMod(r + 2)],
              customQuality: 'm(add9)',
              durationBias: 1.0,
            });
            cursorDeg = 3;
            continue;
          } else if (pick === 'bVI') {
            const r = pcMod(this.tonicPc + 8);
            seq.push({
              degree: 5,
              tag: 'modal-interchange',
              role: 'borrowed',
              customRootPc: r,
              customPcs: [r, pcMod(r + 4), pcMod(r + 7), pcMod(r + 11)],
              customQuality: 'maj7',
              durationBias: 1.15,
            });
            cursorDeg = 5;
            continue;
          } else {
            const r = pcMod(this.tonicPc + 10);
            seq.push({
              degree: 6,
              tag: 'modal-interchange',
              role: 'borrowed',
              customRootPc: r,
              customPcs: [r, pcMod(r + 4), pcMod(r + 7), pcMod(r + 2)],
              customQuality: 'add9',
              durationBias: 1.0,
            });
            cursorDeg = 6;
            continue;
          }
        } else if (minor && (bestDeg === 3 || bestDeg === 1)) {
          // Borrow Dorian major IV or serene Picardy tonic / gentle Neapolitan bII (rare)
          if (bestDeg === 3) {
            const r = pcMod(this.tonicPc + 5);
            seq.push({
              degree: 3,
              tag: 'modal-interchange',
              role: 'borrowed',
              customRootPc: r,
              customPcs: [r, pcMod(r + 4), pcMod(r + 7), pcMod(r + 2)],
              customQuality: 'add9',
              durationBias: 1.05,
            });
            cursorDeg = 3;
            continue;
          } else if (ctx.tension > 0.5 && ctx.maxDissonance > 0.48 && rng.next() < 0.42) {
            // Soft Neapolitan bIImaj7 in first inversion (devastatingly poignant, never harsh!)
            const r = pcMod(this.tonicPc + 1);
            seq.push({
              degree: 1,
              tag: 'modal-interchange',
              role: 'borrowed',
              customRootPc: r,
              customPcs: [r, pcMod(r + 4), pcMod(r + 7), pcMod(r + 11)],
              customQuality: 'maj7',
              preferBassPc: pcMod(r + 4),
              durationBias: 0.9,
            });
            cursorDeg = 1;
            continue;
          }
        }
      }

      // 3. Chromatic passing harmony bridging a whole step between previous chord root and target root
      if (canColor && !wantsSecDom && !wantsBorrow && ctx.harmonicRichness > 0.62 && ctx.maxDissonance > 0.42) {
        const prevRoot =
          seq.length > 0 && seq[seq.length - 1].customRootPc !== undefined
            ? seq[seq.length - 1].customRootPc!
            : this.diatonicTriad(this.tonicPc, this.mode, cursorDeg).rootPc;
        const nextRoot = this.diatonicTriad(this.tonicPc, this.mode, bestDeg).rootPc;
        const diff = pcMod(nextRoot - prevRoot);
        if ((diff === 2 || diff === 10) && rng.next() < 0.22 * ctx.harmonicRichness) {
          const passRoot = pcMod(prevRoot + (diff === 2 ? 1 : -1));
          // Soft half-diminished/dim7 color voice-led straight into target root!
          seq.push({
            degree: bestDeg,
            tag: 'chromatic-passing',
            role: 'chromatic-passing',
            customRootPc: passRoot,
            customPcs: [passRoot, pcMod(passRoot + 3), pcMod(passRoot + 6), pcMod(passRoot + 9)],
            customQuality: '°7',
            preferBassPc: passRoot,
            durationBias: 0.55,
            isPassing: true,
          });
        }
      }

      seq.push({
        degree: bestDeg,
        tag: 'diatonic',
        role: this.getDegreeRole(bestDeg),
      });
      cursorDeg = bestDeg;
    }

    this.plannedQueue.push(...seq);
  }

  /**
   * Produces the next chord in the continuous, non-looping harmonic stream.
   */
  nextChord(ctx: HarmonyContextInput, rng: SeededRandom): DevelopmentalChord {
    this.chordIndex++;

    // Very subtle modal shading on slow narrative arcs (avoiding jarring tritone modes)
    if (this.chordIndex % 9 === 0 && ctx.literaryInfluence > 0.2) {
      const targetMode: ModeName =
        ctx.valence < -0.16
          ? 'aeolian'
          : ctx.valence > 0.24
            ? isMinorMode(this.baseMode)
              ? 'dorian'
              : 'major'
            : this.baseMode === 'lydian' || this.baseMode === 'mixolydian'
              ? 'major'
              : this.baseMode;
      this.mode = targetMode;
      this.recentModalColors.push(targetMode === 'major' ? 1 : -1);
      if (this.recentModalColors.length > 8) this.recentModalColors.shift();
    }

    // Check common-tone modulation first (only outside active pedal points)
    if (this.pedalRemaining <= 0) {
      const mod = this.tryCommonToneModulation(ctx, rng);
      if (mod.didModulate && mod.pivotPcs && mod.pivotRootPc !== undefined) {
        this.plannedQueue = []; // build new phrase in the freshly reached tonal center
        const { bassPc, bassMidi } = this.chooseBassMidiSmooth(mod.pivotPcs, mod.pivotRootPc);
        const voicing = this.voiceLead(mod.pivotPcs, this.prevVoicing, 60 + ctx.valence * 2);
        const fp = `${this.tonicPc}:${this.mode}:0:mod`;
        this.recordFingerprint(fp);
        this.prevPcs = mod.pivotPcs;
        this.prevVoicing = voicing;
        this.prevBassMidi = bassMidi;
        this.prevRootPc = mod.pivotRootPc;
        return {
          symbol: `${NOTE_NAMES[mod.pivotRootPc]}${mod.pivotQuality ?? 'maj7'}`,
          rootPc: mod.pivotRootPc,
          bassPc,
          bassMidi,
          degree: 0,
          role: 'tonic',
          tag: 'common-tone-mod',
          pcs: mod.pivotPcs.slice(0, 4),
          extensions: mod.pivotPcs.slice(3),
          voicing,
          tensionLevel: clamp(0.18 + ctx.tension * 0.35, 0, ctx.maxDissonance),
          durationBeats: this.chooseDurationBeats(ctx, rng, 1.25, false),
          isPassing: false,
          pedalPc: null,
          fingerprint: fp,
          tonicPc: this.tonicPc,
          mode: this.mode,
        };
      }
    }

    // Possibly begin a serene tonic or dominant pedal point (classic Bach/Brahms/Glass depth!)
    if (
      this.pedalRemaining <= 0 &&
      this.chordIndex - this.lastPedalEnd >= 10 &&
      ctx.harmonicRichness > 0.35 &&
      rng.next() < (ctx.descriptiveDensity * 0.14 + 0.06)
    ) {
      const useDominant = ctx.tension > 0.42 && rng.next() < 0.42;
      const deg = useDominant ? 4 : 0;
      const pc = pcMod(this.tonicPc + MODE_INTERVALS[this.mode][deg]);
      this.pedalPc = pc;
      this.pedalRemaining = 2 + Math.floor(rng.next() * 3); // 2..4 chords over one sustained pedal!
      this.pedalBassMidi = this.chooseBassMidiSmooth([pc], pc).bassMidi;
    }

    if (this.plannedQueue.length === 0) {
      this.queueNewSequence(ctx, rng);
    }

    const item = this.plannedQueue.shift()!;
    this.degree = item.degree;

    let rootPc: number;
    let pcs: number[];
    let extensions: number[] = [];
    let quality: string;
    let tag: HarmonicEventTag = item.tag;
    let suspension: DevelopmentalChord['suspension'] | undefined;

    if (item.customRootPc !== undefined && item.customPcs) {
      rootPc = item.customRootPc;
      pcs = [...item.customPcs];
      quality = item.customQuality ?? '';
      extensions = pcs.length > 3 ? pcs.slice(3) : [];
    } else {
      const d = this.diatonicTriad(this.tonicPc, this.mode, item.degree);
      rootPc = d.rootPc;
      pcs = [...d.pcs];
      quality = d.isDim ? 'sus2' : d.isMinor ? 'm' : '';
      if (d.isDim) {
        // Use a pure perfect fifth (never leave a tritone in the bass of a sus2 color!)
        pcs = [d.rootPc, d.ninthPc, pcMod(d.rootPc + 7)];
      }

      // Extended 7th, 9th, 11th colors gated strictly by harmonicRichness (independent of intensity!)
      const rich = ctx.harmonicRichness;
      const sevInt = pcMod(d.seventhPc - rootPc);

      if (!d.isDim && (rich > 0.25 || ctx.tension > 0.32)) {
        pcs.push(d.seventhPc);
        if (d.isMinor) quality = 'm7';
        else if (sevInt === 11) quality = 'maj7';
        else quality = '7';
      }

      if (!d.isDim && rich > 0.45 && rng.next() < 0.35 + rich * 0.5) {
        extensions.push(d.ninthPc);
        pcs.push(d.ninthPc);
        quality = d.isMinor ? 'm9' : sevInt === 11 ? 'maj9' : 'add9';
      }

      // Gentle 11th / sus4 color with delayed resolution!
      if (
        !d.isDim &&
        !item.isPassing &&
        rich > 0.55 &&
        ctx.maxDissonance > 0.34 &&
        rng.next() < 0.24 + ctx.tension * 0.22
      ) {
        const thirdPc = d.pcs[1];
        const fourthPc = pcMod(rootPc + 5);
        if (!d.isMinor && pcMod(d.eleventhPc - rootPc) === 5) {
          suspension = {
            suspendedPc: fourthPc,
            resolutionPc: thirdPc,
            resolveAtFraction: rng.range(0.48, 0.66),
          };
          tag = 'suspension';
          quality = sevInt === 11 ? 'maj7sus4' : 'sus4';
        } else if (d.isMinor && rich > 0.72) {
          extensions.push(d.eleventhPc);
          quality = 'm11';
        }
      }
    }

    // Bass voice-leading (or sustained pedal point!)
    let bassPc: number;
    let bassMidi: number;
    let activePedalPc: number | null = null;

    if (this.pedalRemaining > 0 && this.pedalPc !== null && !item.isPassing) {
      bassPc = this.pedalPc;
      bassMidi = this.pedalBassMidi;
      activePedalPc = this.pedalPc;
      if (tag === 'diatonic') tag = 'pedal-point';
      this.pedalRemaining--;
      if (this.pedalRemaining === 0) {
        this.lastPedalEnd = this.chordIndex;
        this.pedalPc = null;
      }
    } else {
      const picked = this.chooseBassMidiSmooth(pcs, item.preferBassPc);
      bassPc = picked.bassPc;
      bassMidi = picked.bassMidi;
    }

    // Slash chord notation for inversions and pedal points
    const displayQuality = bassPc !== rootPc ? `${quality}/${NOTE_NAMES[bassPc]}` : quality;
    const voicing = this.voiceLead(pcs, this.prevVoicing, 59 + ctx.valence * 2.5);

    const fp = `${this.tonicPc}:${this.mode}:${item.degree}:${item.tag === 'diatonic' ? 'd' : item.tag[0]}`;
    this.recordFingerprint(fp);

    this.prevPcs = pcs;
    this.prevVoicing = voicing;
    this.prevBassMidi = bassMidi;
    this.prevRootPc = rootPc;

    const tensionLevel = clamp(
      (item.role === 'chromatic-passing'
        ? 0.72
        : item.role === 'secondary-dom'
          ? 0.58
          : item.role === 'borrowed'
            ? 0.44
            : item.role === 'dominant'
              ? 0.4
              : item.role === 'predominant'
                ? 0.28
                : 0.14) +
        (suspension ? 0.14 : 0) +
        ctx.tension * 0.25,
      0.08,
      Math.max(0.28, ctx.maxDissonance),
    );

    const durationBeats = this.chooseDurationBeats(
      ctx,
      rng,
      item.durationBias ?? 1.0,
      !!item.isPassing,
    );

    return {
      symbol: `${NOTE_NAMES[rootPc]}${displayQuality}`,
      rootPc,
      bassPc,
      bassMidi,
      degree: item.degree,
      role: item.role,
      tag,
      pcs,
      extensions,
      voicing,
      tensionLevel,
      suspension,
      durationBeats,
      isPassing: !!item.isPassing,
      pedalPc: activePedalPc,
      fingerprint: fp,
      tonicPc: this.tonicPc,
      mode: this.mode,
    };
  }

  private chooseDurationBeats(
    ctx: HarmonyContextInput,
    rng: SeededRandom,
    bias: number,
    isPassing: boolean,
  ): number {
    if (isPassing) return 2; // Brief, poetic passing bridge
    // Irregular natural harmonic rhythm (2, 3, 4, 5, 6, 7, 8 beats)
    const expBias = ctx.descriptiveDensity * 0.9 + ctx.sentenceLength * 0.6;
    let pool: number[];
    if (ctx.structuralPredictability > 0.72) {
      pool = [4, 4, 6, 4, 3];
    } else if (expBias > 0.95 || ctx.isQuietPass) {
      pool = [5, 6, 7, 8, 4];
    } else if (ctx.tension > 0.52) {
      pool = [2, 3, 4, 3, 5];
    } else {
      pool = [3, 4, 5, 6, 4, 3, 7];
    }
    const base = rng.pick(pool);
    return Math.max(2, Math.min(9, Math.round(base * bias)));
  }

  /**
   * Utility for finding distance in semitones between two pitch classes (used by voice builders).
   */
  static pitchClassDistance(a: number, b: number): number {
    return intervalDist(a, b);
  }
}
