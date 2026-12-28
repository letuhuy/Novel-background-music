import type {
  AnalysisWindow,
  EngineModeId,
  EngineSettings,
  MusicalStyleId,
  NeuralModelStatus,
  NeuralSourceId,
} from '../../types/domain.ts';
import type { DevelopmentalNoteEvent } from '../developmentalEngine.ts';
import type { ModeName } from '../musicTheory.ts';

export interface NeuralChordSpec {
  symbol: string;
  rootPc: number;
  bassPc: number;
  pcs: number[];
  durationBeats: number;
}

export interface NeuralPhraseRequest {
  requestId: string;
  chords: NeuralChordSpec[];
  primerMidis: number[]; // recent melodic tail (MIDI 48..83) for seamless continuity
  style: MusicalStyleId;
  seed: string;
  temperature: number;
  stepsPerQuarter: number;
  candidates: number;
  literaryTension: number; // 0..1
  literaryValence: number; // -1..1
  literaryDensity: number; // 0..1
  literaryInfluence: number; // 0..1
  recentFingerprints: string[];
  targetRegisterLow: number;
  targetRegisterHigh: number;
  noteDensityTarget: number; // 0..1
  restRatioTarget: number; // 0..1
  maxLeapSemitones: number;
  chordToneWeight: number;
  stepwiseWeight: number;
  contourArchBias: number; // -1..1
}

export interface GeneratedNeuralNote {
  midi: number;
  startBeat: number;
  durationBeats: number;
  velocityScale: number; // 0.5..1.3 relative shaping
}

export interface NeuralPhraseResponse {
  requestId: string;
  notes: GeneratedNeuralNote[];
  score: number;
  fingerprint: string;
  modelId: string;
  modelVersion: string;
  candidateCount: number;
  inferenceMs: number;
  source: NeuralSourceId;
  fallbackReason?: string;
}

export interface NeuralStatusSnapshot {
  status: NeuralModelStatus;
  progress: number; // 0..1
  downloadedBytes: number;
  totalBytes: number;
  cached: boolean;
  modelId: string;
  modelLabel: string;
  modelVersion: string;
  source: NeuralSourceId;
  error: string | null;
  lastInferenceMs: number | null;
}

export interface GenerationMetadata {
  engineMode: EngineModeId;
  engineName: string;
  modelId: string;
  modelVersion: string;
  source: NeuralSourceId;
  style: MusicalStyleId;
  listeningMode: EngineSettings['listeningMode'];
  seed: string;
  bookTitle: string;
  bookAuthor: string;
  chapterTitle: string;
  progressPercent: number;
  keyName: string;
  bpm: number;
  temperature: number;
  harmonicRichness: number;
  polyphonicComplexity: number;
  literaryInfluence: number;
  tension: number;
  valence: number;
  novelty: number;
  motifLabel: string;
}

export interface EngineRenderContext {
  win: AnalysisWindow;
  settings: EngineSettings;
  literaryInfluence: number;
  maxVelocity: number;
  maxTensionDissonance: number;
  maxBpmDelta: number;
  cadenceAvoidance: number;
  chapterChanged: boolean;
}

export interface EngineRenderResult {
  events: DevelopmentalNoteEvent[];
  pedalChanges: Array<{ atTime: number; down: boolean }>;
  chunkDurationSec: number;
  keyName: string;
  chordSymbol: string;
  bpm: number;
  activeTextureLabel: string;
  activeMotifLabel: string;
  motifBankSize: number;
  repetitionIndex: number;
  isBreathing: boolean;
  lastNotes: number[];
  source: NeuralSourceId;
  queueDepth: number;
}

export interface CompositionEngineAdapter {
  readonly id: EngineModeId;
  readonly label: string;
  reset(tonicPc: number, mode: ModeName, seed: string): void;
  renderNextChunk(startTime: number, ctx: EngineRenderContext): EngineRenderResult;
  dispose(): void;
}
