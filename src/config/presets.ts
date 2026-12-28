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
    id: 'developmental',
    label: 'Developmental Minimalism',
    note: 'Independent four-voice polyphony, evolving motifs, and non-repeating literary harmony.',
    defaultTempo: 68,
    reverbMix: 0.45,
    feltCutoffHz: 2850,
    swing: 0.0,
  },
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
    | 'thematicDevelopment'
    | 'rhythmicIndependence'
    | 'structuralPredictability'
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
    description: 'High compositional sophistication held at whisper-soft, unobtrusive dynamics.',
    overrides: {
      intensity: 0.34,
      harmonicComplexity: 0.68,
      melodicProminence: 0.38,
      rhythmicDensity: 0.44,
      polyphonicRichness: 0.72,
      thematicDevelopment: 0.76,
      rhythmicIndependence: 0.68,
      structuralPredictability: 0.28,
      silenceAmount: 0.24,
    },
    maxVelocity: 0.48,
    maxTensionDissonance: 0.48,
    maxBpmDelta: 3.5,
    cadenceAvoidance: 0.78,
  },
  {
    id: 'reading',
    label: 'Reading',
    description: 'Warm, evolving counterpoint that mirrors narrative arcs gently.',
    overrides: {
      intensity: 0.44,
      harmonicComplexity: 0.74,
      melodicProminence: 0.52,
      rhythmicDensity: 0.5,
      polyphonicRichness: 0.76,
      thematicDevelopment: 0.8,
      rhythmicIndependence: 0.72,
      structuralPredictability: 0.25,
      silenceAmount: 0.2,
    },
    maxVelocity: 0.56,
    maxTensionDissonance: 0.56,
    maxBpmDelta: 5,
    cadenceAvoidance: 0.68,
  },
  {
    id: 'relaxation',
    label: 'Relaxation',
    description: 'Spacious harmonic drift, soft delayed resolutions, and mellow warmth.',
    overrides: {
      intensity: 0.28,
      harmonicComplexity: 0.6,
      melodicProminence: 0.34,
      rhythmicDensity: 0.32,
      polyphonicRichness: 0.58,
      thematicDevelopment: 0.64,
      rhythmicIndependence: 0.54,
      structuralPredictability: 0.36,
      silenceAmount: 0.34,
    },
    maxVelocity: 0.44,
    maxTensionDissonance: 0.36,
    maxBpmDelta: 2.5,
    cadenceAvoidance: 0.85,
  },
  {
    id: 'active-listening',
    label: 'Active listening',
    description: 'Full expressive nuance, vivid thematic transformations, and rich four-voice interplay.',
    overrides: {
      intensity: 0.66,
      harmonicComplexity: 0.86,
      melodicProminence: 0.72,
      rhythmicDensity: 0.64,
      polyphonicRichness: 0.88,
      thematicDevelopment: 0.92,
      rhythmicIndependence: 0.84,
      structuralPredictability: 0.18,
      silenceAmount: 0.14,
    },
    maxVelocity: 0.74,
    maxTensionDissonance: 0.76,
    maxBpmDelta: 8,
    cadenceAvoidance: 0.42,
  },
];

export interface DurationOption {
  id: DurationModeId;
  label: string;
  shortLabel: string;
  seconds: number;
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
  volume: 0.74,
  style: 'developmental',
  listeningMode: 'deep-focus',
  durationMode: '2h',
  intensity: 0.36, // Gentle & unobtrusive by default
  harmonicComplexity: 0.72, // Rich even when quiet!
  melodicProminence: 0.44,
  rhythmicDensity: 0.46,
  polyphonicRichness: 0.74, // Sophisticated independent voices even when soft
  musicalNovelty: 0.62,
  thematicDevelopment: 0.78,
  rhythmicIndependence: 0.7,
  structuralPredictability: 0.26, // Variable-length asymmetric phrasing
  tempo: 68,
  silenceAmount: 0.22,
  progressionRate: 1.0,
  literaryInfluence: 0.82,
  seed: '',
  pianoQuality: getDefaultPianoQuality(),
  engineMode: 'neural-enhanced',
  neuralTemperature: 0.92,
};

export interface EngineModeMeta {
  id: 'neural-enhanced' | 'classic' | 'experimental';
  label: string;
  shortLabel: string;
  description: string;
  implementationNote: string;
}

export const ENGINE_MODES: EngineModeMeta[] = [
  {
    id: 'neural-enhanced',
    label: 'Neural Enhanced',
    shortLabel: 'Neural Enhanced',
    description:
      'Google Magenta ImprovRNN (5.4 MB, Apache-2.0) generates chord-conditioned melodies inside a background worker, paired with Silent Chapters harmony and automatic Classic fallback.',
    implementationNote: 'Fully implemented · cached locally after first download',
  },
  {
    id: 'classic',
    label: 'Classic',
    shortLabel: 'Classic',
    description:
      'Original zero-download procedural composition engine including Developmental Minimalism, Cinematic Minimalism, and all six classical styles.',
    implementationNote: 'Fully implemented · instant offline playback',
  },
  {
    id: 'experimental',
    label: 'Experimental',
    shortLabel: 'Experimental',
    description:
      'Explores expanded neural candidate search and higher polyphonic variation. Documents optional SkyTNT Q4 ONNX (143 MB) feasibility without forcing mobile downloads.',
    implementationNote: 'Expanded ImprovRNN live · SkyTNT 143 MB ONNX opt-in only',
  },
];

export function getEngineModeMeta(id: 'neural-enhanced' | 'classic' | 'experimental'): EngineModeMeta {
  return ENGINE_MODES.find((e) => e.id === id) || ENGINE_MODES[0];
}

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
  return 14400;
}
