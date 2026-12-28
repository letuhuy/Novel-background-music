export type MusicalStyleId =
  | 'classical'
  | 'romantic'
  | 'impressionist'
  | 'minimalist'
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

export type ExperimentCondition = 'A' | 'B' | 'C';

export type PianoQualityId = 'lightweight' | 'standard' | 'high';

export type SampleLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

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

export type CompositionEngineId = 'classic' | 'emae-v1';

export interface EngineSettings {
  compositionEngine?: CompositionEngineId; // absent in saved sessions means classic
  volume: number; // 0..1
  style: MusicalStyleId;
  listeningMode: ListeningModeId;
  durationMode: DurationModeId;
  intensity: number; // 0..1
  harmonicComplexity: number; // 0..1
  melodicProminence: number; // 0..1
  rhythmicDensity: number; // 0..1
  polyphonicRichness: number; // 0..1
  musicalNovelty: number; // 0..1
  tempo: number; // BPM 42..112
  silenceAmount: number; // 0..1
  progressionRate: number; // 0.25..4 multiplier
  literaryInfluence: number; // 0..1
  seed: string;
  pianoQuality: PianoQualityId;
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
  condition: ExperimentCondition;
  conditionLabel: string;
  seed: string;
  listenSeconds: number;
  ratings: {
    intrusiveness: number; // 1..7
    repetitiveness: number; // 1..7
    coherence: number; // 1..7
    emotionalRichness: number; // 1..7
    pleasantness: number; // 1..7
    concentrationSuitability: number; // 1..7
    continueDesire: number; // 1..7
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
  pianoLoadStatus: SampleLoadStatus;
  pianoLoadProgress: number; // 0..1
  pianoLoadedCount: number;
  pianoTotalCount: number;
  pianoQuality: PianoQualityId;
  pianoError: string | null;
}
