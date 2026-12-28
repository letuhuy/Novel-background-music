import { EmaeNarrativeEngine } from './emaeNarrative.ts';
import { buildShuffledBook } from '../analysis/analyzer.ts';
import { getListeningModePreset, getStyleMeta, getTargetDurationSeconds } from '../config/presets.ts';
import type {
  AnalysisWindow,
  AnalyzedBook,
  EngineSettings,
  ExperimentCondition,
  LiveMusicalTelemetry,
  PianoQualityId,
} from '../types/domain.ts';
import { exportEventsToMidiBlob, exportResearchMidi, type RecordedMidiEvent, type ResearchCapture } from './midiExport.ts';
import {
  buildOpenArpeggioVoicing,
  buildScaleDegreePcs,
  buildScalePitchPool,
  chooseBassMidi,
  formatKeyName,
  HARMONIC_PROGRESSIONS,
  isMinorMode,
  MELODIC_PHRASE_TEMPLATES,
  NOTE_NAMES,
  SeededRandom,
  selectMelodicPhrase,
  selectProgression,
  shiftModeForValence,
  voiceLeadChord,
  type HarmonicProgression,
  type MelodicEvent,
  type MelodicPhraseTemplate,
  type ModeName,
  type ProgressionSlot,
} from './musicTheory.ts';
import { AcousticPianoSynth } from './pianoSynth.ts';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function nearestMidiForPc(pc: number, targetMidi: number, lo = 58, hi = 84): number {
  let best = targetMidi;
  let bestDist = 999;
  for (let oct = 3; oct <= 7; oct++) {
    const cand = oct * 12 + ((pc % 12) + 12) % 12;
    if (cand < lo || cand > hi) continue;
    const d = Math.abs(cand - targetMidi);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

const NEUTRAL_WINDOW: AnalysisWindow = {
  idx: 0,
  chapterIndex: 0,
  progress: 0,
  sentenceLength: 0.45,
  punctuationDensity: 0.4,
  lexicalDiversity: 0.45,
  linguisticRhythm: 0.35,
  wordRarity: 0.3,
  syntacticComplexity: 0.45,
  valence: 0.1,
  intensity: 0.35,
  tension: 0.22,
  dialogueFreq: 0.25,
  descriptiveDensity: 0.4,
  characterRecurrence: 0.2,
  settingShift: 0.15,
  macroValence: 0.1,
  macroTension: 0.22,
  thematicNovelty: 0.35,
  harmonicComplexity: 0.45,
  musicalDensity: 0.32,
  dominantTheme: 'Neutral Ambient',
  topMotifWord: 'pulse',
  excerpt: 'Condition A: Conventional procedural ambient harmony with no literary analysis input.',
};

// Undulating arpeggio wave patterns (indices into open 4-note chord voicing [low, 5th, oct/9th, 10th])
const GLASS_EIGHTH_WAVES: number[][] = [
  [0, 1, 2, 3, 2, 1, 2, 1], // luminous arch
  [0, 2, 1, 3, 2, 1, 3, 2], // hypnotic Glass Hours cross-wave
  [0, 1, 3, 2, 1, 2, 3, 2], // shimmering Metamorphosis pulse
  [0, 1, 2, 1, 3, 2, 1, 2], // gentle rolling ascent
];

const NYMAN_TRIPLET_WAVES: number[][] = [
  [0, 1, 2, 3, 2, 1], // sweeping 12/8 Campion wave
  [0, 2, 1, 3, 2, 1], // tender lyrical rock
];

/**
 * Stateful, lookahead-scheduled polyphonic grand piano composition engine.
 *
 * Compositional Architecture:
 *  - Coherent 8-bar harmonic cycles with smooth slash-chord bass lines & A-A'-B-A form
 *  - Curated melodic phrase templates (Glass, Nyman / Campion, Richter, Classical, Impressionist, Jazz)
 *  - Flowing undulating arpeggios, warm bass foundations, cantabile melodies (with optional octaves),
 *    and contrary-motion inner counterpoints
 *  - Graceful phrase-end breathing (never choppy dead-air bars)
 *  - Safe audio-clock damper half-pedaling aligned strictly to chord boundaries
 */
export class SilentChaptersEngine {
  private synth: AcousticPianoSynth;
  private book: AnalyzedBook | null = null;
  private activeBook: AnalyzedBook | null = null;
  private condition: ExperimentCondition = 'C';
  private targetSettings: EngineSettings;
  private liveSettings: EngineSettings;
  private rng = new SeededRandom('silent-chapters');

  private isPlaying = false;
  private schedulerId: number | null = null;
  private nextMeasureTime = 0;
  private lastTickWallMs = 0;

  // Literary progression state
  private elapsedSeconds = 0;
  private progress = 0;
  private sessionTargetSeconds = 7200;

  // Compositional form & musical memory
  private measureCount = 0;
  private tonicPc = 2; // D default
  private baseMode: ModeName = 'aeolian';
  private currentMode: ModeName = 'aeolian';
  private currentDegree = 0;
  private currentProgression: HarmonicProgression = HARMONIC_PROGRESSIONS[0];
  private currentPhrase: MelodicPhraseTemplate = MELODIC_PHRASE_TEMPLATES[0];
  private currentWaveIdx = 0;
  private useTripletWave = false;
  private sectionIndex = 0; // 0 = A, 1 = A', 2 = B bridge, 3 = A'' reprise
  private prevVoicing: number[] = [50, 57, 62, 65];
  private lastMelodyMidi = 69;
  private lastCounterMidi = 62;
  private lastChapterIdx = -1;
  private lastTonicShiftMeasure = 0;
  private currentChordSymbol = 'Dm(add9)';
  private activeNotes: number[] = [];
  private isSilencePhrase = false;
  private noveltyRolling = 0.5;
  private recentChordKeys: string[] = [];

  // Recorded MIDI ring buffer (bounded to prevent memory leaks over 8+ hours)
  private midiBuffer: RecordedMidiEvent[] = [];
  private readonly maxMidiEvents = 960;
  private research: ResearchCapture = { notes: [], pedals: [], measures: [] };
  private researchOverflow = false;
  private readonly researchLimit = 300000;
  private researchStartProgress = 0;
  private researchSettingsHistory: Array<{ timeSec: number; settings: EngineSettings }> = [];
  private researchSeed = '';
  private emae: EmaeNarrativeEngine | null = null;

  // Listeners
  private onTelemetry: ((t: LiveMusicalTelemetry) => void) | null = null;
  private onBookComplete: (() => void) | null = null;
  private lastTelemetryWallMs = 0;
  private boundRecoveryHandler: (() => void) | null = null;

  private readonly headless: boolean;

  constructor(initialSettings: EngineSettings, headless = false) {
    this.headless = headless;
    this.targetSettings = { ...initialSettings };
    this.liveSettings = { ...initialSettings };
    this.synth = new AcousticPianoSynth(initialSettings.pianoQuality);
    this.synth.setOnLoadStateChange(() => {
      this.emitTelemetry(true);
    });

    if (!this.headless && typeof document !== 'undefined') {
      this.boundRecoveryHandler = () => {
        if (document.visibilityState === 'visible' && this.isPlaying) {
          this.synth.resumeFromInterruption();
          this.lastTickWallMs = performance.now();
          this.nextMeasureTime = Math.max(this.nextMeasureTime, this.synth.currentTime + 0.1);
        }
      };
      document.addEventListener('visibilitychange', this.boundRecoveryHandler);
      window.addEventListener('pageshow', this.boundRecoveryHandler);
    }
  }

  setCallbacks(
    onTelemetry: (t: LiveMusicalTelemetry) => void,
    onBookComplete?: () => void,
  ): void {
    this.onTelemetry = onTelemetry;
    this.onBookComplete = onBookComplete || null;
  }

  async setPianoQuality(quality: PianoQualityId): Promise<void> {
    this.targetSettings = { ...this.targetSettings, pianoQuality: quality };
    this.liveSettings = { ...this.liveSettings, pianoQuality: quality };
    await this.synth.setQuality(quality);
    this.emitTelemetry(true);
  }

  async playSoundTest(): Promise<void> {
    const styleMeta = getStyleMeta(this.targetSettings.style);
    this.synth.setStyleAcoustics(styleMeta.reverbMix, styleMeta.feltCutoffHz);
    this.synth.setVolume(this.targetSettings.volume);
    await this.synth.playSoundTest();
  }

  async preloadSamples(): Promise<void> {
    await this.synth.loadSamples(this.targetSettings.pianoQuality);
  }

  loadBook(
    book: AnalyzedBook,
    options?: {
      startProgress?: number;
      startElapsedSeconds?: number;
      condition?: ExperimentCondition;
      seed?: string;
    },
  ): void {
    if (this.book && this.targetSettings.compositionEngine === 'emae-v1') this.cancelEmaeLookahead();
    this.book = book;
    this.condition = options?.condition ?? this.condition;
    const effectiveSeed =
      options?.seed !== undefined ? options.seed : this.targetSettings.seed;
    const seedToken = effectiveSeed.trim()
      ? `${book.id}:${effectiveSeed.trim()}:${this.condition}`
      : `${book.id}:${Date.now()}:${Math.random()}`;
    this.rng = new SeededRandom(seedToken);
    this.researchSeed = seedToken;

    this.activeBook =
      this.condition === 'B'
        ? buildShuffledBook(book, `${book.id}:${effectiveSeed || 'shuffle'}`)
        : book;

    this.progress = clamp(options?.startProgress ?? 0, 0, 0.999);
    this.sessionTargetSeconds = getTargetDurationSeconds(
      this.targetSettings.durationMode,
      book.readingHoursEstimate,
    );
    this.elapsedSeconds =
      options?.startElapsedSeconds ?? this.progress * this.sessionTargetSeconds;

    // Anchor tonal center and initial harmonic world coherently to the novel
    if (this.condition === 'A') {
      this.tonicPc = 9; // A minor / C major natural calm reference
      this.baseMode = 'aeolian';
    } else {
      this.tonicPc = book.summary.suggestedTonicPc;
      this.baseMode = book.summary.suggestedMode;
    }
    this.currentMode = this.baseMode;
    this.emae = null;
    this.currentDegree = 0;
    this.sectionIndex = 0;
    this.measureCount = 0;
    this.lastChapterIdx = -1;
    this.lastTonicShiftMeasure = 0;
    this.recentChordKeys = [];
    this.midiBuffer = [];
    this.research = { notes: [], pedals: [], measures: [] };
    this.researchOverflow = false;
    this.researchStartProgress = this.progress;
    this.researchSettingsHistory = [{ timeSec: this.headless ? 0 : this.synth.currentTime, settings: { ...this.targetSettings } }];

    const initialWin = this.sampleInterpolatedWindow(this.progress);
    this.currentProgression = selectProgression(
      this.currentMode,
      initialWin.valence,
      initialWin.tension,
      this.targetSettings.style,
      this.rng,
    );
    this.currentPhrase = selectMelodicPhrase(
      this.targetSettings.style,
      initialWin.tension,
      initialWin.valence,
      this.rng,
    );
    this.currentWaveIdx = Math.floor(this.rng.next() * GLASS_EIGHTH_WAVES.length);
    this.useTripletWave = this.rng.next() < 0.35;

    const thirdPc = (this.tonicPc + (isMinorMode(this.currentMode) ? 3 : 4)) % 12;
    const fifthPc = (this.tonicPc + 7) % 12;
    this.lastMelodyMidi = nearestMidiForPc(fifthPc, 71, 64, 79);
    this.lastCounterMidi = nearestMidiForPc(thirdPc, 60, 52, 67);
    this.prevVoicing = voiceLeadChord([this.tonicPc, thirdPc, fifthPc], [], 58);

    const styleMeta = getStyleMeta(this.targetSettings.style);
    this.synth.setStyleAcoustics(styleMeta.reverbMix, styleMeta.feltCutoffHz);
    this.synth.setVolume(this.targetSettings.volume);

    this.emitTelemetry(true);
  }

  setCondition(condition: ExperimentCondition, resetPosition = true): void {
    this.condition = condition;
    if (this.book) {
      this.loadBook(this.book, {
        startProgress: resetPosition ? 0 : this.progress,
        startElapsedSeconds: resetPosition ? 0 : this.elapsedSeconds,
        condition,
        seed: this.targetSettings.seed,
      });
    }
  }

  updateSettings(partial: Partial<EngineSettings>): void {
    const prevStyle = this.targetSettings.style;
    if (partial.compositionEngine !== undefined && partial.compositionEngine !== this.targetSettings.compositionEngine) {
      this.emae = null;
      this.cancelEmaeLookahead();
      this.nextMeasureTime = this.synth.currentTime + .16;
      this.liveSettings.compositionEngine = partial.compositionEngine;
    }
    this.targetSettings = { ...this.targetSettings, ...partial };
    if (this.book && this.researchSettingsHistory.length < 10000) this.researchSettingsHistory.push({ timeSec: this.synth.currentTime, settings: { ...this.targetSettings } });

    if (partial.volume !== undefined) {
      this.synth.setVolume(partial.volume);
    }

    if (partial.style !== undefined && partial.style !== prevStyle) {
      const styleMeta = getStyleMeta(partial.style);
      this.synth.setStyleAcoustics(styleMeta.reverbMix, styleMeta.feltCutoffHz);
      // Gracefully choose matching melodic phrasing on the next barline
      const win = this.sampleInterpolatedWindow(this.progress);
      this.currentPhrase = selectMelodicPhrase(
        partial.style,
        win.tension,
        win.valence,
        this.rng,
      );
    }

    if (partial.durationMode !== undefined && this.book) {
      this.sessionTargetSeconds = getTargetDurationSeconds(
        partial.durationMode,
        this.book.readingHoursEstimate,
      );
      this.elapsedSeconds = this.progress * this.sessionTargetSeconds;
    }

    if (partial.pianoQuality !== undefined && partial.pianoQuality !== this.synth.getQuality()) {
      void this.synth.setQuality(partial.pianoQuality);
    }

    this.emitTelemetry(true);
  }

  seekToProgress(p: number): void {
    this.progress = clamp(p, 0, 0.999);
    if (this.targetSettings.compositionEngine === 'emae-v1') { this.emae = null; this.cancelEmaeLookahead(); this.nextMeasureTime = this.synth.currentTime + .16; }
    if (this.book) {
      this.sessionTargetSeconds = getTargetDurationSeconds(
        this.targetSettings.durationMode,
        this.book.readingHoursEstimate,
      );
      this.elapsedSeconds = this.progress * this.sessionTargetSeconds;
    }
    this.emitTelemetry(true);
  }

  start(): void {
    if (!this.book || this.headless) return;
    const ctx = this.synth.ensureContext();
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.lastTickWallMs = performance.now();
    this.nextMeasureTime = ctx.currentTime + 0.16;

    const styleMeta = getStyleMeta(this.targetSettings.style);
    this.synth.setStyleAcoustics(styleMeta.reverbMix, styleMeta.feltCutoffHz);
    this.synth.setVolume(this.targetSettings.volume);

    // Kick off progressive Salamander sample loading without blocking UI
    if (!this.synth.hasPlayableSamples()) {
      void this.synth.loadSamples(this.targetSettings.pianoQuality);
    }

    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
    }
    this.schedulerId = window.setInterval(() => this.schedulerTick(), 85);
    this.emitTelemetry(true);
  }

  pause(): void {
    this.isPlaying = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    if (!this.headless) {
      if (this.targetSettings.compositionEngine === 'emae-v1') this.cancelEmaeLookahead();
      this.synth.suspend();
    }
    this.emitTelemetry(true);
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  getTelemetry(): LiveMusicalTelemetry {
    const win = this.sampleInterpolatedWindow(this.progress);
    const chapter = this.getCurrentChapter(win.chapterIndex);
    const loadState = this.synth.getLoadState();
    return {
      currentChapterIndex: win.chapterIndex,
      currentChapterTitle:
        this.condition === 'A'
          ? 'Baseline Ambient Stream'
          : chapter?.title || 'Opening',
      currentWindowIndex: win.idx,
      progress: this.progress,
      elapsedSeconds: this.elapsedSeconds,
      sessionTargetSeconds: this.sessionTargetSeconds,
      currentKeyName: formatKeyName(this.tonicPc, this.currentMode),
      currentChordSymbol: this.currentChordSymbol,
      currentBpm: Math.round(this.getEffectiveBpm(win)),
      currentTension: win.tension,
      currentValence: win.valence,
      currentDensity: win.musicalDensity,
      currentComplexity: win.harmonicComplexity,
      activeNotes: this.activeNotes,
      isSilencePhrase: this.isSilencePhrase,
      lastMotifWord: win.topMotifWord,
      currentExcerpt: win.excerpt,
      measureCount: this.measureCount,
      noveltyScore: this.noveltyRolling,
      pianoLoadStatus: loadState.status,
      pianoLoadProgress: loadState.progress,
      pianoLoadedCount: loadState.loadedCount,
      pianoTotalCount: loadState.totalCount,
      pianoQuality: loadState.quality,
      pianoError: loadState.error,
    };
  }

  exportMidiBlob(): Blob {
    const title = this.book ? `Silent Chapters - ${this.book.title}` : 'Silent Chapters';
    return exportEventsToMidiBlob(this.midiBuffer, this.liveSettings.tempo, title);
  }

  // All captured events come from the real measure scheduler. Audio rendering is not required.
  getResearchCapture(): ResearchCapture {
    if (this.researchOverflow) throw new Error('Research capture exceeded the 300,000-note safety limit. Start a new session before exporting.');
    if (!this.research.notes.length) throw new Error('Play or generate a session before exporting.');
    return this.research;
  }

  exportResearchSession() {
    const capture = this.getResearchCapture();
    const origin = capture.measures[0]?.timeSec ?? 0;
    const elapsed = this.headless ? this.nextMeasureTime : this.synth.currentTime;
    // Live exports contain only attacks reached by the audio clock, not future lookahead bars.
    const end = this.headless ? this.sessionTargetSeconds : Math.max(origin, elapsed);
    const settingsHistory = this.researchSettingsHistory.map(x => ({ timeSec: Math.max(0, x.timeSec - origin), settings: x.settings }));
    const normalized = {
      notes: capture.notes.filter(n => n.timeSec < end).map(n => ({ ...n, timeSec: Math.max(0, n.timeSec-origin), durationSec: Math.min(n.durationSec, end-n.timeSec) })),
      pedals: capture.pedals.filter(p => p.timeSec < end).map(p => ({ ...p, timeSec: Math.max(0,p.timeSec-origin) })),
      measures: capture.measures.filter(m => m.timeSec < end).map(m => ({ ...m, timeSec: m.timeSec-origin })),
    };
    const title = this.book?.title || 'Silent Chapters';
    return {
      midi: exportResearchMidi(normalized, title, end-origin),
      metadata: {
        schema: 'emae-research-v1', engine: this.targetSettings.compositionEngine === 'emae-v1' ? 'emae-v1-narrative' : 'silent-chapters', bookId: this.book?.id,
        title, condition: this.condition, seedToken: this.researchSeed,
        mode: this.headless ? 'offline-batch' : 'live-scheduled',
        startProgress: this.researchStartProgress, durationSeconds: end-origin,
        noteCount: normalized.notes.length, settingsHistory, measures: normalized.measures,
        limitations: ['Scheduled symbolic notes, not measured pianist audio.', 'MIDI uses fixed 60 BPM and millisecond ticks; per-measure BPM is retained in metadata.', 'Same-role same-pitch overlaps are shortened on MIDI retrigger.'],
      },
    };
  }

  static generateResearchSession(book: AnalyzedBook, settings: EngineSettings, condition: ExperimentCondition, seed: string, durationSeconds: number) {
    if (!Number.isFinite(durationSeconds) || durationSeconds < 30 || durationSeconds > 1800 || !seed.trim()) throw new Error('Batch duration must be 30–1800 seconds and seed must be nonempty.');
    const engine = new SilentChaptersEngine({ ...settings, seed, progressionRate: 1 }, true);
    engine.loadBook(book, { condition, seed, startProgress: 0 });
    engine.sessionTargetSeconds = durationSeconds;
    engine.nextMeasureTime = 0;
    // Advance literary position once per measure using a simulated clock. Identical composition path.
    while (engine.nextMeasureTime < durationSeconds) {
      const t = engine.nextMeasureTime;
      engine.elapsedSeconds = t;
      engine.progress = Math.min(0.999, t / durationSeconds);
      engine.scheduleNextMeasure(t);
      if (!(engine.nextMeasureTime > t)) throw new Error('Non-advancing measure clock');
    }
    return engine.exportResearchSession();
  }

  dispose(): void {
    this.pause();
    if (this.boundRecoveryHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundRecoveryHandler);
      window.removeEventListener('pageshow', this.boundRecoveryHandler);
      this.boundRecoveryHandler = null;
    }
    this.synth.dispose();
  }

  private getCurrentChapter(chapterIndex: number) {
    if (!this.book || this.book.chapters.length === 0) return null;
    const safeIdx = clamp(chapterIndex, 0, this.book.chapters.length - 1);
    return this.book.chapters[safeIdx];
  }

  private sampleInterpolatedWindow(progress: number): AnalysisWindow {
    if (this.condition === 'A' || !this.activeBook || this.activeBook.windows.length === 0) {
      return NEUTRAL_WINDOW;
    }

    const wins = this.activeBook.windows;
    const n = wins.length;
    if (n === 1) return wins[0];

    const pos = clamp(progress, 0, 1) * (n - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(n - 1, i0 + 1);
    const t = pos - i0;
    const a = wins[i0];
    const b = wins[i1];

    return {
      idx: i0,
      chapterIndex: t < 0.5 ? a.chapterIndex : b.chapterIndex,
      progress,
      sentenceLength: lerp(a.sentenceLength, b.sentenceLength, t),
      punctuationDensity: lerp(a.punctuationDensity, b.punctuationDensity, t),
      lexicalDiversity: lerp(a.lexicalDiversity, b.lexicalDiversity, t),
      linguisticRhythm: lerp(a.linguisticRhythm, b.linguisticRhythm, t),
      wordRarity: lerp(a.wordRarity, b.wordRarity, t),
      syntacticComplexity: lerp(a.syntacticComplexity, b.syntacticComplexity, t),
      valence: lerp(a.valence, b.valence, t),
      intensity: lerp(a.intensity, b.intensity, t),
      tension: lerp(a.tension, b.tension, t),
      dialogueFreq: lerp(a.dialogueFreq, b.dialogueFreq, t),
      descriptiveDensity: lerp(a.descriptiveDensity, b.descriptiveDensity, t),
      characterRecurrence: lerp(a.characterRecurrence, b.characterRecurrence, t),
      settingShift: lerp(a.settingShift, b.settingShift, t),
      macroValence: lerp(a.macroValence, b.macroValence, t),
      macroTension: lerp(a.macroTension, b.macroTension, t),
      thematicNovelty: lerp(a.thematicNovelty, b.thematicNovelty, t),
      harmonicComplexity: lerp(a.harmonicComplexity, b.harmonicComplexity, t),
      musicalDensity: lerp(a.musicalDensity, b.musicalDensity, t),
      dominantTheme: t < 0.5 ? a.dominantTheme : b.dominantTheme,
      topMotifWord: t < 0.5 ? a.topMotifWord : b.topMotifWord,
      excerpt: t < 0.5 ? a.excerpt : b.excerpt,
    };
  }

  private getEffectiveBpm(win: AnalysisWindow): number {
    const modePreset = getListeningModePreset(this.liveSettings.listeningMode);
    const base = this.liveSettings.tempo;
    const infl = this.condition === 'A' ? 0 : this.liveSettings.literaryInfluence;
    const litDelta = (win.linguisticRhythm * 0.6 + win.tension * 0.4 - 0.38) * modePreset.maxBpmDelta * infl;
    // Gentle organic phrase breathing rubato: subtle forward lean mid-phrase, calm exhale at bar 8
    const phrasePos = this.measureCount % 8;
    const rubatoBpm =
      phrasePos === 3 || phrasePos === 7 ? -2.2 : phrasePos === 1 || phrasePos === 5 ? 1.4 : 0;
    return clamp(base + litDelta + rubatoBpm, 44, 114);
  }

  private schedulerTick(): void {
    if (!this.isPlaying || !this.book) return;

    const nowWall = performance.now();
    const dtSec = Math.min(0.5, Math.max(0, (nowWall - this.lastTickWallMs) / 1000));
    this.lastTickWallMs = nowWall;

    const s = this.liveSettings;
    const tg = this.targetSettings;
    const alpha = 1 - Math.exp(-dtSec * 2.2);
    s.intensity = lerp(s.intensity, tg.intensity, alpha);
    s.harmonicComplexity = lerp(s.harmonicComplexity, tg.harmonicComplexity, alpha);
    s.melodicProminence = lerp(s.melodicProminence, tg.melodicProminence, alpha);
    s.rhythmicDensity = lerp(s.rhythmicDensity, tg.rhythmicDensity, alpha);
    s.polyphonicRichness = lerp(s.polyphonicRichness, tg.polyphonicRichness, alpha);
    s.musicalNovelty = lerp(s.musicalNovelty, tg.musicalNovelty, alpha);
    s.tempo = lerp(s.tempo, tg.tempo, alpha);
    s.silenceAmount = lerp(s.silenceAmount, tg.silenceAmount, alpha);
    s.progressionRate = lerp(s.progressionRate, tg.progressionRate, alpha);
    s.literaryInfluence = lerp(s.literaryInfluence, tg.literaryInfluence, alpha);
    s.style = tg.style;
    s.listeningMode = tg.listeningMode;

    this.elapsedSeconds += dtSec * s.progressionRate;
    if (this.sessionTargetSeconds > 0) {
      this.progress = this.elapsedSeconds / this.sessionTargetSeconds;
      if (this.progress >= 1) {
        this.progress = 0;
        this.elapsedSeconds = 0;
        if (this.targetSettings.durationMode === 'continuous-library' && this.onBookComplete) {
          this.onBookComplete();
        }
      }
    }

    const audioNow = this.synth.currentTime;
    const lookahead = 0.36;
    if (this.nextMeasureTime < audioNow - 0.5) {
      this.nextMeasureTime = audioNow + 0.08;
    }

    while (this.nextMeasureTime < audioNow + lookahead) {
      this.scheduleNextMeasure(this.nextMeasureTime);
    }

    if (nowWall - this.lastTelemetryWallMs > 280) {
      this.emitTelemetry(false);
    }
  }

  private resolveMelodicMidi(
    ev: MelodicEvent,
    rootPc: number,
    pcs: number[],
    tonicPc: number,
    mode: ModeName,
    targetCenter: number,
    allowOctaveLift: boolean,
  ): number {
    const scalePool = buildScalePitchPool(tonicPc, mode, 58, 86);
    if (scalePool.length === 0) return targetCenter;

    const findTonePc = (intervalCandidates: number[], fallbackIdx: number) => {
      const hit = pcs.find((pc) => intervalCandidates.includes((pc - rootPc + 12) % 12));
      return hit !== undefined ? hit : pcs[Math.min(fallbackIdx, pcs.length - 1)] ?? rootPc;
    };

    let midi = this.lastMelodyMidi;

    if (ev.anchor === 'step') {
      let idx = scalePool.findIndex((m) => m >= this.lastMelodyMidi);
      if (idx === -1) idx = Math.floor(scalePool.length * 0.5);
      idx = clamp(idx + ev.stepOffset, 2, scalePool.length - 3);
      midi = scalePool[idx];
    } else {
      let pc = rootPc;
      if (ev.anchor === 'root') pc = rootPc;
      else if (ev.anchor === 'third') pc = findTonePc([3, 4], 1);
      else if (ev.anchor === 'fifth') pc = findTonePc([7, 6], 2);
      else if (ev.anchor === 'seventh') pc = findTonePc([10, 11], 3);
      else if (ev.anchor === 'ninth') pc = findTonePc([2, 1], 1);

      // Anchor near the running singing register so melodic lines connect smoothly like a vocal line
      const anchorTarget = clamp(this.lastMelodyMidi * 0.55 + targetCenter * 0.45, 62, 79);
      midi = nearestMidiForPc(pc, anchorTarget, 60, 82);
    }

    if (ev.octaveLift && allowOctaveLift && midi <= 71) {
      midi += 12;
    }

    // Keep voice range warm & vocal (never shrill squeaks or muddy bass collisions)
    while (midi > 83) midi -= 12;
    while (midi < 60) midi += 12;

    return midi;
  }

  private cancelEmaeLookahead(): void {
    if (this.headless) return;
    const now=this.synth.currentTime;
    this.synth.cancelScheduledVoices();
    // Remove events cancelled before their attack; truncate active note lifetimes in research export.
    this.research.notes=this.research.notes.filter(n=>n.timeSec<now).map(n=>({...n,durationSec:Math.min(n.durationSec,now-n.timeSec)}));
    this.research.pedals=this.research.pedals.filter(p=>p.timeSec<now);
    this.research.measures=this.research.measures.filter(m=>m.timeSec<now);
    this.midiBuffer=this.midiBuffer.filter(n=>n.timeSec<now).map(n=>({...n,durationSec:Math.min(n.durationSec,now-n.timeSec)}));
  }

  private scheduleEmaeBlock(measureStart: number, win: AnalysisWindow): void {
    const s = this.liveSettings;
    const influence = this.condition === 'A' ? 0 : s.literaryInfluence;
    if (!this.emae) this.emae = new EmaeNarrativeEngine(this.researchSeed+':v1:'+this.measureCount, this.tonicPc, isMinorMode(this.baseMode));
    const block = this.emae.next(win,s,influence);
    const bpm = this.getEffectiveBpm(win), beatSec = 60/bpm;
    const maxVelocity = getListeningModePreset(s.listeningMode).maxVelocity;
    if (!this.researchOverflow) {
      this.research.measures.push({timeSec:measureStart,bpm,chapterIndex:win.chapterIndex,progress:this.progress,measure:this.measureCount,
        emae:{target:block.target,actual:block.actual,offset:block.offset,targetError:block.targetError}});
      this.research.measures.push({timeSec:measureStart+4*beatSec,bpm,chapterIndex:win.chapterIndex,progress:this.progress,measure:this.measureCount+1});
    }
    // No pedal accumulation in the experimental engine; reuse existing sampled-piano playback.
    if (!this.headless) this.synth.changePedal(measureStart,false);
    if (!this.researchOverflow) this.research.pedals.push({timeSec:measureStart,down:false});
    for (const n of block.notes) {
      const timeSec=measureStart+n.beat*beatSec, durationSec=n.duration*beatSec, velocity=clamp(n.velocity,.06,maxVelocity);
      if (!this.headless) this.synth.scheduleNote({midi:n.midi,startTime:timeSec,duration:durationSec,velocity,role:n.role});
      if (!this.researchOverflow) {
        if (this.research.notes.length>=this.researchLimit) this.researchOverflow=true;
        else this.research.notes.push({timeSec,midi:n.midi,durationSec,velocity,role:n.role});
      }
      this.midiBuffer.push({timeSec,midi:n.midi,durationSec,velocity});
      if(this.midiBuffer.length>this.maxMidiEvents)this.midiBuffer.shift();
    }
    this.currentChordSymbol=block.chord;
    this.activeNotes=Array.from(new Set(block.notes.map(n=>n.midi))).slice(-12);
    this.isSilencePhrase=false;
    this.noveltyRolling=lerp(this.noveltyRolling,clamp(win.thematicNovelty,0,1),.15);
    this.measureCount+=2;
    this.nextMeasureTime=measureStart+8*beatSec;
  }

  private scheduleNextMeasure(measureStart: number): void {
    const win = this.sampleInterpolatedWindow(this.progress);
    if (this.targetSettings.compositionEngine === 'emae-v1') { this.scheduleEmaeBlock(measureStart,win); return; }
    const modePreset = getListeningModePreset(this.liveSettings.listeningMode);
    const style = this.liveSettings.style;
    const styleMeta = getStyleMeta(style);
    const s = this.liveSettings;
    const infl = this.condition === 'A' ? 0 : s.literaryInfluence;

    const bpm = this.getEffectiveBpm(win);
    const beatSec = 60 / bpm;
    const beatsPerBar = 4;
    const barDur = beatSec * beatsPerBar;
    if (!this.researchOverflow) this.research.measures.push({ timeSec: measureStart, bpm, chapterIndex: win.chapterIndex, progress: this.progress, measure: this.measureCount });

    const effValence = lerp(0.1, win.valence, infl);
    const effTension = clamp(
      lerp(0.18, win.tension * 0.85, infl) * (0.45 + s.intensity * 0.55),
      0,
      modePreset.maxTensionDissonance,
    );
    const effComplexity = clamp(
      s.harmonicComplexity * 0.6 + lerp(0.45, win.harmonicComplexity, infl) * 0.4,
      0,
      1,
    );
    const effDensity = clamp(
      s.rhythmicDensity * 0.68 + lerp(0.45, win.musicalDensity, infl) * 0.32,
      0.16,
      0.95,
    );
    const effPolyphony = s.polyphonicRichness;
    const effMelody = s.melodicProminence;
    const effNovelty = clamp(s.musicalNovelty * 0.72 + lerp(0.3, win.thematicNovelty, infl) * 0.28, 0, 1);

    const chapterChanged =
      this.condition !== 'A' && this.lastChapterIdx !== -1 && win.chapterIndex !== this.lastChapterIdx;
    this.lastChapterIdx = win.chapterIndex;

    // ------------------------------------------------------------------
    // SECTION BOUNDARIES (every 8 bars: A -> A' -> B -> A'')
    // Tonal modulations & progression shifts happen ONLY at clean phrase boundaries!
    // ------------------------------------------------------------------
    const phraseBar = this.measureCount % 8;
    const motifBar = this.measureCount % 4;
    const isSectionStart = this.measureCount > 0 && phraseBar === 0;

    if (isSectionStart) {
      this.sectionIndex = (this.sectionIndex + 1) % 4;

      // Update modal shading smoothly only at section start so key never flips mid-phrase
      if (this.condition !== 'A') {
        this.currentMode = shiftModeForValence(this.baseMode, effValence, effTension);
      }

      // Smooth macro key modulation at complete cycle boundaries (every 32 bars or new chapter)
      const barsSinceMod = this.measureCount - this.lastTonicShiftMeasure;
      if (
        this.condition !== 'A' &&
        (barsSinceMod >= 32 || (chapterChanged && barsSinceMod >= 16))
      ) {
        if (chapterChanged || win.settingShift > 0.48 || Math.abs(win.macroValence - win.valence) > 0.24) {
          // Musical pivot modulation: relative major/minor or fifth/fourth along circle of fifths
          const pivotOptions = isMinorMode(this.currentMode) ? [3, 5, 7] : [-3, 7, 5];
          const step = this.rng.pick(pivotOptions);
          this.tonicPc = ((this.tonicPc + step) % 12 + 12) % 12;
          this.lastTonicShiftMeasure = this.measureCount;
        }
      }

      // Evolve progression family gently on return to A (every 4th section) or major novelty
      if (this.sectionIndex === 0 && (this.rng.next() < 0.45 + effNovelty * 0.4 || chapterChanged)) {
        this.currentProgression = selectProgression(
          this.currentMode,
          effValence,
          effTension,
          style,
          this.rng,
          this.currentProgression.id,
        );
        this.currentPhrase = selectMelodicPhrase(
          style,
          effTension,
          effValence,
          this.rng,
          this.currentPhrase.id,
        );
        this.currentWaveIdx = (this.currentWaveIdx + 1) % GLASS_EIGHTH_WAVES.length;
        // Occasional lush 12/8 Campion triplet wave feel!
        this.useTripletWave =
          (style === 'minimalist' || style === 'romantic' || style === 'impressionist') &&
          this.rng.next() < 0.38;
      }
    }

    // Determine active chord slot from A-section or contrasting B-section bridge
    const usingBridge = this.sectionIndex === 2 && this.currentProgression.bridgeSlots;
    const activeSlots: ProgressionSlot[] = usingBridge
      ? this.currentProgression.bridgeSlots!
      : this.currentProgression.slots;

    const chordHoldBars = style === 'ambient' ? 2 : 1;
    const slotIdx = Math.floor(phraseBar / chordHoldBars) % activeSlots.length;
    const slot = activeSlots[slotIdx];
    const shouldChangeChord = this.measureCount === 0 || phraseBar % chordHoldBars === 0;

    this.currentDegree = slot.degree;

    // Build lush consonant chord tones with explicit slash-chord bass inversions
    const { pcs, bassPc, quality, rootPc } = buildScaleDegreePcs(
      this.tonicPc,
      this.currentMode,
      slot.degree,
      effComplexity,
      style,
      effTension,
      {
        bassOffset: slot.bassOffset,
        color: slot.color,
        harmonicMinorV: slot.harmonicMinorV,
      },
    );
    this.currentChordSymbol = `${NOTE_NAMES[rootPc]}${quality}`;

    // Clean half-pedal change strictly synchronized at chord boundary (safe with lookahead!)
    if (shouldChangeChord) {
      const wantPedal = style !== 'baroque' && (style !== 'classical' || effDensity < 0.72);
      const pedalTime = Math.max(this.headless ? 0 : this.synth.currentTime, measureStart - 0.015);
      if (!this.headless) this.synth.changePedal(pedalTime, wantPedal);
      if (!this.researchOverflow) this.research.pedals.push({ timeSec: pedalTime, down: false }, ...(wantPedal ? [{timeSec: pedalTime, down: true}] : []));
    }

    // Compute voicings:
    // 1. Open glistening harp shape for flowing arpeggios (zero muddy bass clusters!)
    const arpeggioShape = buildOpenArpeggioVoicing(rootPc, pcs, bassPc, 48);
    // 2. Smooth voice-led inner chord for block/rolled styles
    const targetVoicingCenter = Math.round(58 + effValence * 3 + (win.descriptiveDensity - 0.4) * 2 * infl);
    const nextVoicing = voiceLeadChord(pcs, this.prevVoicing, targetVoicingCenter);
    this.prevVoicing = nextVoicing;

    // Track novelty rolling metric for UI telemetry
    const chordKey = `${this.tonicPc}:${this.currentMode}:${slot.degree}:${quality}`;
    const repeats = this.recentChordKeys.filter((k) => k === chordKey).length;
    this.recentChordKeys.push(chordKey);
    if (this.recentChordKeys.length > 16) this.recentChordKeys.shift();
    const instNovelty = clamp(1 - repeats * 0.24 + effNovelty * 0.22, 0.2, 0.98);
    this.noveltyRolling = lerp(this.noveltyRolling, instNovelty, 0.22);

    const bassMidi = chooseBassMidi(bassPc, 33, 47);

    // Graceful phrase breathing at the end of 8-bar periods (NEVER drops a whole bar to silence!)
    const isPhraseEnding = phraseBar === 7 && s.silenceAmount > 0.22;
    this.isSilencePhrase = isPhraseEnding;

    // Musical phrase-level dynamic arch: swells tenderly into middle of 8-bar phrase, exhales on bar 8
    const sectionLift =
      this.sectionIndex === 2 ? 1.07 : this.sectionIndex === 1 ? 1.03 : this.sectionIndex === 3 ? 1.05 : 0.96;
    const phraseArch = 0.88 + 0.16 * Math.sin(((phraseBar + 0.5) / 8) * Math.PI);
    const baseVel = clamp(
      (0.24 + s.intensity * 0.36 + (win.intensity - 0.3) * 0.08 * infl) *
        sectionLift *
        phraseArch *
        (isPhraseEnding ? 0.84 : 1.0),
      0.14,
      modePreset.maxVelocity,
    );

    const barNotes: number[] = [];
    const playNote = (
      midi: number,
      offsetSec: number,
      durSec: number,
      vel: number,
      role: 'bass' | 'inner' | 'melody' | 'counter' | 'shimmer',
    ) => {
      const safeVel = clamp(vel, 0.06, modePreset.maxVelocity);
      const tStart = measureStart + Math.max(0, offsetSec);
      if (!this.headless) this.synth.scheduleNote({
        midi,
        startTime: tStart,
        duration: durSec,
        velocity: safeVel,
        role,
      });
      barNotes.push(midi);
      if (!this.researchOverflow) {
        if (this.research.notes.length >= this.researchLimit) this.researchOverflow = true;
        else this.research.notes.push({ timeSec: tStart, midi, durationSec: durSec, velocity: safeVel, role });
      }
      this.midiBuffer.push({
        timeSec: tStart,
        midi,
        durationSec: durSec,
        velocity: safeVel,
      });
      if (this.midiBuffer.length > this.maxMidiEvents) {
        this.midiBuffer.shift();
      }
    };

    const swingOffset = (stepIdx: number) =>
      stepIdx % 2 === 1 ? styleMeta.swing * beatSec : 0;

    // ------------------------------------------------------------------
    // VOICE 1: Deep resonant Yamaha C5 bass foundation (root or inversion bass)
    // ------------------------------------------------------------------
    if (shouldChangeChord) {
      playNote(
        bassMidi,
        0,
        barDur * (style === 'ambient' ? 2.15 : 1.25),
        baseVel * 0.82,
        'bass',
      );
      // Warm fifth / octave left-hand resonance for rich concert-grand depth
      if (style !== 'ambient' && !isPhraseEnding && effPolyphony > 0.38) {
        const supportMidi = bassMidi + 7 <= 52 ? bassMidi + 7 : bassMidi + 12;
        if (style === 'romantic' || style === 'minimalist') {
          playNote(supportMidi, 0.018, barDur * 0.95, baseVel * 0.54, 'bass');
        }
        // Subtle pulsing bass re-articulation on beat 3 drives Glass/Nyman forward motion
        if ((style === 'minimalist' || style === 'classical') && effDensity > 0.42 && phraseBar % 2 === 0) {
          playNote(bassMidi, beatSec * 2, barDur * 0.62, baseVel * 0.52, 'bass');
        }
      }
    }

    // ------------------------------------------------------------------
    // VOICE 2: Flowing, hypnotic inner accompaniment (style-differentiated)
    // ------------------------------------------------------------------
    if (style === 'minimalist') {
      // Philip Glass / Michael Nyman / Max Richter flowing undulating arpeggios
      const wave = this.useTripletWave
        ? NYMAN_TRIPLET_WAVES[this.currentWaveIdx % NYMAN_TRIPLET_WAVES.length]
        : GLASS_EIGHTH_WAVES[this.currentWaveIdx % GLASS_EIGHTH_WAVES.length];

      // On phrase-ending breath, ease gracefully to 4 liquid quarter notes instead of cutting off!
      const steps = isPhraseEnding
        ? 4
        : this.useTripletWave
          ? 6
          : effDensity < 0.28
            ? 4
            : 8;
      const stepDur = barDur / steps;

      for (let i = 0; i < steps; i++) {
        const patIdx = wave[i % wave.length];
        const midi = arpeggioShape[patIdx % arpeggioShape.length];
        // Expressive human wave dynamics: downbeat grounded, slight crest on peak pitch
        const waveEnv = 0.72 + 0.26 * Math.sin(((i + 0.5) / steps) * Math.PI);
        const accent = i === 0 ? 1.06 : i === steps / 2 ? 0.98 : 0.9;
        const humanMs = i === 0 ? 0.01 : Math.sin(i * 1.9 + this.measureCount) * 0.005;
        playNote(
          midi,
          i * stepDur + humanMs,
          stepDur * 2.25,
          baseVel * 0.62 * waveEnv * accent,
          'inner',
        );
      }

      // Delicate upper pedal shimmer on beat 3 of alternating bars
      if (!isPhraseEnding && this.measureCount % 2 === 1 && effPolyphony > 0.45) {
        const hi = arpeggioShape[arpeggioShape.length - 1] + 12;
        if (hi <= 81) {
          playNote(hi, beatSec * 2.5, beatSec * 1.8, baseVel * 0.34, 'shimmer');
        }
      }
    } else if (style === 'impressionist') {
      // Liquid Debussy/Satie harp-like broken chords with floating upper harmonic bloom
      const wave = [0, 1, 2, 3, 2, 1];
      const steps = isPhraseEnding ? 3 : 6;
      const stepDur = barDur / steps;
      for (let i = 0; i < steps; i++) {
        const m = arpeggioShape[wave[i % wave.length] % arpeggioShape.length];
        playNote(
          m,
          i * stepDur + i * 0.004,
          stepDur * 2.4,
          baseVel * (0.58 - i * 0.02 + (i === 3 ? 0.08 : 0)),
          'inner',
        );
      }
      if (!isPhraseEnding && arpeggioShape.length >= 3) {
        const shimmer = arpeggioShape[arpeggioShape.length - 1] + 12;
        if (shimmer <= 82) {
          playNote(shimmer, beatSec * 2.0, beatSec * 2.2, baseVel * 0.32, 'shimmer');
        }
      }
    } else if (style === 'romantic') {
      // Sweeping Chopin/Richter nocturne wave: low fifth -> tenth -> high color -> return
      const pattern = [0, 1, 2, 3, 2, 1];
      const steps = isPhraseEnding ? 4 : 6;
      const stepDur = barDur / steps;
      for (let i = 0; i < steps; i++) {
        const m = arpeggioShape[pattern[i % pattern.length] % arpeggioShape.length];
        const swell = 0.72 + 0.3 * Math.sin(((i + 0.5) / steps) * Math.PI);
        playNote(
          m,
          i * stepDur,
          stepDur * 2.35,
          baseVel * 0.64 * swell,
          'inner',
        );
      }
    } else if (style === 'classical') {
      // True flowing 8th-note Alberti accompaniment with delicate poise
      const alberti = [0, 2, 1, 2, 0, 2, 1, 2];
      const steps = isPhraseEnding ? 4 : 8;
      const stepDur = barDur / steps;
      for (let i = 0; i < steps; i++) {
        const m = nextVoicing[alberti[i] % nextVoicing.length];
        playNote(
          m,
          i * stepDur,
          stepDur * 1.55,
          baseVel * (i % 2 === 0 ? 0.56 : 0.44),
          'inner',
        );
      }
    } else if (style === 'ambient') {
      // Lush Max Richter "Sleep" felt-chord cloud blooming smoothly over 2 bars
      if (shouldChangeChord) {
        arpeggioShape.forEach((m, idx) => {
          playNote(
            m,
            idx * beatSec * 0.32,
            barDur * 2.25,
            baseVel * (0.48 - idx * 0.03),
            'inner',
          );
        });
        if (arpeggioShape.length >= 2) {
          const high = arpeggioShape[arpeggioShape.length - 1] + 12;
          if (high <= 82) {
            playNote(high, beatSec * 2.5, barDur * 1.6, baseVel * 0.28, 'shimmer');
          }
        }
      }
    } else if (style === 'soft-jazz') {
      // Warm Bill Evans rootless quartet comping with gentle subtle swing
      nextVoicing.forEach((m, idx) => {
        playNote(m, idx * 0.022, beatSec * 2.2, baseVel * 0.54, 'inner');
      });
      if (!isPhraseEnding) {
        const compStart = 2.5 * beatSec + swingOffset(1);
        nextVoicing.slice(0, 3).forEach((m, idx) => {
          playNote(m, compStart + idx * 0.02, beatSec * 1.7, baseVel * 0.42, 'inner');
        });
      }
    } else {
      // Baroque: poised flowing 8th-note harmonic bass/inner weave
      const steps = isPhraseEnding ? 4 : 8;
      const stepDur = barDur / steps;
      const pat = [0, 1, 2, 1, 3, 2, 1, 0];
      for (let i = 0; i < steps; i++) {
        const m = arpeggioShape[pat[i] % arpeggioShape.length];
        playNote(m, i * stepDur, stepDur * 1.35, baseVel * (i % 2 === 0 ? 0.56 : 0.46), 'inner');
      }
    }

    // ------------------------------------------------------------------
    // VOICE 3: Singing Cantabile Melody (composed 4-bar phrases with A/A'/B/A'' form!)
    // ------------------------------------------------------------------
    if (effMelody > 0.06) {
      const phraseEvents = this.currentPhrase.bars[motifBar % this.currentPhrase.bars.length];
      // Expressive register arc across sections: B bridge & A'' reprise lift gracefully
      const targetMelCenter = Math.round(
        70 + (this.sectionIndex === 2 ? 3 : this.sectionIndex === 3 ? 2 : 0) + effValence * 2,
      );
      const allowOctaveLift = this.sectionIndex !== 0 || effMelody > 0.58;

      // On phrase endings, keep the first singing resolution note and let it linger
      const eventsToPlay = isPhraseEnding ? phraseEvents.slice(0, 1) : phraseEvents;

      for (let i = 0; i < eventsToPlay.length; i++) {
        const ev = eventsToPlay[i];
        const midi = this.resolveMelodicMidi(
          ev,
          rootPc,
          pcs,
          this.tonicPc,
          this.currentMode,
          targetMelCenter,
          allowOctaveLift,
        );
        this.lastMelodyMidi = midi;

        const offset = ev.beatOffset * beatSec + (style === 'soft-jazz' ? swingOffset(i) : 0);
        const durBeats = isPhraseEnding ? Math.max(ev.durationBeats, 3.4) : ev.durationBeats;
        const durSec = durBeats * beatSec * (1.12 + win.sentenceLength * 0.25 * infl);
        const melVel = clamp(
          baseVel * (0.78 + effMelody * 0.42) * ev.velScale * this.rng.range(0.95, 1.05),
          0.14,
          modePreset.maxVelocity,
        );

        playNote(midi, offset, durSec, melVel, 'melody');

        // Signature Campion / Glass / Richter emotional octave doubling on phrase peaks!
        const shouldDoubleOctave =
          !isPhraseEnding &&
          i === 0 &&
          (this.sectionIndex === 2 || (this.sectionIndex === 1 && effMelody > 0.48) || effMelody > 0.68) &&
          midi <= 74;
        if (shouldDoubleOctave) {
          playNote(midi + 12, offset + 0.01, durSec * 0.92, melVel * 0.42, 'melody');
        }
      }
    }

    // ------------------------------------------------------------------
    // VOICE 4: Gentle independent inner counterpoint / lyrical echo
    // ------------------------------------------------------------------
    const counterActive =
      !isPhraseEnding &&
      effPolyphony > 0.42 &&
      (style === 'baroque' || (phraseBar % 2 === 1 && style !== 'ambient'));

    if (counterActive) {
      const lowerPool = buildScalePitchPool(this.tonicPc, this.currentMode, 52, 67).filter((m) =>
        pcs.includes(m % 12),
      );
      if (lowerPool.length > 0) {
        const steps = style === 'baroque' ? 2 : 1;
        for (let i = 0; i < steps; i++) {
          // Smooth contrary motion against melody register
          const targetCounter = this.lastMelodyMidi > 72 ? 57 : 62;
          const closest = lowerPool.reduce((best, cand) =>
            Math.abs(cand - targetCounter) < Math.abs(best - targetCounter) ? cand : best,
          );
          this.lastCounterMidi = closest;
          const off = style === 'baroque' ? (i * 2 + 1) * beatSec : beatSec * 2.5;
          playNote(closest, off, beatSec * 1.85, baseVel * (0.42 + effPolyphony * 0.16), 'counter');
        }
      }
    }

    this.activeNotes = Array.from(new Set(barNotes)).slice(-12);
    this.measureCount++;
    this.nextMeasureTime = measureStart + barDur;
  }

  private emitTelemetry(force: boolean): void {
    if (!this.onTelemetry) return;
    const now = performance.now();
    if (!force && now - this.lastTelemetryWallMs < 240) return;
    this.lastTelemetryWallMs = now;
    this.onTelemetry(this.getTelemetry());
  }
}
