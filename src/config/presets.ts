import type {
  DurationModeId,
  EngineSettings,
  ListeningModeId,
  MusicalStyleId,
  PianoQualityId,
} from '../types/domain.ts';

export interface PianoQualityMeta {
  id: PianoQualityId;
  label: string;
  layersLabel: string;
  sizeLabel: string;
  description: string;
  velocityLayers: Array<'v2' | 'v5' | 'v8' | 'v11' | 'v14'>;
  maxVoicesDesktop: number;
  maxVoicesMobile: number;
}

export const PIANO_QUALITIES: PianoQualityMeta[] = [
  {
    id: 'lightweight',
    label: 'Lightweight',
    layersLabel: '1 velocity layer',
    sizeLabel: '0.7 MB',
    description: 'Fastest loading and lowest RAM for older phones and limited connections.',
    velocityLayers: ['v5'],
    maxVoicesDesktop: 22,
    maxVoicesMobile: 16,
  },
  {
    id: 'standard',
    label: 'Standard',
    layersLabel: '3 velocity layers',
    sizeLabel: '2.2 MB',
    description: 'Balanced Yamaha C5 dynamics and memory use; default on mobile devices.',
    velocityLayers: ['v2', 'v5', 'v8'],
    maxVoicesDesktop: 34,
    maxVoicesMobile: 24,
  },
  {
    id: 'high',
    label: 'High quality',
    layersLabel: '5 velocity layers',
    sizeLabel: '3.6 MB',
    description: 'Full five-layer Yamaha C5 timbre nuance across pianissimo to forte.',
    velocityLayers: ['v2', 'v5', 'v8', 'v11', 'v14'],
    maxVoicesDesktop: 44,
    maxVoicesMobile: 30,
  },
];

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
}

export function getDefaultPianoQuality(): PianoQualityId {
  // Standard (3 velocity layers) is the default on supported mobile devices and balanced everywhere
  return 'standard';
}

export function getPianoQualityMeta(id: PianoQualityId): PianoQualityMeta {
  return PIANO_QUALITIES.find((q) => q.id === id) || PIANO_QUALITIES[1];
}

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
    id: 'minimalist',
    label: 'Cinematic Minimalism',
    note: 'Flowing arpeggios and lyrical phrases inspired by Glass, Nyman & Richter.',
    defaultTempo: 74,
    reverbMix: 0.44,
    feltCutoffHz: 2800,
    swing: 0.0,
  },
  {
    id: 'impressionist',
    label: 'Impressionist',
    note: 'Open ninths, Lydian shimmer, and liquid harp-like broken chords.',
    defaultTempo: 68,
    reverbMix: 0.48,
    feltCutoffHz: 2700,
    swing: 0.015,
  },
  {
    id: 'romantic',
    label: 'Romantic',
    note: 'Sweeping nocturne arpeggios, singing inner lines, and gentle rubato.',
    defaultTempo: 68,
    reverbMix: 0.45,
    feltCutoffHz: 2900,
    swing: 0.01,
  },
  {
    id: 'classical',
    label: 'Classical',
    note: 'Balanced 8th-note Alberti motion and poised antecedent-consequent phrasing.',
    defaultTempo: 76,
    reverbMix: 0.34,
    feltCutoffHz: 3200,
    swing: 0.0,
  },
  {
    id: 'ambient',
    label: 'Ambient',
    note: 'Felt-damped sustain clouds, slow evolving intervals, and serene stillness.',
    defaultTempo: 56,
    reverbMix: 0.56,
    feltCutoffHz: 2100,
    swing: 0.0,
  },
  {
    id: 'soft-jazz',
    label: 'Soft Jazz',
    note: 'Rootless quartet voicings, soft extensions, and warm subtle swing.',
    defaultTempo: 70,
    reverbMix: 0.36,
    feltCutoffHz: 2800,
    swing: 0.14,
  },
  {
    id: 'baroque',
    label: 'Baroque Counterpoint',
    note: 'Interweaving contrapuntal 8th-note voices with poised suspensions.',
    defaultTempo: 78,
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
    description: 'Flowing felt piano arpeggios, restrained dynamics, no sudden turns.',
    overrides: {
      intensity: 0.42,
      harmonicComplexity: 0.52,
      melodicProminence: 0.48,
      rhythmicDensity: 0.5,
      polyphonicRichness: 0.6,
      silenceAmount: 0.18,
    },
    maxVelocity: 0.52,
    maxTensionDissonance: 0.38,
    maxBpmDelta: 3,
    cadenceAvoidance: 0.72,
  },
  {
    id: 'reading',
    label: 'Reading',
    description: 'Warm, lyrical phrasing that follows narrative mood softly.',
    overrides: {
      intensity: 0.5,
      harmonicComplexity: 0.58,
      melodicProminence: 0.58,
      rhythmicDensity: 0.56,
      polyphonicRichness: 0.66,
      silenceAmount: 0.16,
    },
    maxVelocity: 0.58,
    maxTensionDissonance: 0.48,
    maxBpmDelta: 5,
    cadenceAvoidance: 0.6,
  },
  {
    id: 'relaxation',
    label: 'Relaxation',
    description: 'Luminous slow waves, gentle breathing phrases, mellow warmth.',
    overrides: {
      intensity: 0.34,
      harmonicComplexity: 0.46,
      melodicProminence: 0.4,
      rhythmicDensity: 0.36,
      polyphonicRichness: 0.52,
      silenceAmount: 0.28,
    },
    maxVelocity: 0.46,
    maxTensionDissonance: 0.28,
    maxBpmDelta: 2,
    cadenceAvoidance: 0.82,
  },
  {
    id: 'active-listening',
    label: 'Active listening',
    description: 'Full expressive film-score nuance, cantabile octaves, clear motif arcs.',
    overrides: {
      intensity: 0.68,
      harmonicComplexity: 0.74,
      melodicProminence: 0.74,
      rhythmicDensity: 0.68,
      polyphonicRichness: 0.8,
      silenceAmount: 0.12,
    },
    maxVelocity: 0.74,
    maxTensionDissonance: 0.7,
    maxBpmDelta: 8,
    cadenceAvoidance: 0.4,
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
  compositionEngine: 'classic',
  volume: 0.74,
  style: 'minimalist',
  listeningMode: 'deep-focus',
  durationMode: '2h',
  intensity: 0.44,
  harmonicComplexity: 0.54,
  melodicProminence: 0.5,
  rhythmicDensity: 0.52,
  polyphonicRichness: 0.62,
  musicalNovelty: 0.46,
  tempo: 74,
  silenceAmount: 0.18,
  progressionRate: 1.0,
  literaryInfluence: 0.78,
  seed: '',
  pianoQuality: getDefaultPianoQuality(),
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
