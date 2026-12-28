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

export type ChordColorHint = 'clean' | 'sus2' | 'sus4' | 'add9' | 'maj7' | 'm7' | 'm9' | 'open5';

export interface ProgressionSlot {
  degree: number; // 0..6 diatonic degree
  /** Optional chord-tone degree offset for bass note (0=root, 2=3rd inversion, 4=5th, 6=7th) */
  bassOffset?: number;
  /** Optional harmonic color override to keep voicings lush & coherent */
  color?: ChordColorHint;
  /** Optional explicit harmonic-minor raised 3rd on V chord at dramatic minor turns */
  harmonicMinorV?: boolean;
  /** How many measures this chord sustains */
  bars: number;
}

export interface HarmonicProgression {
  id: string;
  name: string;
  family: 'minor' | 'major' | 'modal';
  mood: 'wistful' | 'luminous' | 'searching' | 'serene' | 'dramatic';
  styles: MusicalStyleId[];
  slots: ProgressionSlot[];
  /** Optional contrasting B-section progression for A-A'-B-A form */
  bridgeSlots?: ProgressionSlot[];
}

export interface MelodicEvent {
  beatOffset: number; // 0..4 within the measure
  durationBeats: number; // sustains smoothly into/across beats
  /** Prefer chord-tone index (0=root, 1=3rd/9th, 2=5th, 3=7th/9th) or relative scale step */
  anchor: 'root' | 'third' | 'fifth' | 'seventh' | 'ninth' | 'step';
  /** Signed scale-degree motion from anchor or previous pitch */
  stepOffset: number;
  /** Velocity multiplier inside the phrase */
  velScale: number;
  /** Optional octave lift (+12) for yearning Nyman/Glass peaks */
  octaveLift?: boolean;
}

export interface MelodicPhraseTemplate {
  id: string;
  aesthetic: 'glass' | 'nyman' | 'richter' | 'classical' | 'impressionist' | 'jazz';
  /** 4 bars indexed 0..3; cycled cleanly across 4-bar / 8-bar harmonic periods */
  bars: MelodicEvent[][];
}

export interface ChordSpec {
  degree: number; // 0..6
  rootPc: number; // 0..11
  bassPc: number; // 0..11
  symbol: string;
  tones: number[]; // pitch classes relative to C (0..11)
  bassMidi: number; // ~36..52
  voicing: number[]; // 3..5 MIDI pitches, smooth voice-led
  arpeggioNotes: number[]; // open resonant piano harp shape for flowing arpeggios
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

export function isMinorMode(mode: ModeName): boolean {
  return mode === 'minor' || mode === 'aeolian' || mode === 'dorian';
}

/**
 * Curated cinematic harmonic progressions inspired by:
 * - Philip Glass (Metamorphosis, The Hours, Opening)
 * - Michael Nyman / Jane Campion's "The Piano"
 * - Max Richter (On the Nature of Daylight, November, Dream)
 * - Impressionist, Romantic, Classical, Baroque & Soft Jazz traditions
 *
 * Every progression has clear tonal logic, smooth bass voice-leading,
 * slash-chord inversions, and contrasting B-section bridges for long-form coherence.
 */
export const HARMONIC_PROGRESSIONS: HarmonicProgression[] = [
  // ---- CINEMATIC MINOR / AEOLIAN / DORIAN ----
  {
    id: 'glass-hours-cycle',
    name: 'Hours Cycle (i–VI–III–VII)',
    family: 'minor',
    mood: 'wistful',
    styles: ['minimalist', 'romantic', 'impressionist', 'ambient'],
    slots: [
      { degree: 0, color: 'add9', bars: 1 },
      { degree: 5, color: 'maj7', bars: 1 },
      { degree: 2, color: 'add9', bars: 1 },
      { degree: 6, color: 'clean', bars: 1 },
      { degree: 0, color: 'm7', bars: 1 },
      { degree: 5, color: 'add9', bars: 1 },
      { degree: 3, color: 'm9', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
    ],
    bridgeSlots: [
      { degree: 3, color: 'm7', bars: 1 },
      { degree: 6, color: 'add9', bars: 1 },
      { degree: 2, color: 'maj7', bars: 1 },
      { degree: 5, color: 'maj7', bars: 1 },
      { degree: 1, color: 'sus2', bars: 1 },
      { degree: 3, color: 'm7', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
      { degree: 4, color: 'clean', harmonicMinorV: true, bars: 1 },
    ],
  },
  {
    id: 'nyman-piano-lament',
    name: 'Campion Lament (i–i/♭7–VI–V)',
    family: 'minor',
    mood: 'dramatic',
    styles: ['minimalist', 'romantic', 'classical'],
    slots: [
      { degree: 0, color: 'clean', bars: 1 },
      { degree: 0, bassOffset: 6, color: 'm7', bars: 1 },
      { degree: 5, color: 'maj7', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
      { degree: 0, color: 'add9', bars: 1 },
      { degree: 3, bassOffset: 2, color: 'm7', bars: 1 },
      { degree: 5, color: 'add9', bars: 1 },
      { degree: 4, color: 'clean', harmonicMinorV: true, bars: 1 },
    ],
    bridgeSlots: [
      { degree: 2, color: 'maj7', bars: 1 },
      { degree: 6, bassOffset: 2, color: 'clean', bars: 1 },
      { degree: 0, color: 'm9', bars: 1 },
      { degree: 5, color: 'maj7', bars: 1 },
      { degree: 3, color: 'm7', bars: 1 },
      { degree: 0, bassOffset: 4, color: 'clean', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
      { degree: 4, color: 'clean', harmonicMinorV: true, bars: 1 },
    ],
  },
  {
    id: 'richter-daylight',
    name: 'Daylight Arch (i–iv–VII–III–VI)',
    family: 'minor',
    mood: 'searching',
    styles: ['minimalist', 'ambient', 'romantic', 'impressionist'],
    slots: [
      { degree: 0, color: 'm9', bars: 1 },
      { degree: 3, color: 'm7', bars: 1 },
      { degree: 6, color: 'add9', bars: 1 },
      { degree: 2, color: 'maj7', bars: 1 },
      { degree: 5, color: 'maj7', bars: 1 },
      { degree: 3, bassOffset: 2, color: 'm7', bars: 1 },
      { degree: 0, bassOffset: 4, color: 'sus2', bars: 1 },
      { degree: 4, color: 'm7', bars: 1 },
    ],
    bridgeSlots: [
      { degree: 5, color: 'add9', bars: 1 },
      { degree: 6, color: 'clean', bars: 1 },
      { degree: 0, color: 'add9', bars: 1 },
      { degree: 0, bassOffset: 2, color: 'clean', bars: 1 },
      { degree: 3, color: 'm9', bars: 1 },
      { degree: 5, color: 'maj7', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
      { degree: 0, color: 'add9', bars: 1 },
    ],
  },
  {
    id: 'glass-metamorphosis',
    name: 'Metamorphosis Oscillation (i–VI–iv–V)',
    family: 'minor',
    mood: 'wistful',
    styles: ['minimalist', 'ambient', 'baroque'],
    slots: [
      { degree: 0, color: 'clean', bars: 1 },
      { degree: 0, color: 'add9', bars: 1 },
      { degree: 5, color: 'maj7', bars: 1 },
      { degree: 5, color: 'add9', bars: 1 },
      { degree: 3, color: 'm7', bars: 1 },
      { degree: 0, bassOffset: 2, color: 'clean', bars: 1 },
      { degree: 5, color: 'maj7', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
    ],
    bridgeSlots: [
      { degree: 3, color: 'm7', bars: 1 },
      { degree: 6, color: 'add9', bars: 1 },
      { degree: 0, color: 'add9', bars: 1 },
      { degree: 5, color: 'maj7', bars: 1 },
      { degree: 3, color: 'm9', bars: 1 },
      { degree: 1, color: 'sus2', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
      { degree: 4, color: 'clean', bars: 1 },
    ],
  },
  {
    id: 'dorian-coastal',
    name: 'Coastal Dorian (i–IV–v–IV)',
    family: 'modal',
    mood: 'serene',
    styles: ['minimalist', 'impressionist', 'ambient', 'soft-jazz'],
    slots: [
      { degree: 0, color: 'm9', bars: 1 },
      { degree: 3, color: 'add9', bars: 1 },
      { degree: 6, color: 'maj7', bars: 1 },
      { degree: 3, bassOffset: 2, color: 'clean', bars: 1 },
      { degree: 0, color: 'm7', bars: 1 },
      { degree: 2, color: 'maj7', bars: 1 },
      { degree: 3, color: 'sus2', bars: 1 },
      { degree: 4, color: 'm7', bars: 1 },
    ],
  },

  // ---- LUMINOUS MAJOR / LYDIAN ----
  {
    id: 'glass-opening-major',
    name: 'Luminous Arpeggio (I–V/7–vi–IV)',
    family: 'major',
    mood: 'luminous',
    styles: ['minimalist', 'romantic', 'classical', 'impressionist'],
    slots: [
      { degree: 0, color: 'add9', bars: 1 },
      { degree: 4, bassOffset: 2, color: 'clean', bars: 1 },
      { degree: 5, color: 'm7', bars: 1 },
      { degree: 3, color: 'maj7', bars: 1 },
      { degree: 0, color: 'maj7', bars: 1 },
      { degree: 4, bassOffset: 2, color: 'add9', bars: 1 },
      { degree: 1, color: 'm9', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
    ],
    bridgeSlots: [
      { degree: 5, color: 'm7', bars: 1 },
      { degree: 2, color: 'm7', bars: 1 },
      { degree: 3, color: 'maj7', bars: 1 },
      { degree: 0, bassOffset: 2, color: 'add9', bars: 1 },
      { degree: 1, color: 'm7', bars: 1 },
      { degree: 3, color: 'add9', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
      { degree: 4, color: 'clean', bars: 1 },
    ],
  },
  {
    id: 'richter-horizon-major',
    name: 'Horizon Prayer (vi–IV–I–V)',
    family: 'major',
    mood: 'wistful',
    styles: ['minimalist', 'ambient', 'romantic', 'impressionist'],
    slots: [
      { degree: 5, color: 'm9', bars: 1 },
      { degree: 3, color: 'maj7', bars: 1 },
      { degree: 0, color: 'add9', bars: 1 },
      { degree: 4, bassOffset: 2, color: 'sus2', bars: 1 },
      { degree: 5, color: 'm7', bars: 1 },
      { degree: 3, color: 'add9', bars: 1 },
      { degree: 0, bassOffset: 4, color: 'maj7', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
    ],
    bridgeSlots: [
      { degree: 3, color: 'maj7', bars: 1 },
      { degree: 4, color: 'add9', bars: 1 },
      { degree: 2, color: 'm7', bars: 1 },
      { degree: 5, color: 'm9', bars: 1 },
      { degree: 1, color: 'm7', bars: 1 },
      { degree: 0, bassOffset: 2, color: 'add9', bars: 1 },
      { degree: 3, color: 'maj7', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
    ],
  },
  {
    id: 'austen-grace-major',
    name: 'Chamber Grace (I–vi–ii–V)',
    family: 'major',
    mood: 'serene',
    styles: ['classical', 'romantic', 'soft-jazz', 'baroque'],
    slots: [
      { degree: 0, color: 'maj7', bars: 1 },
      { degree: 5, color: 'm7', bars: 1 },
      { degree: 1, color: 'm9', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
      { degree: 2, color: 'm7', bars: 1 },
      { degree: 5, color: 'm7', bars: 1 },
      { degree: 3, color: 'maj7', bars: 1 },
      { degree: 4, color: 'clean', bars: 1 },
    ],
  },
  {
    id: 'satie-lydian-drift',
    name: 'Satie Drift (IV–I–ii–vi)',
    family: 'major',
    mood: 'serene',
    styles: ['impressionist', 'ambient', 'soft-jazz', 'minimalist'],
    slots: [
      { degree: 3, color: 'maj7', bars: 1 },
      { degree: 0, color: 'maj7', bars: 1 },
      { degree: 1, color: 'm9', bars: 1 },
      { degree: 5, color: 'm7', bars: 1 },
      { degree: 3, color: 'add9', bars: 1 },
      { degree: 2, color: 'm7', bars: 1 },
      { degree: 1, color: 'm9', bars: 1 },
      { degree: 4, color: 'sus4', bars: 1 },
    ],
  },
];

/**
 * Curated 4-bar thematic melodic phrase templates (Antecedent / Consequent).
 * Every note has intentional rhythmic duration, phrasing arch, and resolution logic.
 */
export const MELODIC_PHRASE_TEMPLATES: MelodicPhraseTemplate[] = [
  {
    id: 'glass-singing-arch',
    aesthetic: 'glass',
    bars: [
      // Bar 1: Sustained singing call
      [
        { beatOffset: 0, durationBeats: 2.5, anchor: 'fifth', stepOffset: 0, velScale: 1.0 },
        { beatOffset: 2.5, durationBeats: 1.5, anchor: 'third', stepOffset: 0, velScale: 0.86 },
      ],
      // Bar 2: Yearning lift & stepwise exhale
      [
        { beatOffset: 0, durationBeats: 2.0, anchor: 'ninth', stepOffset: 0, velScale: 1.04 },
        { beatOffset: 2.0, durationBeats: 1.0, anchor: 'root', stepOffset: 0, velScale: 0.9 },
        { beatOffset: 3.0, durationBeats: 1.2, anchor: 'fifth', stepOffset: -1, velScale: 0.8 },
      ],
      // Bar 3: Rising answer
      [
        { beatOffset: 0, durationBeats: 1.5, anchor: 'third', stepOffset: 0, velScale: 0.96 },
        { beatOffset: 1.5, durationBeats: 1.5, anchor: 'fifth', stepOffset: 0, velScale: 1.04 },
        { beatOffset: 3.0, durationBeats: 1.3, anchor: 'seventh', stepOffset: 0, velScale: 0.92 },
      ],
      // Bar 4: Warm lingering resolution
      [
        { beatOffset: 0, durationBeats: 3.0, anchor: 'fifth', stepOffset: 0, velScale: 0.95 },
        { beatOffset: 3.0, durationBeats: 1.0, anchor: 'step', stepOffset: -1, velScale: 0.72 },
      ],
    ],
  },
  {
    id: 'nyman-heart-asks',
    aesthetic: 'nyman',
    bars: [
      // Iconic yearning leap upward followed by cascading descending steps
      [
        { beatOffset: 0, durationBeats: 1.5, anchor: 'third', stepOffset: 0, velScale: 0.94 },
        { beatOffset: 1.5, durationBeats: 1.5, anchor: 'fifth', stepOffset: 0, velScale: 1.06, octaveLift: false },
        { beatOffset: 3.0, durationBeats: 1.0, anchor: 'step', stepOffset: -1, velScale: 0.88 },
      ],
      [
        { beatOffset: 0, durationBeats: 1.5, anchor: 'ninth', stepOffset: 0, velScale: 1.05 },
        { beatOffset: 1.5, durationBeats: 1.0, anchor: 'root', stepOffset: 0, velScale: 0.92 },
        { beatOffset: 2.5, durationBeats: 1.6, anchor: 'step', stepOffset: -1, velScale: 0.84 },
      ],
      [
        { beatOffset: 0, durationBeats: 1.5, anchor: 'fifth', stepOffset: 0, velScale: 1.0, octaveLift: true },
        { beatOffset: 1.5, durationBeats: 1.0, anchor: 'step', stepOffset: -1, velScale: 0.92 },
        { beatOffset: 2.5, durationBeats: 0.75, anchor: 'step', stepOffset: -1, velScale: 0.86 },
        { beatOffset: 3.25, durationBeats: 1.0, anchor: 'third', stepOffset: 0, velScale: 0.9 },
      ],
      [
        { beatOffset: 0, durationBeats: 2.5, anchor: 'root', stepOffset: 0, velScale: 0.96 },
        { beatOffset: 2.5, durationBeats: 1.5, anchor: 'fifth', stepOffset: 0, velScale: 0.76 },
      ],
    ],
  },
  {
    id: 'richter-long-breath',
    aesthetic: 'richter',
    bars: [
      // Slow luminous suspended vocal lines
      [
        { beatOffset: 0, durationBeats: 3.8, anchor: 'ninth', stepOffset: 0, velScale: 0.98 },
      ],
      [
        { beatOffset: 0, durationBeats: 2.0, anchor: 'root', stepOffset: 0, velScale: 0.92 },
        { beatOffset: 2.0, durationBeats: 2.1, anchor: 'fifth', stepOffset: 0, velScale: 0.88 },
      ],
      [
        { beatOffset: 0, durationBeats: 2.5, anchor: 'seventh', stepOffset: 0, velScale: 1.02 },
        { beatOffset: 2.5, durationBeats: 1.6, anchor: 'fifth', stepOffset: 0, velScale: 0.86 },
      ],
      [
        { beatOffset: 0, durationBeats: 3.5, anchor: 'third', stepOffset: 0, velScale: 0.9 },
      ],
    ],
  },
  {
    id: 'glass-minimal-repeat',
    aesthetic: 'glass',
    bars: [
      [
        { beatOffset: 0, durationBeats: 1.5, anchor: 'fifth', stepOffset: 0, velScale: 0.98 },
        { beatOffset: 1.5, durationBeats: 1.5, anchor: 'ninth', stepOffset: 0, velScale: 1.02 },
        { beatOffset: 3.0, durationBeats: 1.2, anchor: 'third', stepOffset: 0, velScale: 0.86 },
      ],
      [
        { beatOffset: 0, durationBeats: 2.5, anchor: 'fifth', stepOffset: 0, velScale: 0.98 },
        { beatOffset: 2.5, durationBeats: 1.6, anchor: 'root', stepOffset: 0, velScale: 0.82 },
      ],
      [
        { beatOffset: 0, durationBeats: 1.5, anchor: 'seventh', stepOffset: 0, velScale: 1.02 },
        { beatOffset: 1.5, durationBeats: 1.0, anchor: 'fifth', stepOffset: 0, velScale: 0.9 },
        { beatOffset: 2.5, durationBeats: 1.6, anchor: 'third', stepOffset: 0, velScale: 0.94 },
      ],
      [
        { beatOffset: 0, durationBeats: 2.0, anchor: 'ninth', stepOffset: 0, velScale: 0.96 },
        { beatOffset: 2.0, durationBeats: 2.1, anchor: 'root', stepOffset: 0, velScale: 0.8 },
      ],
    ],
  },
  {
    id: 'classical-cantabile',
    aesthetic: 'classical',
    bars: [
      [
        { beatOffset: 0, durationBeats: 1.0, anchor: 'third', stepOffset: 0, velScale: 0.96 },
        { beatOffset: 1.0, durationBeats: 1.0, anchor: 'fifth', stepOffset: 0, velScale: 1.0 },
        { beatOffset: 2.0, durationBeats: 1.5, anchor: 'step', stepOffset: -1, velScale: 0.9 },
        { beatOffset: 3.5, durationBeats: 0.6, anchor: 'step', stepOffset: -1, velScale: 0.8 },
      ],
      [
        { beatOffset: 0, durationBeats: 2.0, anchor: 'third', stepOffset: 0, velScale: 0.98 },
        { beatOffset: 2.0, durationBeats: 2.0, anchor: 'root', stepOffset: 0, velScale: 0.84 },
      ],
      [
        { beatOffset: 0, durationBeats: 1.0, anchor: 'fifth', stepOffset: 0, velScale: 1.0 },
        { beatOffset: 1.0, durationBeats: 1.0, anchor: 'ninth', stepOffset: 0, velScale: 1.04 },
        { beatOffset: 2.0, durationBeats: 1.0, anchor: 'root', stepOffset: 0, velScale: 0.92 },
        { beatOffset: 3.0, durationBeats: 1.0, anchor: 'fifth', stepOffset: 0, velScale: 0.86 },
      ],
      [
        { beatOffset: 0, durationBeats: 3.0, anchor: 'third', stepOffset: 0, velScale: 0.92 },
      ],
    ],
  },
  {
    id: 'impressionist-shimmer',
    aesthetic: 'impressionist',
    bars: [
      [
        { beatOffset: 0.5, durationBeats: 2.5, anchor: 'ninth', stepOffset: 0, velScale: 0.94 },
        { beatOffset: 3.0, durationBeats: 1.5, anchor: 'seventh', stepOffset: 0, velScale: 0.82 },
      ],
      [
        { beatOffset: 0, durationBeats: 2.0, anchor: 'fifth', stepOffset: 0, velScale: 0.9 },
        { beatOffset: 2.0, durationBeats: 2.2, anchor: 'third', stepOffset: 0, velScale: 0.82 },
      ],
      [
        { beatOffset: 0.5, durationBeats: 2.0, anchor: 'seventh', stepOffset: 0, velScale: 0.96 },
        { beatOffset: 2.5, durationBeats: 1.8, anchor: 'ninth', stepOffset: 0, velScale: 0.88 },
      ],
      [
        { beatOffset: 0, durationBeats: 3.5, anchor: 'fifth', stepOffset: 0, velScale: 0.86 },
      ],
    ],
  },
  {
    id: 'jazz-velvet-line',
    aesthetic: 'jazz',
    bars: [
      [
        { beatOffset: 0.5, durationBeats: 1.5, anchor: 'ninth', stepOffset: 0, velScale: 0.96 },
        { beatOffset: 2.0, durationBeats: 1.0, anchor: 'seventh', stepOffset: 0, velScale: 0.86 },
        { beatOffset: 3.0, durationBeats: 1.2, anchor: 'third', stepOffset: 0, velScale: 0.8 },
      ],
      [
        { beatOffset: 0, durationBeats: 2.0, anchor: 'fifth', stepOffset: 0, velScale: 0.92 },
        { beatOffset: 2.5, durationBeats: 1.5, anchor: 'ninth', stepOffset: 0, velScale: 0.84 },
      ],
      [
        { beatOffset: 0.5, durationBeats: 1.5, anchor: 'seventh', stepOffset: 0, velScale: 0.96 },
        { beatOffset: 2.0, durationBeats: 1.5, anchor: 'fifth', stepOffset: 0, velScale: 0.88 },
      ],
      [
        { beatOffset: 0, durationBeats: 3.0, anchor: 'third', stepOffset: 0, velScale: 0.84 },
      ],
    ],
  },
];

export function selectProgression(
  mode: ModeName,
  valence: number,
  tension: number,
  style: MusicalStyleId,
  rng: SeededRandom,
  excludeId?: string,
): HarmonicProgression {
  const family: 'minor' | 'major' = isMinorMode(mode) ? 'minor' : 'major';
  let candidates = HARMONIC_PROGRESSIONS.filter(
    (p) => (p.family === family || p.family === 'modal') && p.id !== excludeId,
  );
  if (candidates.length === 0) {
    candidates = HARMONIC_PROGRESSIONS.filter((p) => p.id !== excludeId);
  }

  const styled = candidates.filter((p) => p.styles.includes(style));
  const pool = styled.length > 0 ? styled : candidates;

  // Score softly by emotional mood match so literature shapes the actual harmonic story
  const scored = pool.map((p) => {
    let w = 1;
    if (tension > 0.48 && (p.mood === 'dramatic' || p.mood === 'searching')) w += 1.6;
    if (valence > 0.25 && (p.mood === 'luminous' || p.mood === 'serene')) w += 1.5;
    if (valence < -0.1 && (p.mood === 'wistful' || p.mood === 'dramatic' || p.mood === 'searching')) w += 1.4;
    return { p, w };
  });

  const total = scored.reduce((a, b) => a + b.w, 0);
  let r = rng.next() * total;
  for (const s of scored) {
    r -= s.w;
    if (r <= 0) return s.p;
  }
  return scored[0].p;
}

export function selectMelodicPhrase(
  style: MusicalStyleId,
  tension: number,
  valence: number,
  rng: SeededRandom,
  excludeId?: string,
): MelodicPhraseTemplate {
  let pool = MELODIC_PHRASE_TEMPLATES.filter((t) => t.id !== excludeId);

  if (style === 'minimalist' || style === 'romantic') {
    const preferred = pool.filter(
      (t) => t.aesthetic === 'glass' || t.aesthetic === 'nyman' || t.aesthetic === 'richter',
    );
    if (preferred.length > 0) {
      pool = preferred;
      if (tension > 0.46 || valence < -0.22) {
        const dramatic = pool.filter((t) => t.aesthetic === 'nyman' || t.aesthetic === 'richter');
        if (dramatic.length > 0) return rng.pick(dramatic);
      }
    }
  } else if (style === 'ambient') {
    const p = pool.filter((t) => t.aesthetic === 'richter' || t.aesthetic === 'impressionist');
    if (p.length > 0) return rng.pick(p);
  } else if (style === 'impressionist') {
    const p = pool.filter((t) => t.aesthetic === 'impressionist' || t.aesthetic === 'richter');
    if (p.length > 0) return rng.pick(p);
  } else if (style === 'classical' || style === 'baroque') {
    const p = pool.filter((t) => t.aesthetic === 'classical' || t.aesthetic === 'nyman');
    if (p.length > 0) return rng.pick(p);
  } else if (style === 'soft-jazz') {
    const p = pool.filter((t) => t.aesthetic === 'jazz' || t.aesthetic === 'impressionist');
    if (p.length > 0) return rng.pick(p);
  }

  return rng.pick(pool.length > 0 ? pool : MELODIC_PHRASE_TEMPLATES);
}

/**
 * Builds rich, consonant, style-authentic chord tones with explicit bass inversions
 * and lush add9 / sus2 / sus4 / maj7 / m9 colors.
 */
export function buildScaleDegreePcs(
  tonicPc: number,
  mode: ModeName,
  degree: number,
  complexity: number,
  style: MusicalStyleId,
  tension: number,
  options?: {
    bassOffset?: number;
    color?: ChordColorHint;
    harmonicMinorV?: boolean;
  },
): { pcs: number[]; bassPc: number; quality: string; rootPc: number } {
  const scale = MODE_INTERVALS[mode];
  const n = scale.length;
  const pickDeg = (offset: number) => (tonicPc + scale[(degree + offset) % n]) % 12;

  let r = pickDeg(0);
  let third = pickDeg(2);
  let fifth = pickDeg(4);
  const seventh = pickDeg(6);
  const ninth = pickDeg(1);
  const eleventh = pickDeg(3);

  // Prevent jarring diminished chords inside flowing Lydian (#iv°) and Mixolydian (iii°) cycles
  if (mode === 'lydian' && degree === 3) {
    // Ground IV back on the warm natural major subdominant (e.g. Bbmaj7 in F)
    r = (tonicPc + 5) % 12;
    third = (r + 4) % 12;
    fifth = (r + 7) % 12;
  } else if (mode === 'mixolydian' && degree === 2) {
    // Ground iii back on the pure minor mediant (e.g. Am7 in F)
    third = (r + 3) % 12;
    fifth = (r + 7) % 12;
  } else if (mode === 'dorian' && degree === 5) {
    // Smooth vi chord into warm natural minor/submediant rather than diminished
    r = (tonicPc + 8) % 12;
    third = (r + 4) % 12;
    fifth = (r + 7) % 12;
  }

  // Expressive harmonic-minor V chord at minor phrase turnarounds (e.g. E major in A minor)
  if (options?.harmonicMinorV && degree === 4 && isMinorMode(mode)) {
    third = (r + 4) % 12;
  }

  const thirdInt = (third - r + 12) % 12;
  const fifthInt = (fifth - r + 12) % 12;
  const sevInt = (seventh - r + 12) % 12;

  const isMinor = thirdInt === 3;
  const isDim = fifthInt === 6;

  // Bass pitch class honors slash-chord inversions for smooth descending/ascending bass lines!
  const bassPc = options?.bassOffset !== undefined ? pickDeg(options.bassOffset) : r;

  let pcs: number[] = isDim ? [r, ninth, fifth] : [r, third, fifth];
  let quality = isDim ? 'sus2' : isMinor ? 'm' : '';

  const hint = options?.color;

  if (hint === 'clean') {
    // Preserve pure, open Glass/Nyman triads when requested explicitly
    pcs = isDim ? [r, ninth, fifth] : [r, third, fifth];
    quality = isDim ? 'sus2' : isMinor ? 'm' : '';
  } else if (hint === 'sus2') {
    pcs = [r, ninth, fifth];
    quality = 'sus2';
  } else if (hint === 'sus4') {
    pcs = [r, eleventh, fifth];
    quality = 'sus4';
  } else if (hint === 'open5') {
    pcs = [r, fifth, ninth];
    quality = '5(add9)';
  } else if (hint === 'add9' && !isDim) {
    pcs = [r, third, fifth, ninth];
    quality = isMinor ? 'm(add9)' : 'add9';
  } else if (hint === 'maj7' && !isDim) {
    if (isMinor) {
      // Never produce harsh m(maj7) accidentally; use luminous m9/m7 instead
      pcs = [r, third, fifth, seventh];
      quality = 'm7';
    } else {
      pcs = [r, third, fifth, (r + 11) % 12];
      quality = 'maj7';
    }
  } else if (hint === 'm7' && !isDim) {
    pcs = [r, third, fifth, seventh];
    quality = isMinor ? 'm7' : sevInt === 11 ? 'maj7' : '7';
  } else if (hint === 'm9' && !isDim) {
    pcs = [r, third, fifth, seventh, ninth];
    quality = isMinor ? 'm9' : 'maj9';
  } else {
    // Fallback automatic enrichment respecting style & complexity
    const wantSeventh =
      style === 'soft-jazz' ||
      style === 'impressionist' ||
      style === 'romantic' ||
      complexity > 0.45 ||
      tension > 0.42;

    if (wantSeventh && !isDim) {
      pcs.push(seventh);
      quality = isMinor ? 'm7' : sevInt === 11 ? 'maj7' : '7';
    }

    if (
      (style === 'impressionist' || style === 'soft-jazz' || style === 'ambient' || complexity > 0.68) &&
      !isDim
    ) {
      if (style === 'ambient') {
        pcs = [r, fifth, ninth];
        quality = 'add9(no3)';
      } else if (style === 'soft-jazz') {
        pcs = [third, fifth, seventh, ninth];
        quality = isMinor ? 'm9' : sevInt === 11 ? 'maj9' : '9';
      } else {
        pcs.push(ninth);
        quality = isMinor ? 'm9' : sevInt === 11 ? 'maj9' : 'add9';
      }
    }
  }

  // Format slash-chord label when inverted
  if (bassPc !== r) {
    quality = `${quality}/${NOTE_NAMES[bassPc]}`;
  }

  return { pcs, bassPc, quality, rootPc: r };
}

/**
 * Builds an open, glistening Yamaha C5 arpeggio voicing spanning roughly C3–G4
 * with wide resonant lower intervals (fifth/octave) and shimmering upper third/ninth.
 * Avoids muddy adjacent-semitone clusters in the left hand!
 */
export function buildOpenArpeggioVoicing(
  rootPc: number,
  pcs: number[],
  bassPc: number,
  centerLow = 48, // C3
): number[] {
  const unique = Array.from(new Set(pcs));
  const thirdPc = unique.find((pc) => ((pc - rootPc + 12) % 12) === 3 || ((pc - rootPc + 12) % 12) === 4) ?? unique[1] ?? rootPc;
  const fifthPc = unique.find((pc) => ((pc - rootPc + 12) % 12) === 7) ?? unique[2] ?? rootPc;
  const colorPc =
    unique.find((pc) => {
      const iv = (pc - rootPc + 12) % 12;
      return iv === 2 || iv === 5 || iv === 10 || iv === 11;
    }) ?? rootPc;

  // Anchor lowest rolling pitch right near C3 (48..55)
  let low = centerLow + ((bassPc - (centerLow % 12) + 12) % 12);
  while (low > 55) low -= 12;
  while (low < 45) low += 12;

  // Open fifth above bass or root
  let p2 = low + ((fifthPc - bassPc + 12) % 12);
  if (p2 - low < 5) p2 += 12;
  if (p2 - low > 10) p2 -= 0;

  // Singing inner octave / color note (9th, sus4, or root octave)
  let p3 = low + 12;
  if (colorPc !== bassPc && ((colorPc - rootPc + 12) % 12) === 2) {
    // Add9 warmth placed a major ninth above root (~60..69)
    let cand = low + ((colorPc - bassPc + 12) % 12);
    while (cand <= p2 + 2) cand += 12;
    if (cand <= 72) p3 = cand;
  } else if (bassPc === rootPc) {
    p3 = low + 12;
  } else {
    let cand = low + ((rootPc - bassPc + 12) % 12);
    while (cand <= p2 + 1) cand += 12;
    p3 = cand;
  }

  // Upper lyrical third/tenth (classic Glass & Nyman sparkling right/thumb interval!)
  let p4 = p3 + ((thirdPc - (p3 % 12) + 12) % 12);
  if (p4 <= p3 + 1) p4 += 12;
  while (p4 > 74) p4 -= 12;
  if (p4 <= p2) p4 += 12;

  // Ensure crisp ascending order and no muddy minor seconds
  const out = Array.from(new Set([low, p2, p3, p4])).sort((a, b) => a - b);
  return out.length >= 3 ? out : [low, low + 7, low + 12, low + 16];
}

/**
 * Smooth minimal-motion voice-leading solver for block/rolled inner harmonies.
 */
export function voiceLeadChord(
  pcs: number[],
  prevVoicing: number[],
  targetCenter = 60,
): number[] {
  const uniquePcs = Array.from(new Set(pcs)).slice(0, 4);
  if (uniquePcs.length === 0) return [60, 64, 67];

  const baseAnchor =
    prevVoicing.length > 0
      ? prevVoicing.reduce((a, b) => a + b, 0) / prevVoicing.length
      : targetCenter;
  const clampedCenter = Math.max(54, Math.min(68, baseAnchor * 0.65 + targetCenter * 0.35));

  const voiced: number[] = [];

  for (let i = 0; i < uniquePcs.length; i++) {
    const pc = uniquePcs[i];
    const ref = prevVoicing[i] !== undefined ? prevVoicing[i] : clampedCenter + (i - 1.5) * 4.5;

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

  // Enforce clean open spacing so lower voices never sound muddy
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
 * Legacy helper retained for compatibility with external callers/tests.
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
    0: [[5, 0.32], [3, 0.28], [2, 0.16], [6, 0.14], [4, 0.1]],
    1: [[4, 0.38], [5, 0.22], [3, 0.2], [0, 0.1], [2, 0.1]],
    2: [[5, 0.4], [3, 0.26], [6, 0.16], [4, 0.1], [0, 0.08]],
    3: [[0, 0.2], [4, 0.28], [6, 0.2], [5, 0.18], [1, 0.14]],
    4: [[0, 0.28], [5, 0.32], [3, 0.18], [2, 0.12], [1, 0.1]],
    5: [[3, 0.34], [2, 0.22], [1, 0.18], [4, 0.14], [0, 0.12]],
    6: [[2, 0.36], [5, 0.26], [0, 0.18], [3, 0.12], [4, 0.08]],
  };

  const candidates = transitions[currentDegree % 7] || transitions[0];
  const weights: Array<{ deg: number; w: number }> = [];

  for (const [deg, baseW] of candidates) {
    let w = baseW;
    if (deg === 0 && currentDegree === 4) {
      w *= 1 - cadenceAvoidance * 0.6;
    }
    if (style === 'minimalist' && (deg === 5 || deg === 3 || deg === 2 || deg === 6)) w *= 1.35;
    if (valence > 0.2 && (deg === 3 || deg === 4 || deg === 0)) w *= 1.15;
    if (tension > 0.45 && (deg === 5 || deg === 1 || deg === 2)) w *= 1.25;

    const repeatCount = recentDegrees.slice(-4).filter((d) => d === deg).length;
    if (repeatCount > 0) w *= Math.pow(0.42, repeatCount);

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
  if (valence < -0.18 && tension > 0.45) return 'minor';
  if (valence < -0.08) return 'aeolian';
  if (valence > 0.16) return isMinorMode(baseMode) ? 'dorian' : 'major';
  return baseMode === 'lydian' || baseMode === 'mixolydian' ? 'major' : baseMode;
}

export function chooseBassMidi(rootPc: number, lowBound = 33, highBound = 47): number {
  let m = 36 + rootPc;
  while (m < lowBound) m += 12;
  while (m > highBound) m -= 12;
  return m;
}
