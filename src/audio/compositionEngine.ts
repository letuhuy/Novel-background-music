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
import { exportEventsToMidiBlob, type RecordedMidiEvent } from './midiExport.ts';
import {
  buildScaleDegreePcs,
  buildScalePitchPool,
  chooseBassMidi,
  chooseNextDegree,
  formatKeyName,
  NOTE_NAMES,
  SeededRandom,
  shiftModeForValence,
  voiceLeadChord,
  type ModeName,
} from './musicTheory.ts';
import { AcousticPianoSynth } from './pianoSynth.ts';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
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

/**
 * Stateful, lookahead-scheduled polyphonic piano composition engine.
 *
 * Voices:
 *  1. Bass foundation (gentle anchor / fifth)
 *  2. Inner harmonic accompaniment (voice-led, style-differentiated)
 *  3. Primary melodic line (motif-derived, non-intrusive contour)
 *  4. Counterpoint / upper shimmer (independent contrary motion & dialogue echo)
 */
export class SilentChaptersEngine {
  private synth: AcousticPianoSynth;
  private book: AnalyzedBook | null = null;
  private activeBook: AnalyzedBook | null = null; // original or shuffled variant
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
  private progress = 0; // 0..1
  private sessionTargetSeconds = 7200;

  // Musical memory & state
  private measureCount = 0;
  private tonicPc = 2; // D default
  private baseMode: ModeName = 'dorian';
  private currentMode: ModeName = 'dorian';
  private currentDegree = 0;
  private prevVoicing: number[] = [57, 62, 66, 69];
  private recentDegrees: number[] = [];
  private recentChordKeys: string[] = [];
  private motifIntervals: number[] = [0, 2, 4, 2, 1];
  private lastMelodyMidi = 69;
  private lastCounterMidi = 62;
  private lastChapterIdx = -1;
  private lastTonicShiftMeasure = 0;
  private consecutiveSilenceMeasures = 0;
  private currentChordSymbol = 'Dm9';
  private activeNotes: number[] = [];
  private isSilencePhrase = false;
  private noveltyRolling = 0.5;

  // Recorded MIDI ring buffer (bounded to prevent memory leaks over 8+ hours)
  private midiBuffer: RecordedMidiEvent[] = [];
  private readonly maxMidiEvents = 720;

  // Listeners
  private onTelemetry: ((t: LiveMusicalTelemetry) => void) | null = null;
  private onBookComplete: (() => void) | null = null;
  private lastTelemetryWallMs = 0;
  private boundRecoveryHandler: (() => void) | null = null;

  constructor(initialSettings: EngineSettings) {
    this.targetSettings = { ...initialSettings };
    this.liveSettings = { ...initialSettings };
    this.synth = new AcousticPianoSynth(initialSettings.pianoQuality);
    this.synth.setOnLoadStateChange(() => {
      this.emitTelemetry(true);
    });

    if (typeof document !== 'undefined') {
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
    this.book = book;
    this.condition = options?.condition ?? this.condition;
    const effectiveSeed =
      options?.seed !== undefined ? options.seed : this.targetSettings.seed;
    const seedToken = effectiveSeed.trim()
      ? `${book.id}:${effectiveSeed.trim()}:${this.condition}`
      : `${book.id}:${Date.now()}:${Math.random()}`;
    this.rng = new SeededRandom(seedToken);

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

    // Reset musical state coherently to this novel's harmonic world
    if (this.condition === 'A') {
      this.tonicPc = 0; // neutral C / Am reference
      this.baseMode = 'major';
    } else {
      this.tonicPc = book.summary.suggestedTonicPc;
      this.baseMode = book.summary.suggestedMode;
    }
    this.currentMode = this.baseMode;
    this.currentDegree = 0;
    this.recentDegrees = [];
    this.recentChordKeys = [];
    this.measureCount = 0;
    this.lastChapterIdx = -1;
    this.lastTonicShiftMeasure = 0;
    this.consecutiveSilenceMeasures = 0;
    this.midiBuffer = [];

    // Derive initial signature motif intervals from book & seed
    const baseShapes: number[][] = [
      [0, 2, 4, 2, -1],
      [0, 3, 2, 5, 3],
      [0, -1, 2, 4, 2],
      [0, 4, 3, 1, 2],
      [0, 2, 5, 4, 1],
    ];
    this.motifIntervals = [...this.rng.pick(baseShapes)];
    this.lastMelodyMidi = 64 + (this.tonicPc % 7);
    this.lastCounterMidi = 57 + (this.tonicPc % 7);
    this.prevVoicing = voiceLeadChord(
      [this.tonicPc, (this.tonicPc + 4) % 12, (this.tonicPc + 7) % 12, (this.tonicPc + 11) % 12],
      [],
      60,
    );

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
    this.targetSettings = { ...this.targetSettings, ...partial };

    if (partial.volume !== undefined) {
      this.synth.setVolume(partial.volume);
    }

    if (partial.style !== undefined && partial.style !== prevStyle) {
      const styleMeta = getStyleMeta(partial.style);
      this.synth.setStyleAcoustics(styleMeta.reverbMix, styleMeta.feltCutoffHz);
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
    if (!this.book) return;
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
    this.synth.suspend();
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

  /**
   * Smoothly linearly interpolates adjacent overlapping analysis windows so
   * musical parameters never jump abruptly during reading progression.
   */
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
    // Gentle micro-rubato bounded strictly by listening mode ceiling
    const litDelta = (win.linguisticRhythm * 0.6 + win.tension * 0.4 - 0.35) * modePreset.maxBpmDelta * infl;
    return clamp(base + litDelta, 42, 114);
  }

  private schedulerTick(): void {
    if (!this.isPlaying || !this.book) return;

    const nowWall = performance.now();
    const dtSec = Math.min(0.5, Math.max(0, (nowWall - this.lastTickWallMs) / 1000));
    this.lastTickWallMs = nowWall;

    // Smooth live parameter interpolation (zero restarts or abrupt jumps)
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

    // Advance literary progression clock
    this.elapsedSeconds += dtSec * s.progressionRate;
    if (this.sessionTargetSeconds > 0) {
      this.progress = this.elapsedSeconds / this.sessionTargetSeconds;
      if (this.progress >= 1) {
        if (this.targetSettings.durationMode === 'continuous-library' && this.onBookComplete) {
          this.progress = 0;
          this.elapsedSeconds = 0;
          this.onBookComplete();
        } else {
          this.progress = 0;
          this.elapsedSeconds = 0;
        }
      }
    }

    const audioNow = this.synth.currentTime;
    const lookahead = 0.34;
    if (this.nextMeasureTime < audioNow - 0.5) {
      // Recover cleanly after tab throttling or device sleep
      this.nextMeasureTime = audioNow + 0.08;
    }

    while (this.nextMeasureTime < audioNow + lookahead) {
      this.scheduleNextMeasure(this.nextMeasureTime);
    }

    if (nowWall - this.lastTelemetryWallMs > 280) {
      this.emitTelemetry(false);
    }
  }

  private scheduleNextMeasure(measureStart: number): void {
    const win = this.sampleInterpolatedWindow(this.progress);
    const modePreset = getListeningModePreset(this.liveSettings.listeningMode);
    const style = this.liveSettings.style;
    const styleMeta = getStyleMeta(style);
    const s = this.liveSettings;
    const infl = this.condition === 'A' ? 0 : s.literaryInfluence;

    const bpm = this.getEffectiveBpm(win);
    const beatSec = 60 / bpm;
    // Ambient/Impressionist linger longer per harmonic measure for peaceful focus
    const beatsPerBar = style === 'ambient' ? 6 : style === 'impressionist' ? 5 : 4;
    const barDur = beatSec * beatsPerBar;

    // Blend literary features with user controls and neutral baseline
    const effValence = lerp(0.1, win.valence, infl);
    const effTension = clamp(
      lerp(0.18, win.tension * 0.85, infl) * (0.45 + s.intensity * 0.55),
      0,
      modePreset.maxTensionDissonance,
    );
    const effComplexity = clamp(
      s.harmonicComplexity * 0.62 + lerp(0.45, win.harmonicComplexity, infl) * 0.38,
      0,
      1,
    );
    const effDensity = clamp(
      s.rhythmicDensity * 0.68 + lerp(0.32, win.musicalDensity, infl) * 0.32,
      0.08,
      0.95,
    );
    const effPolyphony = s.polyphonicRichness;
    const effMelody = s.melodicProminence;
    const effNovelty = clamp(s.musicalNovelty * 0.72 + lerp(0.3, win.thematicNovelty, infl) * 0.28, 0, 1);

    // Subtle macro tonal drift along the circle of fifths on major setting shifts / chapter boundaries
    const chapterChanged =
      this.condition !== 'A' && this.lastChapterIdx !== -1 && win.chapterIndex !== this.lastChapterIdx;
    this.lastChapterIdx = win.chapterIndex;

    if (
      this.condition !== 'A' &&
      (this.measureCount - this.lastTonicShiftMeasure >= 16 || (chapterChanged && this.measureCount - this.lastTonicShiftMeasure >= 10))
    ) {
      if (win.settingShift > 0.52 || Math.abs(win.macroValence - win.valence) > 0.28 || chapterChanged) {
        const step = win.valence >= 0 ? 7 : 5; // fifth up (bright) or fourth up (warm inward)
        this.tonicPc = (this.tonicPc + step) % 12;
        this.lastTonicShiftMeasure = this.measureCount;
        // Gently vary motif shape when entering a new narrative phase
        if (this.rng.next() < 0.65) {
          this.motifIntervals = this.motifIntervals.map((iv, idx) =>
            idx === 0 ? 0 : idx % 2 === 1 ? -iv : iv,
          );
        }
      }
    }

    // Gradual modal shading governed by narrative valence & tension
    this.currentMode =
      this.condition === 'A'
        ? 'major'
        : shiftModeForValence(this.baseMode, effValence, effTension);

    // Decide chord change cadence (slower harmonic rhythm prevents listener fatigue)
    const chordEveryBars = style === 'ambient' ? 2 : style === 'minimalist' ? 2 : 1;
    const shouldAdvanceHarmony =
      this.measureCount === 0 || this.measureCount % chordEveryBars === 0;

    if (shouldAdvanceHarmony) {
      const phraseLength = chordEveryBars * 4;
      const phraseCadence = this.measureCount > 0 && this.measureCount % phraseLength === 0;
      this.currentDegree = phraseCadence
        ? 0
        : chooseNextDegree(
            this.currentDegree,
            effValence,
            effTension,
            modePreset.cadenceAvoidance,
            this.recentDegrees,
            style,
            this.rng,
          );
      this.recentDegrees.push(this.currentDegree);
      if (this.recentDegrees.length > 10) this.recentDegrees.shift();
      // Natural damper pedal lift & re-press at chord changes so harmonies breathe cleanly
      this.synth.setPedal(false, Math.max(this.synth.currentTime, measureStart - 0.06));
      this.synth.setPedal(
        style !== 'baroque' && style !== 'classical' ? true : this.rng.next() < 0.72,
        measureStart + 0.02,
      );
    }

    // Musically meaningful breathing silence
    const silenceProb = clamp(
      s.silenceAmount * 0.52 + (chapterChanged ? 0.22 : 0) + (win.punctuationDensity * 0.1 * infl) - 0.08,
      0,
      0.62,
    );
    const shouldBreathe =
      this.measureCount > 1 &&
      this.consecutiveSilenceMeasures < 1 &&
      this.rng.next() < silenceProb * 0.55;
    this.isSilencePhrase = shouldBreathe;
    if (shouldBreathe) {
      this.consecutiveSilenceMeasures++;
    } else {
      this.consecutiveSilenceMeasures = 0;
    }

    // Build chord & smooth minimal-motion voicing
    const { pcs, quality } = buildScaleDegreePcs(
      this.tonicPc,
      this.currentMode,
      this.currentDegree,
      effComplexity,
      style,
      effTension,
    );
    const rootPc = pcs[0] ?? this.tonicPc;
    this.currentChordSymbol = `${NOTE_NAMES[rootPc]}${quality}`;

    const targetCenter = Math.round(58 + effValence * 4 + (win.descriptiveDensity - 0.4) * 3 * infl);
    const nextVoicing = voiceLeadChord(pcs, this.prevVoicing, targetCenter);

    // Track repetition avoidance metric
    const chordKey = `${this.tonicPc}:${this.currentMode}:${this.currentDegree}:${quality}`;
    const repeats = this.recentChordKeys.filter((k) => k === chordKey).length;
    this.recentChordKeys.push(chordKey);
    if (this.recentChordKeys.length > 12) this.recentChordKeys.shift();
    const instNovelty = clamp(1 - repeats * 0.32 + effNovelty * 0.25, 0.15, 0.98);
    this.noveltyRolling = lerp(this.noveltyRolling, instNovelty, 0.25);

    this.prevVoicing = nextVoicing;
    const bassMidi = chooseBassMidi(rootPc, 36, 49);

    // Base velocity envelope (strictly bounded by listening mode ceiling)
    const baseVel = clamp(
      (0.2 + s.intensity * 0.36 + (win.intensity - 0.3) * 0.08 * infl) *
        (chapterChanged ? 0.86 : 1),
      0.1,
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
      const safeVel = clamp(vel, 0.05, modePreset.maxVelocity);
      const tStart = measureStart + offsetSec;
      this.synth.scheduleNote({
        midi,
        startTime: tStart,
        duration: durSec,
        velocity: safeVel,
        role,
      });
      barNotes.push(midi);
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
    // VOICE 1: Bass foundation (always gentle, anchor of harmonic coherence)
    // ------------------------------------------------------------------
    if (shouldAdvanceHarmony && !shouldBreathe) {
      playNote(bassMidi, 0, barDur * (style === 'ambient' ? 1.55 : 1.05), baseVel * 0.82, 'bass');
      if (
        (style === 'romantic' || style === 'classical' || effPolyphony > 0.55) &&
        effDensity > 0.25 &&
        this.rng.next() < 0.72
      ) {
        // Gentle open fifth foundation on beat 3
        playNote(
          bassMidi + 7,
          beatSec * 2 + this.rng.range(-0.015, 0.025),
          barDur * 0.58,
          baseVel * 0.52,
          'bass',
        );
      }
    } else if (shouldBreathe && this.rng.next() < 0.55) {
      // Quiet solitary pedal resonance during breathing phrases
      playNote(bassMidi, 0.08, barDur * 1.4, baseVel * 0.42, 'bass');
    }

    // ------------------------------------------------------------------
    // VOICE 2: Inner polyphonic accompaniment (style-differentiated)
    // ------------------------------------------------------------------
    if (!shouldBreathe) {
      if (style === 'classical') {
        // Poised Alberti-inspired gentle broken figure
        const pattern = [0, 2, 1, 2, 0, 2, 1, 2];
        const steps = effDensity > 0.48 ? 8 : 4;
        const stepDur = barDur / steps;
        for (let i = 0; i < steps; i++) {
          if (i > 0 && this.rng.next() < s.silenceAmount * 0.22) continue;
          const midi = nextVoicing[pattern[i] % nextVoicing.length];
          playNote(
            midi,
            i * stepDur + this.rng.range(-0.01, 0.018),
            stepDur * 1.45,
            baseVel * (i % 2 === 0 ? 0.58 : 0.46),
            'inner',
          );
        }
      } else if (style === 'romantic') {
        // Lush rolled left-hand arpeggiated harmony
        const rollStep = 0.065 + (1 - effDensity) * 0.055;
        nextVoicing.forEach((m, idx) => {
          playNote(m, idx * rollStep, barDur * 1.15, baseVel * (0.56 - idx * 0.04), 'inner');
        });
        if (effDensity > 0.35 && nextVoicing.length >= 2) {
          const mid = nextVoicing[nextVoicing.length - 1];
          playNote(mid, beatSec * 2.5 + this.rng.range(-0.02, 0.03), barDur * 0.55, baseVel * 0.48, 'inner');
        }
      } else if (style === 'impressionist') {
        // Floating staggered chords with shimmer upper tones
        const spread = 0.14 + (1 - effDensity) * 0.18;
        nextVoicing.forEach((m, idx) => {
          if (idx > 0 && this.rng.next() < s.silenceAmount * 0.18) return;
          playNote(
            m,
            idx * spread + this.rng.range(0, 0.06),
            barDur * 1.35,
            baseVel * (0.54 - idx * 0.03),
            'inner',
          );
        });
        if (this.rng.next() < 0.45 + win.descriptiveDensity * 0.35 * infl) {
          const hi = nextVoicing[nextVoicing.length - 1] + 12;
          playNote(hi, beatSec * this.rng.range(2.2, 3.8), beatSec * 3.1, baseVel * 0.38, 'shimmer');
        }
      } else if (style === 'minimalist') {
        // Slowly evolving additive pulse cell (shifted gently each bar to prevent mechanical loops)
        const cellLen = 2 + (this.measureCount % 2 === 0 ? 1 : 0);
        const cell = nextVoicing.slice(0, Math.min(nextVoicing.length, cellLen + 1));
        const subdivisions = effDensity > 0.4 ? 6 : 4;
        const stepDur = barDur / subdivisions;
        const phaseShift = this.measureCount % Math.max(1, cell.length);
        for (let i = 0; i < subdivisions; i++) {
          if (this.rng.next() < s.silenceAmount * 0.25) continue;
          const m = cell[(i + phaseShift) % cell.length];
          playNote(m, i * stepDur, stepDur * 1.85, baseVel * (i === 0 ? 0.58 : 0.44), 'inner');
        }
      } else if (style === 'ambient') {
        // Expansive felt-damped harmonic cloud
        nextVoicing.forEach((m, idx) => {
          playNote(
            m,
            idx * 0.28 + this.rng.range(0, 0.12),
            barDur * 1.6,
            baseVel * 0.42,
            'inner',
          );
        });
      } else if (style === 'soft-jazz') {
        // Warm Bill Evans-style rootless comping with subtle swing
        nextVoicing.forEach((m, idx) => {
          playNote(m, idx * 0.025, beatSec * 2.2, baseVel * 0.5, 'inner');
        });
        if (this.rng.next() < 0.65 && effDensity > 0.22) {
          const compBeat = 2.5;
          nextVoicing.slice(1).forEach((m, idx) => {
            playNote(
              m,
              compBeat * beatSec + swingOffset(1) + idx * 0.022,
              beatSec * 1.9,
              baseVel * 0.39,
              'inner',
            );
          });
        }
      } else {
        // Baroque: poised lower voice walking steadily under contrapuntal lines
        const steps = 4;
        for (let i = 0; i < steps; i++) {
          const m = nextVoicing[i % nextVoicing.length] - (i === 0 ? 0 : 0);
          playNote(m, i * beatSec, beatSec * 1.15, baseVel * (i % 2 === 0 ? 0.54 : 0.44), 'inner');
        }
      }
    }

    // ------------------------------------------------------------------
    // VOICE 3: Primary melodic line (motif-derived, understated contour)
    // ------------------------------------------------------------------
    const melodicScale = buildScalePitchPool(this.tonicPc, this.currentMode, 60, 81);
    const shouldPlayMelody =
      !shouldBreathe && this.rng.next() < 0.32 + effMelody * 0.62;

    if (shouldPlayMelody && melodicScale.length > 4) {
      const noteCount = clamp(
        Math.round(
          (style === 'ambient' ? 1 : style === 'baroque' ? 3.5 : 2) +
            effDensity * 2.2 +
            (1 - win.sentenceLength) * 0.8 * infl -
            s.silenceAmount * 1.5,
        ),
        1,
        style === 'ambient' ? 2 : 5,
      );

      let curIdx = melodicScale.findIndex((m) => m >= this.lastMelodyMidi);
      if (curIdx === -1) curIdx = Math.floor(melodicScale.length * 0.5);

      const motifAnchor = this.measureCount % this.motifIntervals.length;
      const beatSpacing = barDur / Math.max(1, noteCount + 0.5);
      const chordToneIndices = melodicScale.flatMap((midi, idx) =>
        pcs.includes(midi % 12) ? [idx] : [],
      );

      for (let i = 0; i < noteCount; i++) {
        // Controlled stepwise motion with motif recall driven by character recurrence
        const recallMotif = this.rng.next() < 0.45 + win.characterRecurrence * 0.35 * infl;
        const delta = recallMotif
          ? this.motifIntervals[(motifAnchor + i) % this.motifIntervals.length]
          : this.rng.pick([-2, -1, -1, 0, 1, 1, 2]);
        const noveltyJump = this.rng.next() < effNovelty * 0.08 ? this.rng.pick([-3, 3]) : 0;

        curIdx = clamp(curIdx + Math.round((delta + noveltyJump) * 0.65), 1, melodicScale.length - 2);
        if (i % 2 === 0 && chordToneIndices.length > 0) {
          curIdx = chordToneIndices.reduce((closest, candidate) =>
            Math.abs(candidate - curIdx) < Math.abs(closest - curIdx) ? candidate : closest,
          );
        }
        const midi = melodicScale[curIdx];
        this.lastMelodyMidi = midi;

        const offset =
          0.18 * beatSec +
          i * beatSpacing +
          swingOffset(i);
        const dur =
          beatSpacing * (1.25 + win.sentenceLength * 0.8 * infl + (style === 'ambient' ? 1.4 : 0));
        const vel =
          baseVel *
          (0.62 + effMelody * 0.42) *
          (i === 0 ? 1.0 : 0.88) *
          this.rng.range(0.86, 1.05);

        playNote(midi, Math.max(0, offset), dur, vel, 'melody');
      }
    }

    // ------------------------------------------------------------------
    // VOICE 4: Independent counterpoint / dialogue answer voice
    // ------------------------------------------------------------------
    const counterActive =
      !shouldBreathe &&
      effPolyphony > 0.32 &&
      (style === 'baroque' ||
        this.rng.next() < effPolyphony * 0.24 + win.dialogueFreq * 0.18 * infl);

    if (counterActive && melodicScale.length > 4) {
      const lowerPool = buildScalePitchPool(this.tonicPc, this.currentMode, 52, 69).filter((m) =>
        pcs.includes(m % 12),
      );
      if (lowerPool.length > 3) {
        let cIdx = lowerPool.findIndex((m) => m >= this.lastCounterMidi);
        if (cIdx === -1) cIdx = Math.floor(lowerPool.length * 0.5);
        const steps = style === 'baroque' ? 3 : 1;
        for (let i = 0; i < steps; i++) {
          // Gentle contrary motion away from melody register
          const move = this.lastMelodyMidi > 70 ? -1 : 1;
          cIdx = clamp(cIdx + (this.rng.next() < 0.65 ? move : -move), 0, lowerPool.length - 1);
          const midi = lowerPool[cIdx];
          this.lastCounterMidi = midi;
          const off = barDur * (0.34 + i * 0.31) + this.rng.range(-0.02, 0.03);
          playNote(midi, off, beatSec * 1.9, baseVel * (0.45 + effPolyphony * 0.2), 'counter');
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
