export type MusicalStyleId =
  | 'developmental'
  | 'minimalist'
  | 'classical'
  | 'romantic'
  | 'impressionist'
  | 'ambient'
  | 'soft-jazz'
  | 'baroque';

export type ListeningModeId =
  | 'deep-focus'
  | 'reading'
  | 'relaxation'
  | 'active-listening';

export type DurationModeId =
  | '30m'
  | '1h'
  | '2h'
  | '4h'
  | '8h'
  | 'full-novel'
  | 'continuous-library';

export type EngineModeId = 'neural-enhanced' | 'classic' | 'experimental';

export type NeuralModelStatus =
  | 'idle'
  | 'downloading'
  | 'initializing'
  | 'ready'
  | 'fallback'
  | 'error'
  | 'opt-in-required';

export type NeuralSourceId =
  | 'magenta-improv-rnn'
  | 'classic-fallback'
  | 'classic-procedural'
  | 'skytnt-experimental';

/**
 * Comparison Mode conditions:
 *  A = Classic procedural engine (baseline)
 *  B = Neural Enhanced without literary influence
 *  C = Neural Enhanced guided by the novel
 *  D = Experimental engine pathway (optional)
 */
export type ExperimentCondition = 'A' | 'B' | 'C' | 'D';

export type PianoQualityId = 'lightweight' | 'standard' | 'high';

export type SampleLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export type DevelopmentalTextureId =
  | 'flowing-arpeggios'
  | 'gentle-counterpoint'
  | 'sustained-chordal'
  | 'independent-melodies'
  | 'irregular-broken'
  | 'sparse-contemplative'
  | 'rich-polyphonic';

export type PlayerModeId = 'cinema' | 'gallery' | 'classic';

export type PaintingMood =
  | 'serene'
  | 'romantic'
  | 'suspenseful'
  | 'dramatic'
  | 'reflective'
  | 'resolution';

export type ExcerptSpeedId = 'slow' | 'medium' | 'brisk';
export type ExcerptSizeId = 'sm' | 'md' | 'lg' | 'xl';

export interface PaintingItem {
  id: string;
  title: string;
  artist: string;
  date: string;
  institution: string;
  license: string;
  source: string;
  sourceUrl: string;
  imageUrl: string;
  width: number;
  height: number;
  aspectRatio: number;
  orientation: 'landscape' | 'portrait' | 'square';
  mood: PaintingMood;
  toneHex: string;
}

export type PaintingsCatalog = Record<string, PaintingItem[]>;

export interface CinemaPreferences {
  excerptSpeed: ExcerptSpeedId;
  excerptSize: ExcerptSizeId;
  transitionSeconds: number; // 10..30s crossfade
  holdSeconds: number; // 60..180s per painting
  ambientMotes: boolean;
  syncToNarrative: boolean;
  reducedMotionOverride: boolean;
}

export interface BookAttribution {
  source: string;
  gutenbergId?: number;
  translator?: string;
  editionYear: string;
  publicDomainStatus: string;
  licenseNote: string;
}

export interface BookCoverTheme {
  clothHex: string;
  spineHex: string;
  foilHex: string;
  inkHex: string;
  imagePath?: string;
  svgMotif?: 'marsh-lantern' | 'moor-arch' | 'walden-pine' | 'monte-cristo-sea';
}

export interface ChapterMarker {
  index: number;
  title: string;
  startProgress: number; // 0..1
  endProgress: number; // 0..1
  windowStart: number;
  windowEnd: number;
  wordCount: number;
}

/**
 * Compact normalized features per overlapping analysis window.
 * Micro: sentenceLength, punctuationDensity, lexicalDiversity, linguisticRhythm, wordFrequencyRarity, syntacticComplexity
 * Meso: valence, intensity, tension, dialogueFreq, descriptiveDensity, characterRecurrence, settingShift
 * Macro: macroValence, macroTension, thematicCoherence, arcPhase, harmonicComplexityTarget, densityTarget
 */
export interface AnalysisWindow {
  idx: number;
  chapterIndex: number;
  progress: number; // 0..1 midpoint
  // Micro (0..1 except valence -1..1)
  sentenceLength: number;
  punctuationDensity: number;
  lexicalDiversity: number;
  linguisticRhythm: number;
  wordRarity: number;
  syntacticComplexity: number;
  // Meso
  valence: number; // -1..1
  intensity: number; // 0..1
  tension: number; // 0..1
  dialogueFreq: number; // 0..1
  descriptiveDensity: number; // 0..1
  characterRecurrence: number; // 0..1
  settingShift: number; // 0..1
  // Macro (broadly smoothed)
  macroValence: number; // -1..1
  macroTension: number; // 0..1
  thematicNovelty: number; // 0..1
  // Musical translation targets (smoothed baselines)
  harmonicComplexity: number; // 0..1
  musicalDensity: number; // 0..1
  // Literary metadata for inspection
  dominantTheme: string;
  topMotifWord: string;
  excerpt: string;
}

export interface BookProfileSummary {
  avgValence: number;
  avgTension: number;
  avgComplexity: number;
  avgDialogue: number;
  avgDescriptive: number;
  suggestedTonicPc: number; // 0..11
  suggestedMode: 'major' | 'minor' | 'dorian' | 'lydian' | 'aeolian' | 'mixolydian';
  dominantCharacters: string[];
  themePalette: string[];
}

export interface BookCatalogItem {
  id: string;
  title: string;
  author: string;
  year: number;
  shortNote: string;
  wordCount: number;
  chapterCount: number;
  windowCount: number;
  readingHoursEstimate: number;
  attribution: BookAttribution;
  cover: BookCoverTheme;
  summary: BookProfileSummary;
  dataUrl?: string;
  isUserImported?: boolean;
}

export interface AnalyzedBook extends BookCatalogItem {
  chapters: ChapterMarker[];
  windows: AnalysisWindow[];
}

export interface EngineSettings {
  volume: number; // 0..1
  style: MusicalStyleId;
  listeningMode: ListeningModeId;
  durationMode: DurationModeId;
  intensity: number; // 0..1 — strictly independent from musical complexity
  harmonicComplexity: number; // 0..1 (Harmonic richness)
  melodicProminence: number; // 0..1
  rhythmicDensity: number; // 0..1
  polyphonicRichness: number; // 0..1 (Polyphonic complexity)
  musicalNovelty: number; // 0..1
  thematicDevelopment: number; // 0..1
  rhythmicIndependence: number; // 0..1
  structuralPredictability: number; // 0..1 (low = asymmetric evolving, high = clearer periodicity)
  tempo: number; // BPM 42..112
  silenceAmount: number; // 0..1
  progressionRate: number; // 0.25..4 multiplier
  literaryInfluence: number; // 0..1
  seed: string;
  pianoQuality: PianoQualityId;
  engineMode: EngineModeId;
  neuralTemperature: number; // 0.55..1.35
}

export interface SavedListeningSession {
  bookId: string;
  progress: number; // 0..1
  elapsedSeconds: number;
  chapterIndex: number;
  settings: Partial<EngineSettings>;
  updatedAt: string;
}

export interface ExperimentRating {
  id: string;
  timestamp: string;
  bookId: string;
  bookTitle: string;
  style: MusicalStyleId;
  listeningMode: ListeningModeId;
  engineMode?: EngineModeId;
  modelVersion?: string;
  condition: ExperimentCondition;
  conditionLabel: string;
  seed: string;
  listenSeconds: number;
  ratings: {
    musicalBeauty?: number; // 1..7
    harmonicSophistication?: number; // 1..7
    melodicCoherence?: number; // 1..7
    repetitiveness: number; // 1..7 (1 evolving, 7 repetitive)
    emotionalDepth: number; // 1..7
    narrativeAppropriateness?: number; // 1..7
    backgroundSuitability?: number; // 1..7
    // Legacy aliases retained for backward compatibility with older stored trials
    harmonicRichness?: number;
    coherence?: number;
    intrusiveness?: number;
    longTermSuitability?: number;
    emotionalRichness?: number;
    pleasantness?: number;
    concentrationSuitability?: number;
    continueDesire?: number;
  };
  notes: string;
}

export interface LiveMusicalTelemetry {
  currentChapterIndex: number;
  currentChapterTitle: string;
  currentWindowIndex: number;
  progress: number; // 0..1
  elapsedSeconds: number;
  sessionTargetSeconds: number;
  currentKeyName: string;
  currentChordSymbol: string;
  currentBpm: number;
  currentTension: number;
  currentValence: number;
  currentDensity: number;
  currentComplexity: number;
  activeNotes: number[];
  isSilencePhrase: boolean;
  lastMotifWord: string;
  currentExcerpt: string;
  measureCount: number;
  noveltyScore: number;
  activeEngineLabel: string;
  activeTexture: string;
  activeMotifLabel: string;
  motifBankSize: number;
  repetitionIndex: number; // 0..1 (lower = less mechanical repetition)
  pianoLoadStatus: SampleLoadStatus;
  pianoLoadProgress: number; // 0..1
  pianoLoadedCount: number;
  pianoTotalCount: number;
  pianoQuality: PianoQualityId;
  pianoError: string | null;
  engineMode: EngineModeId;
  neuralModelStatus: NeuralModelStatus;
  neuralModelLabel: string;
  neuralModelVersion: string;
  neuralLoadProgress: number; // 0..1
  neuralCached: boolean;
  neuralSource: NeuralSourceId;
  neuralQueueDepth: number;
  neuralError: string | null;
  neuralInferenceMs: number | null;
}
