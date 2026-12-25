import type { MusicalStyleId } from '../types/domain.ts';

export const NOTE_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

export type ModeName = 'major' | 'minor' | 'dorian' | 'lydian' | 'aeolian' | 'mixolydian';

export const MODE_INTERVALS: Record<ModeName, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

export interface ChordSpec {
  degree: number; // 0..6
  rootPc: number; // 0..11
  symbol: string;
  tones: number[]; // pitch classes relative to C (0..11)
  bassMidi: number; // ~36..52
  voicing: number[]; // 3..5 MIDI pitches, smooth voice-led
}

/**
 * Deterministic seeded PRNG (Mulberry32) so seeded runs reproduce exact compositions.
 */
export class SeededRandom {
  private state: number;

  constructor(seed: string) {
    let h = 2166136261 >>> 0;
    const effective = seed && seed.trim().length > 0 ? seed.trim() : `${Date.now()}-${Math.random()}`;
    for (let i = 0; i < effective.length; i++) {
      h ^= effective.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    this.state = h || 0x9e3779b9;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
}

export function formatKeyName(tonicPc: number, mode: ModeName): string {
  const modeLabel =
    mode === 'major'
      ? 'Major'
      : mode === 'minor'
        ? 'Minor'
        : mode.charAt(0).toUpperCase() + mode.slice(1);
  return `${NOTE_NAMES[((tonicPc % 12) + 12) % 12]} ${modeLabel}`;
}

export function buildScaleDegreePcs(
  tonicPc: number,
  mode: ModeName,
  degree: number,
  complexity: number,
  style: MusicalStyleId,
  tension: number,
): { pcs: number[]; quality: string } {
  const scale = MODE_INTERVALS[mode];
  const n = scale.length;
  const pickDeg = (offset: number) => (tonicPc + scale[(degree + offset) % n]) % 12;

  const r = pickDeg(0);
  const third = pickDeg(2);
  const fifth = pickDeg(4);
  const seventh = pickDeg(6);
  const ninth = pickDeg(1);
  const eleventh = pickDeg(3);

  const thirdInt = (third - r + 12) % 12;
  const fifthInt = (fifth - r + 12) % 12;
  const sevInt = (seventh - r + 12) % 12;

  const isMinor = thirdInt === 3;
  const isDim = fifthInt === 6;

  // Avoid harsh diminished triads in soft/non-intrusive settings by substituting sus2/min7 colors
  let pcs: number[] = isDim ? [r, ninth, fifth] : [r, third, fifth];
  let quality = isDim ? 'sus2' : isMinor ? 'm' : '';

  const wantSeventh =
    style === 'soft-jazz' ||
    style === 'impressionist' ||
    style === 'romantic' ||
    complexity > 0.42 ||
    tension > 0.38;

  if (wantSeventh && !isDim) {
    pcs.push(seventh);
    if (isMinor) {
      quality = 'm7';
    } else if (sevInt === 11) {
      quality = 'maj7';
    } else {
      quality = '7';
    }
  }

  // Lush open extensions governed by style and harmonic complexity
  if (
    (style === 'impressionist' || style === 'soft-jazz' || style === 'ambient' || complexity > 0.62) &&
    !isDim
  ) {
    if (style === 'ambient' || (style === 'minimalist' && complexity < 0.55)) {
      pcs = [r, fifth, ninth];
      quality = 'add9(no3)';
    } else if (style === 'soft-jazz') {
      // Rootless quartet voicing feeling (keep root in bass separately)
      pcs = [third, fifth, seventh, ninth];
      quality = isMinor ? 'm9' : sevInt === 11 ? 'maj9' : '9';
    } else {
      pcs.push(ninth);
      quality = isMinor ? 'm9' : sevInt === 11 ? 'maj9' : 'add9';
    }
  }

  // Subtle suspended color for calm tension without harshness
  if (tension > 0.55 && style !== 'classical' && !isDim && pcs.length >= 3) {
    if (style === 'impressionist' || style === 'ambient') {
      pcs = [r, eleventh, fifth, seventh];
      quality = '11sus';
    }
  }

  return { pcs, quality };
}

/**
 * Smooth minimal-motion voice-leading solver.
 * Finds octave placements around middle register (MIDI 52..72) minimizing total semitone travel
 * from the previous chord voicing while preserving open spacing.
 */
export function voiceLeadChord(
  pcs: number[],
  prevVoicing: number[],
  targetCenter = 60,
): number[] {
  const uniquePcs = Array.from(new Set(pcs)).slice(0, 4);
  if (uniquePcs.length === 0) return [60, 64, 67];

  const baseAnchor = prevVoicing.length > 0
    ? prevVoicing.reduce((a, b) => a + b, 0) / prevVoicing.length
    : targetCenter;
  const clampedCenter = Math.max(54, Math.min(69, baseAnchor * 0.65 + targetCenter * 0.35));

  const voiced: number[] = [];

  for (let i = 0; i < uniquePcs.length; i++) {
    const pc = uniquePcs[i];
    const ref = prevVoicing[i] !== undefined ? prevVoicing[i] : clampedCenter + (i - 1.5) * 4.5;

    // Choose octave nearest to ref within [48..76]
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
    voiced.push(best);
  }

  voiced.sort((a, b) => a - b);

  // Enforce gentle open spacing so lower voices never sound muddy
  for (let i = 1; i < voiced.length; i++) {
    if (voiced[i] - voiced[i - 1] < 2) {
      voiced[i] += 12;
      if (voiced[i] > 79) voiced[i] -= 12;
    }
  }
  voiced.sort((a, b) => a - b);

  return voiced;
}

/**
 * Generates an organic, style-appropriate next scale degree using Markov harmonic memory
 * with active avoidance of recently repeated roots and premature tonic cadences.
 */
export function chooseNextDegree(
  currentDegree: number,
  valence: number,
  tension: number,
  cadenceAvoidance: number,
  recentDegrees: number[],
  style: MusicalStyleId,
  rng: SeededRandom,
): number {
  const transitions: Record<number, Array<[number, number]>> = {
    0: [[3, 0.25], [5, 0.28], [4, 0.14], [1, 0.18], [2, 0.15]],
    1: [[4, 0.34], [5, 0.22], [3, 0.2], [2, 0.14], [0, 0.1]],
    2: [[5, 0.38], [3, 0.24], [1, 0.16], [4, 0.12], [0, 0.1]],
    3: [[4, 0.24], [0, 0.18], [1, 0.26], [5, 0.2], [2, 0.12]],
    4: [[5, 0.32], [0, 0.24], [3, 0.2], [2, 0.14], [1, 0.1]],
    5: [[3, 0.32], [1, 0.24], [2, 0.16], [4, 0.16], [0, 0.12]],
    6: [[2, 0.35], [5, 0.25], [0, 0.15], [3, 0.15], [4, 0.1]],
  };

  const candidates = transitions[currentDegree % 7] || transitions[0];
  const weights: Array<{ deg: number; w: number }> = [];

  for (const [deg, baseW] of candidates) {
    let w = baseW;
    // Discourage resolving straight to tonic (I) in non-intrusive modes
    if (deg === 0 && currentDegree === 4) {
      w *= 1 - cadenceAvoidance * 0.72;
    }
    if (deg === 0 && valence < -0.1) {
      w *= 0.8;
    }
    // Style tendencies
    if (style === 'impressionist' || style === 'ambient') {
      if (deg === 2 || deg === 5 || deg === 3 || deg === 1) w *= 1.35;
      if (deg === 4) w *= 0.65;
    } else if (style === 'soft-jazz') {
      if ((currentDegree + 3) % 7 === deg) w *= 1.5; // circle of fifths root motion
    } else if (style === 'minimalist') {
      if (deg === 3 || deg === 5 || deg === 0) w *= 1.35;
    }
    // Emotional valence favors brighter subdominant/mediant moves or deeper minor VI/II
    if (valence > 0.2 && (deg === 3 || deg === 4 || deg === 0)) w *= 1.15;
    if (tension > 0.45 && (deg === 5 || deg === 1 || deg === 2)) w *= 1.25;

    // Harmonic memory repetition avoidance
    const recency = recentDegrees.slice(-5);
    const repeatCount = recency.filter((d) => d === deg).length;
    if (repeatCount > 0) {
      w *= Math.pow(0.45, repeatCount);
    }

    weights.push({ deg, w: Math.max(0.02, w) });
  }

  const total = weights.reduce((a, b) => a + b.w, 0);
  let r = rng.next() * total;
  for (const item of weights) {
    r -= item.w;
    if (r <= 0) return item.deg;
  }
  return weights[0].deg;
}

export function buildScalePitchPool(tonicPc: number, mode: ModeName, lowMidi: number, highMidi: number): number[] {
  const scale = MODE_INTERVALS[mode];
  const pool: number[] = [];
  for (let m = lowMidi; m <= highMidi; m++) {
    const rel = ((m - tonicPc) % 12 + 12) % 12;
    if (scale.includes(rel)) {
      pool.push(m);
    }
  }
  return pool;
}

export function shiftModeForValence(baseMode: ModeName, valence: number, tension: number): ModeName {
  if (valence < -0.18 && tension > 0.42) return 'minor';
  if (valence < -0.12) return 'aeolian';
  if (valence > 0.34 && tension < 0.25) return 'lydian';
  if (valence > 0.14) return baseMode === 'minor' ? 'dorian' : 'major';
  return baseMode === 'major' && tension > 0.3 ? 'mixolydian' : baseMode;
}

export function chooseBassMidi(rootPc: number, lowBound = 36, highBound = 50): number {
  let m = 36 + rootPc;
  while (m < lowBound) m += 12;
  while (m > highBound) m -= 12;
  return m;
}
