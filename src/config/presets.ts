import type {
  DurationModeId,
  EngineSettings,
  ListeningModeId,
  MusicalStyleId,
} from '../types/domain.ts';

export interface StyleMeta {
  id: MusicalStyleId;
  label: string;
  note: string;
  defaultTempo: number;
  reverbMix: number;
  feltCutoffHz: number;
  swing: number;
}

export const MUSICAL_STYLES: StyleMeta[] = [
  {
    id: 'impressionist',
    label: 'Impressionist',
    note: 'Open ninths, Lydian shimmer, and floating pedal resonance.',
    defaultTempo: 60,
    reverbMix: 0.48,
    feltCutoffHz: 2600,
    swing: 0.02,
  },
  {
    id: 'classical',
    label: 'Classical',
    note: 'Transparent phrasing, balanced Alberti motion, and poised harmony.',
    defaultTempo: 68,
    reverbMix: 0.34,
    feltCutoffHz: 3200,
    swing: 0.0,
  },
  {
    id: 'romantic',
    label: 'Romantic',
    note: 'Rolled left-hand voicings, cantabile inner lines, and gentle rubato.',
    defaultTempo: 62,
    reverbMix: 0.44,
    feltCutoffHz: 2800,
    swing: 0.01,
  },
  {
    id: 'minimalist',
    label: 'Minimalist',
    note: 'Slowly shifting harmonic cells and meditative additive patterns.',
    defaultTempo: 66,
    reverbMix: 0.42,
    feltCutoffHz: 2500,
    swing: 0.0,
  },
  {
    id: 'ambient',
    label: 'Ambient',
    note: 'Felt-damped sustain clouds, wide intervals, and deep stillness.',
    defaultTempo: 50,
    reverbMix: 0.58,
    feltCutoffHz: 1900,
    swing: 0.0,
  },
  {
    id: 'soft-jazz',
    label: 'Soft Jazz',
    note: 'Rootless quartet voicings, soft extensions, and warm subtle swing.',
    defaultTempo: 64,
    reverbMix: 0.36,
    feltCutoffHz: 2700,
    swing: 0.14,
  },
  {
    id: 'baroque',
    label: 'Baroque Counterpoint',
    note: 'Three independent melodic voices with poised suspensions.',
    defaultTempo: 70,
    reverbMix: 0.32,
    feltCutoffHz: 3100,
    swing: 0.0,
  },
];

export interface ListeningModePreset {
  id: ListeningModeId;
  label: string;
  description: string;
  overrides: Pick<
    EngineSettings,
    | 'intensity'
    | 'harmonicComplexity'
    | 'melodicProminence'
    | 'rhythmicDensity'
    | 'polyphonicRichness'
    | 'silenceAmount'
  >;
  // Hard non-intrusive ceilings enforced regardless of novel drama
  maxVelocity: number;
  maxTensionDissonance: number;
  maxBpmDelta: number;
  cadenceAvoidance: number; // 0..1
}

export const LISTENING_MODES: ListeningModePreset[] = [
  {
    id: 'deep-focus',
    label: 'Deep focus',
    description: 'Ultra-restrained dynamics, soft felt timbre, no sudden turns.',
    overrides: {
      intensity: 0.32,
      harmonicComplexity: 0.48,
      melodicProminence: 0.28,
      rhythmicDensity: 0.28,
      polyphonicRichness: 0.48,
      silenceAmount: 0.44,
    },
    maxVelocity: 0.44,
    maxTensionDissonance: 0.32,
    maxBpmDelta: 3,
    cadenceAvoidance: 0.85,
  },
  {
    id: 'reading',
    label: 'Reading',
    description: 'Warm, even phrasing that follows narrative mood softly.',
    overrides: {
      intensity: 0.42,
      harmonicComplexity: 0.56,
      melodicProminence: 0.42,
      rhythmicDensity: 0.38,
      polyphonicRichness: 0.58,
      silenceAmount: 0.34,
    },
    maxVelocity: 0.52,
    maxTensionDissonance: 0.44,
    maxBpmDelta: 5,
    cadenceAvoidance: 0.72,
  },
  {
    id: 'relaxation',
    label: 'Relaxation',
    description: 'Spacious pauses, slower pulse, mellow low-register warmth.',
    overrides: {
      intensity: 0.28,
      harmonicComplexity: 0.42,
      melodicProminence: 0.3,
      rhythmicDensity: 0.22,
      polyphonicRichness: 0.42,
      silenceAmount: 0.54,
    },
    maxVelocity: 0.4,
    maxTensionDissonance: 0.24,
    maxBpmDelta: 2,
    cadenceAvoidance: 0.9,
  },
  {
    id: 'active-listening',
    label: 'Active listening',
    description: 'Full expressive nuance, richer counterpoint, clear motif arcs.',
    overrides: {
      intensity: 0.64,
      harmonicComplexity: 0.74,
      melodicProminence: 0.66,
      rhythmicDensity: 0.58,
      polyphonicRichness: 0.76,
      silenceAmount: 0.22,
    },
    maxVelocity: 0.72,
    maxTensionDissonance: 0.68,
    maxBpmDelta: 8,
    cadenceAvoidance: 0.45,
  },
];

export interface DurationOption {
  id: DurationModeId;
  label: string;
  shortLabel: string;
  seconds: number; // 0 means dynamic (full-novel or continuous)
}

export const DURATION_OPTIONS: DurationOption[] = [
  { id: '30m', label: '30 minutes', shortLabel: '30 min', seconds: 1800 },
  { id: '1h', label: '1 hour', shortLabel: '1 hr', seconds: 3600 },
  { id: '2h', label: '2 hours', shortLabel: '2 hr', seconds: 7200 },
  { id: '4h', label: '4 hours', shortLabel: '4 hr', seconds: 14400 },
  { id: '8h', label: '8 hours', shortLabel: '8 hr', seconds: 28800 },
  { id: 'full-novel', label: 'Full novel', shortLabel: 'Full novel', seconds: 0 },
  { id: 'continuous-library', label: 'Continuous library', shortLabel: 'Continuous', seconds: 0 },
];

export const DEFAULT_SETTINGS: EngineSettings = {
  volume: 0.72,
  style: 'impressionist',
  listeningMode: 'deep-focus',
  durationMode: '2h',
  intensity: 0.34,
  harmonicComplexity: 0.52,
  melodicProminence: 0.32,
  rhythmicDensity: 0.3,
  polyphonicRichness: 0.52,
  musicalNovelty: 0.48,
  tempo: 60,
  silenceAmount: 0.4,
  progressionRate: 1.0,
  literaryInfluence: 0.78,
  seed: '',
};

export function getStyleMeta(id: MusicalStyleId): StyleMeta {
  return MUSICAL_STYLES.find((s) => s.id === id) || MUSICAL_STYLES[0];
}

export function getListeningModePreset(id: ListeningModeId): ListeningModePreset {
  return LISTENING_MODES.find((m) => m.id === id) || LISTENING_MODES[0];
}

export function getTargetDurationSeconds(
  mode: DurationModeId,
  bookReadingHours: number,
): number {
  const found = DURATION_OPTIONS.find((d) => d.id === mode);
  if (found && found.seconds > 0) return found.seconds;
  if (mode === 'full-novel') {
    return Math.max(3600, Math.round(bookReadingHours * 3600));
  }
  return 14400; // per-book cycle length inside continuous library mode
}
