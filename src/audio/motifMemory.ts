import { SeededRandom } from './musicTheory.ts';

export type MotifArchetype = 'lyric' | 'sigh' | 'rising-fifth' | 'arch' | 'arabesque' | 'cantus';

export type MotifTransformType =
  | 'prime'
  | 'inversion'
  | 'retrograde'
  | 'transposition'
  | 'augmentation'
  | 'diminution'
  | 'fragmentation'
  | 'extension'
  | 'recombination'
  | 'contrapuntal';

export interface MotifRecord {
  id: string;
  label: string; // optional literary anchor word
  archetype: MotifArchetype;
  /** Normalized diatonic scale-step intervals (first note = 0) */
  intervals: number[];
  /** Relative beat durations per note */
  rhythmBeats: number[];
  introducedAtBeat: number;
  lastUsedBeat: number;
  useCount: number;
  lastTransform: MotifTransformType;
  characterWeight: number; // boosted when novel character/theme recurs
}

export interface RealizedMotifLine {
  motifId: string;
  label: string;
  transform: MotifTransformType;
  intervals: number[]; // cumulative or relative scale steps
  rhythmBeats: number[];
  transposeSteps: number;
  isLongTermRecall: boolean;
}

const ARCHETYPE_SEEDS: Record<
  MotifArchetype,
  Array<{ intervals: number[]; rhythm: number[] }>
> = {
  lyric: [
    { intervals: [0, 2, 1, -1, -1], rhythm: [1.5, 1.0, 1.5, 0.75, 1.75] },
    { intervals: [0, 1, 2, -2, 1], rhythm: [2.0, 1.0, 1.5, 1.0, 2.0] },
    { intervals: [0, 3, -1, -1, -1], rhythm: [1.75, 1.25, 1.0, 0.75, 2.0] },
  ],
  sigh: [
    { intervals: [0, -1, -1, 2, -1], rhythm: [1.5, 1.0, 2.0, 1.0, 1.5] },
    { intervals: [0, -2, 1, -1, -1], rhythm: [2.0, 1.0, 1.5, 1.0, 2.25] },
    { intervals: [0, 1, -2, -1], rhythm: [1.25, 1.75, 1.0, 2.0] },
  ],
  'rising-fifth': [
    { intervals: [0, 4, -1, -1, 1], rhythm: [1.5, 2.0, 1.0, 0.75, 2.25] },
    { intervals: [0, 4, -2, 1, -2], rhythm: [1.25, 1.75, 1.0, 1.25, 1.75] },
    { intervals: [0, 3, 2, -1, -1], rhythm: [1.0, 1.5, 1.5, 1.0, 2.0] },
  ],
  arch: [
    { intervals: [0, 2, 2, -1, -2, -1], rhythm: [1.0, 1.0, 1.5, 1.0, 1.0, 2.0] },
    { intervals: [0, 1, 3, -1, -1, -1], rhythm: [1.5, 0.75, 1.5, 0.75, 1.0, 1.75] },
  ],
  arabesque: [
    { intervals: [0, 1, -1, 2, -1, 1, -2], rhythm: [0.75, 0.5, 0.75, 1.0, 0.5, 0.75, 1.75] },
    { intervals: [0, 2, -1, 1, -2, 1], rhythm: [0.75, 0.75, 0.5, 1.0, 0.75, 1.5] },
  ],
  cantus: [
    { intervals: [0, 1, -2, 1], rhythm: [2.5, 2.0, 1.5, 3.0] },
    { intervals: [0, 2, -1, -1], rhythm: [3.0, 2.0, 1.5, 2.5] },
  ],
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Multi-timescale repetition guard.
 * Tracks normalized melodic interval n-grams, rhythmic sequences, accompaniment cells,
 * and phrase signatures so the engine actively prevents mechanical looping
 * while preserving meaningful artistic thematic recall.
 */
export class RepetitionGuard {
  private melodyGrams = new Map<string, number>();
  private rhythmGrams = new Map<string, number>();
  private textureHistory: string[] = [];
  private recentMotifSignatures: string[] = [];
  private recentWindowScores: number[] = [];

  recordMelodicPhrase(intervals: number[], rhythmBeats: number[]): void {
    const melKey = intervals.slice(0, 5).join(',');
    const rhyKey = rhythmBeats.slice(0, 5).map((b) => Math.round(b * 4)).join(',');
    this.melodyGrams.set(melKey, (this.melodyGrams.get(melKey) ?? 0) + 1);
    this.rhythmGrams.set(rhyKey, (this.rhythmGrams.get(rhyKey) ?? 0) + 1);

    const combo = `${melKey}|${rhyKey}`;
    const already = this.recentMotifSignatures.slice(-10).includes(combo);
    this.recentWindowScores.push(already ? 1 : 0);
    if (this.recentWindowScores.length > 20) this.recentWindowScores.shift();

    this.recentMotifSignatures.push(combo);
    if (this.recentMotifSignatures.length > 48) this.recentMotifSignatures.shift();

    // Also record sub-3-grams
    for (let i = 0; i <= intervals.length - 3; i++) {
      const g3 = intervals.slice(i, i + 3).join(',');
      this.melodyGrams.set(g3, (this.melodyGrams.get(g3) ?? 0) + 1);
    }
  }

  recordTexture(textureId: string): void {
    this.textureHistory.push(textureId);
    if (this.textureHistory.length > 24) this.textureHistory.shift();
  }

  isOverusedPhrase(intervals: number[], rhythmBeats: number[]): boolean {
    const melKey = intervals.slice(0, 5).join(',');
    const rhyKey = rhythmBeats.slice(0, 5).map((b) => Math.round(b * 4)).join(',');
    const combo = `${melKey}|${rhyKey}`;
    // Exact un-transformed recent repetition is always flagged
    if (this.recentMotifSignatures.slice(-5).includes(combo)) return true;
    return (this.melodyGrams.get(melKey) ?? 0) >= 3 && (this.rhythmGrams.get(rhyKey) ?? 0) >= 3;
  }

  getTextureOveruse(textureId: string): number {
    const recent = this.textureHistory.slice(-6);
    return recent.filter((t) => t === textureId).length;
  }

  getRollingRepetitionIndex(): number {
    if (this.recentWindowScores.length === 0) return 0.12;
    const sum = this.recentWindowScores.reduce((a, b) => a + b, 0);
    return clamp(sum / this.recentWindowScores.length, 0, 1);
  }

  reset(): void {
    this.melodyGrams.clear();
    this.rhythmGrams.clear();
    this.textureHistory = [];
    this.recentMotifSignatures = [];
    this.recentWindowScores = [];
  }
}

/**
 * Persistent session-long thematic memory bank.
 * Generates original motifs linked to the novel's themes/characters, stores them across
 * long listening spans (hours), and develops them via authentic classical transformations.
 */
export class MotifMemoryBank {
  private motifs: MotifRecord[] = [];
  private counter = 0;
  readonly guard = new RepetitionGuard();

  reset(): void {
    this.motifs = [];
    this.counter = 0;
    this.guard.reset();
  }

  getMotifCount(): number {
    return this.motifs.length;
  }

  getMotifs(): readonly MotifRecord[] {
    return this.motifs;
  }

  /**
   * Generates a fresh original motif shaped by literary mood & complexity.
   */
  introduceMotif(
    currentBeat: number,
    options: {
      label: string;
      valence: number;
      tension: number;
      descriptiveDensity: number;
      syntacticComplexity: number;
      rng: SeededRandom;
    },
  ): MotifRecord {
    const { label, valence, tension, descriptiveDensity, syntacticComplexity, rng } = options;

    let archetype: MotifArchetype = 'lyric';
    if (descriptiveDensity > 0.62) archetype = 'cantus';
    else if (tension > 0.52) archetype = rng.pick(['sigh', 'rising-fifth']);
    else if (syntacticComplexity > 0.62) archetype = rng.pick(['arabesque', 'arch']);
    else if (valence > 0.25) archetype = rng.pick(['rising-fifth', 'arch', 'lyric']);
    else archetype = rng.pick(['lyric', 'sigh', 'arch']);

    const base = rng.pick(ARCHETYPE_SEEDS[archetype]);
    // Perturb slightly so every novel & seed spawns genuinely original material
    const intervals = base.intervals.map((iv, idx) => {
      if (idx === 0) return 0;
      const nudge = rng.next() < 0.28 ? (rng.next() < 0.5 ? -1 : 1) : 0;
      return clamp(iv + nudge, -4, 5);
    });
    const rhythmBeats = base.rhythm.map((b) =>
      Math.max(0.5, Math.round((b * rng.range(0.85, 1.18)) * 4) / 4),
    );

    const rec: MotifRecord = {
      id: `M${++this.counter}`,
      label: label || `Motif ${this.counter}`,
      archetype,
      intervals,
      rhythmBeats,
      introducedAtBeat: currentBeat,
      lastUsedBeat: currentBeat,
      useCount: 1,
      lastTransform: 'prime',
      characterWeight: 1.0,
    };

    this.motifs.push(rec);
    // Keep up to 24 motifs spanning the entire listening session (never wipes early themes!)
    if (this.motifs.length > 24) {
      // Preserve earliest 3 foundational themes for true multi-hour cyclic recall!
      this.motifs.splice(3, 1);
    }
    return rec;
  }

  /**
   * Selects either a brand-new motif or a transformed version of a stored motif
   * (including long-term recall of themes introduced many minutes earlier).
   */
  developNextPhrase(
    currentBeat: number,
    options: {
      label: string;
      valence: number;
      tension: number;
      descriptiveDensity: number;
      syntacticComplexity: number;
      characterRecurrence: number;
      thematicDevelopment: number; // 0..1
      musicalNovelty: number; // 0..1
      chapterChanged: boolean;
      rng: SeededRandom;
      forceTransform?: MotifTransformType;
    },
  ): RealizedMotifLine {
    const {
      label,
      characterRecurrence,
      thematicDevelopment,
      musicalNovelty,
      chapterChanged,
      rng,
    } = options;

    // Seed opening motif if bank is empty
    if (this.motifs.length === 0) {
      const m = this.introduceMotif(currentBeat, options);
      this.guard.recordMelodicPhrase(m.intervals, m.rhythmBeats);
      return {
        motifId: m.id,
        label: m.label,
        transform: 'prime',
        intervals: [...m.intervals],
        rhythmBeats: [...m.rhythmBeats],
        transposeSteps: 0,
        isLongTermRecall: false,
      };
    }

    // Introduce new motifs gradually (especially at chapter shifts or high musical novelty)
    const introduceProb =
      (chapterChanged ? 0.45 : 0) +
      musicalNovelty * 0.24 +
      (this.motifs.length < 4 ? 0.32 : 0.04) -
      characterRecurrence * 0.16;

    if (rng.next() < clamp(introduceProb, 0.06, 0.65)) {
      const m = this.introduceMotif(currentBeat, options);
      this.guard.recordMelodicPhrase(m.intervals, m.rhythmBeats);
      return {
        motifId: m.id,
        label: m.label,
        transform: 'prime',
        intervals: [...m.intervals],
        rhythmBeats: [...m.rhythmBeats],
        transposeSteps: 0,
        isLongTermRecall: false,
      };
    }

    // Long-term thematic recall: occasionally reach back to an early motif introduced minutes ago!
    const oldMotifs = this.motifs.filter((m) => currentBeat - m.introducedAtBeat >= 64);
    const doLongTermRecall =
      oldMotifs.length > 0 &&
      rng.next() < 0.2 + characterRecurrence * 0.25 + thematicDevelopment * 0.12;

    let chosen: MotifRecord;
    if (doLongTermRecall) {
      chosen = rng.pick(oldMotifs);
    } else {
      // Weighted by character label match + least-recently-used freshness
      const scored = this.motifs.map((m) => {
        const age = currentBeat - m.lastUsedBeat;
        const labelMatch = label && m.label.toLowerCase() === label.toLowerCase() ? 1.8 : 0;
        const w = Math.max(0.2, Math.min(4, age / 20) + labelMatch + (m.useCount < 3 ? 0.8 : 0));
        return { m, w };
      });
      const total = scored.reduce((a, b) => a + b.w, 0);
      let r = rng.next() * total;
      chosen = scored[0].m;
      for (const s of scored) {
        r -= s.w;
        if (r <= 0) {
          chosen = s.m;
          break;
        }
      }
    }

    // Pick a classical transformation (avoiding repeating the exact last transform on this motif!)
    const allTransforms: MotifTransformType[] = [
      'inversion',
      'transposition',
      'augmentation',
      'diminution',
      'fragmentation',
      'extension',
      'retrograde',
      'recombination',
      'contrapuntal',
    ];
    let pool = allTransforms.filter((t) => t !== chosen.lastTransform);
    if (thematicDevelopment < 0.35) {
      pool = ['transposition', 'augmentation', 'extension'];
    } else if (options.descriptiveDensity > 0.6) {
      pool = ['augmentation', 'inversion', 'extension', 'transposition'];
    } else if (options.tension > 0.5) {
      pool = ['fragmentation', 'diminution', 'inversion', 'contrapuntal'];
    }

    const transform = options.forceTransform ?? rng.pick(pool);
    const partner =
      this.motifs.length >= 2
        ? rng.pick(this.motifs.filter((m) => m.id !== chosen.id))
        : chosen;

    let realized = this.applyTransform(chosen, partner, transform, rng);

    // If repetition guard detects overuse, apply a fresh secondary transformation!
    if (this.guard.isOverusedPhrase(realized.intervals, realized.rhythmBeats)) {
      const alt = transform === 'inversion' ? 'fragmentation' : 'inversion';
      realized = this.applyTransform(chosen, partner, alt, rng);
    }

    chosen.lastUsedBeat = currentBeat;
    chosen.useCount++;
    chosen.lastTransform = realized.transform;
    this.guard.recordMelodicPhrase(realized.intervals, realized.rhythmBeats);

    return {
      motifId: chosen.id,
      label: chosen.label,
      transform: realized.transform,
      intervals: realized.intervals,
      rhythmBeats: realized.rhythmBeats,
      transposeSteps: realized.transposeSteps,
      isLongTermRecall: doLongTermRecall,
    };
  }

  private applyTransform(
    motif: MotifRecord,
    partner: MotifRecord,
    transform: MotifTransformType,
    rng: SeededRandom,
  ): { transform: MotifTransformType; intervals: number[]; rhythmBeats: number[]; transposeSteps: number } {
    let intervals = [...motif.intervals];
    let rhythmBeats = [...motif.rhythmBeats];
    let transposeSteps = 0;

    switch (transform) {
      case 'inversion':
        intervals = intervals.map((iv) => -iv);
        transposeSteps = rng.pick([-2, 0, 2, 3]);
        break;
      case 'retrograde':
        intervals = [0, ...intervals.slice(1).reverse()];
        rhythmBeats = [...rhythmBeats].reverse();
        break;
      case 'transposition':
        transposeSteps = rng.pick([-4, -2, 2, 3, 4]);
        break;
      case 'augmentation':
        rhythmBeats = rhythmBeats.map((b) => Math.min(4.5, Math.round(b * rng.range(1.38, 1.85) * 4) / 4));
        break;
      case 'diminution':
        rhythmBeats = rhythmBeats.map((b) => Math.max(0.45, Math.round(b * rng.range(0.62, 0.78) * 4) / 4));
        break;
      case 'fragmentation': {
        const keep = Math.max(2, Math.min(3, Math.ceil(intervals.length * 0.5)));
        const head = intervals.slice(0, keep);
        const headR = rhythmBeats.slice(0, keep);
        // Sequential repetition stepped up or down by 1 scale step!
        const seqDir = rng.next() < 0.55 ? 1 : -1;
        intervals = [...head, seqDir, ...head.slice(1)];
        rhythmBeats = [...headR, ...headR.map((b) => b * 1.15)];
        break;
      }
      case 'extension':
        // Extend with a poised lyrical resolution tail
        intervals = [...intervals, rng.pick([-1, 1, -2]), -1];
        rhythmBeats = [...rhythmBeats, rng.pick([1.0, 1.5]), rng.pick([2.0, 2.5])];
        break;
      case 'recombination': {
        const headLen = Math.max(2, Math.floor(intervals.length / 2));
        const tailLen = Math.max(2, Math.floor(partner.intervals.length / 2));
        intervals = [...intervals.slice(0, headLen), ...partner.intervals.slice(-tailLen)];
        rhythmBeats = [...rhythmBeats.slice(0, headLen), ...partner.rhythmBeats.slice(-tailLen)];
        transposeSteps = rng.pick([-1, 0, 1, 2]);
        break;
      }
      case 'contrapuntal':
        transposeSteps = rng.pick([-3, -2, 2]);
        rhythmBeats = rhythmBeats.map((b) => Math.max(0.5, b * 1.12));
        break;
      default:
        break;
    }

    return { transform, intervals, rhythmBeats, transposeSteps };
  }
}
