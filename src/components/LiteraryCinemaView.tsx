import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Image as ImageIcon,
  Info,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { LivingPaintingStage } from './LivingPaintingStage.tsx';
import type {
  AnalyzedBook,
  CinemaPreferences,
  EngineSettings,
  ExcerptSizeId,
  ExcerptSpeedId,
  LiveMusicalTelemetry,
  PaintingItem,
  PaintingMood,
  PlayerModeId,
} from '../types/domain.ts';
import {
  DEFAULT_CINEMA_PREFS,
  deriveNarrativeMood,
  EXCERPT_SIZE_LABELS,
  EXCERPT_SPEED_LABELS,
  EXCERPT_SPEED_SECONDS,
  extractSequentialExcerpts,
  findNearestExcerptIndex,
  formatChapterLabel,
  MOOD_LABELS,
  prefetchBookPaintings,
  preloadPainting,
  selectNextPainting,
} from '../visual/paintingEngine.ts';
import { formatTime } from '../utils/storage.ts';

interface LiteraryCinemaViewProps {
  book: AnalyzedBook;
  paintings: PaintingItem[];
  playerMode: Extract<PlayerModeId, 'cinema' | 'gallery'>;
  isPlaying: boolean;
  settings: EngineSettings;
  telemetry: LiveMusicalTelemetry;
  onModeChange: (mode: PlayerModeId) => void;
  onBackToLibrary: () => void;
  onTogglePlay: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onSeek: (progress: number) => void;
}

const PREFS_STORAGE_KEY = 'novel_music_cinema_prefs_v1';

function loadCinemaPrefs(): CinemaPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_CINEMA_PREFS;
    return { ...DEFAULT_CINEMA_PREFS, ...(JSON.parse(raw) as Partial<CinemaPreferences>) };
  } catch {
    return DEFAULT_CINEMA_PREFS;
  }
}

function useSystemReducedMotion(): boolean {
  const [prefers, setPrefers] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefers(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return prefers;
}

const EXCERPT_SIZE_CLASSES: Record<ExcerptSizeId, string> = {
  sm: 'text-[clamp(1.1rem,2vw,1.35rem)] leading-[1.6]',
  md: 'text-[clamp(1.3rem,2.45vw,1.72rem)] leading-[1.52]',
  lg: 'text-[clamp(1.5rem,3vw,2.05rem)] leading-[1.46]',
  xl: 'text-[clamp(1.7rem,3.5vw,2.4rem)] leading-[1.4]',
};

export const LiteraryCinemaView: React.FC<LiteraryCinemaViewProps> = ({
  book,
  paintings,
  playerMode,
  isPlaying,
  settings,
  telemetry,
  onModeChange,
  onBackToLibrary,
  onTogglePlay,
  onVolumeChange,
  onToggleMute,
  onSeek,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const systemReducedMotion = useSystemReducedMotion();
  const [prefs, setPrefs] = useState<CinemaPreferences>(loadCinemaPrefs);
  const reducedMotion = systemReducedMotion || prefs.reducedMotionOverride;

  const [controlsVisible, setControlsVisible] = useState(true);
  const [showInfo, setShowInfo] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [mood, setMood] = useState<PaintingMood>('serene');
  const [currentPainting, setCurrentPainting] = useState<PaintingItem | null>(null);
  const [paintingHistory, setPaintingHistory] = useState<PaintingItem[]>([]);
  const recentIdsRef = useRef<string[]>([]);

  const excerptSlides = useMemo(() => extractSequentialExcerpts(book), [book]);
  const [excerptIdx, setExcerptIdx] = useState(() =>
    findNearestExcerptIndex(excerptSlides, telemetry.progress),
  );
  const [excerptVisible, setExcerptVisible] = useState(true);
  const hideTimerRef = useRef<number | null>(null);

  // Persist cinema preferences locally
  const updatePrefs = useCallback((partial: Partial<CinemaPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...partial };
      try {
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota
      }
      return next;
    });
  }, []);

  // Derive smooth narrative mood with hysteresis (never jumps abruptly)
  useEffect(() => {
    if (!prefs.syncToNarrative) return;
    setMood((prev) => deriveNarrativeMood(telemetry, prev));
  }, [
    telemetry.currentTension,
    telemetry.currentValence,
    telemetry.currentDensity,
    telemetry.progress,
    prefs.syncToNarrative,
  ]);

  // Initialize painting set when book or curated paintings change
  useEffect(() => {
    if (paintings.length === 0) {
      setCurrentPainting(null);
      return;
    }
    const preferPortrait =
      typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.1;
    const first =
      selectNextPainting(paintings, mood, null, [], preferPortrait) || paintings[0];
    recentIdsRef.current = [first.id];
    setCurrentPainting(first);
    setPaintingHistory([first]);
    prefetchBookPaintings(paintings, first.imageUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id, paintings]);

  // Reset excerpt index smoothly when switching novels
  useEffect(() => {
    setExcerptIdx(findNearestExcerptIndex(excerptSlides, telemetry.progress));
    setExcerptVisible(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  // Advance to a new painting smoothly with preload before swap
  const advancePainting = useCallback(
    async (explicitMood?: PaintingMood) => {
      if (paintings.length <= 1) return;
      const preferPortrait =
        typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.1;
      const next = selectNextPainting(
        paintings,
        explicitMood || mood,
        currentPainting?.id || null,
        recentIdsRef.current,
        preferPortrait,
      );
      if (!next) return;
      await preloadPainting(next.imageUrl);
      recentIdsRef.current = [...recentIdsRef.current.slice(-6), next.id];
      setCurrentPainting(next);
      setPaintingHistory((prev) => [...prev.slice(-14), next]);
    },
    [paintings, mood, currentPainting?.id],
  );

  const stepBackPainting = useCallback(() => {
    setPaintingHistory((prev) => {
      if (prev.length <= 1) return prev;
      const nextHistory = prev.slice(0, -1);
      const target = nextHistory[nextHistory.length - 1];
      setCurrentPainting(target);
      return nextHistory;
    });
  }, []);

  // Automatically evolve paintings every 60..180s (default 95s) during listening
  useEffect(() => {
    if (!isPlaying || paintings.length <= 1) return;
    const holdMs = Math.max(60, Math.min(180, prefs.holdSeconds)) * 1000;
    const id = window.setInterval(() => {
      void advancePainting();
    }, holdMs);
    return () => window.clearInterval(id);
  }, [isPlaying, paintings.length, prefs.holdSeconds, advancePainting]);

  // Keep running excerpts flowing gently in Literary Cinema mode
  useEffect(() => {
    if (playerMode !== 'cinema' || excerptSlides.length <= 1) return;
    const speedMs = EXCERPT_SPEED_SECONDS[prefs.excerptSpeed] * 1000;
    const intervalId = window.setInterval(() => {
      if (!isPlaying) return;
      setExcerptVisible(false);
      window.setTimeout(() => {
        setExcerptIdx((prev) => (prev + 1) % excerptSlides.length);
        setExcerptVisible(true);
      }, reducedMotion ? 80 : 1200);
    }, speedMs);
    return () => window.clearInterval(intervalId);
  }, [playerMode, excerptSlides.length, prefs.excerptSpeed, isPlaying, reducedMotion]);

  const stepExcerpt = useCallback(
    (delta: number) => {
      if (excerptSlides.length === 0) return;
      setExcerptVisible(false);
      window.setTimeout(() => {
        setExcerptIdx((prev) => (prev + delta + excerptSlides.length) % excerptSlides.length);
        setExcerptVisible(true);
      }, reducedMotion ? 40 : 320);
    },
    [excerptSlides.length, reducedMotion],
  );

  // Auto-hide controls after 4.5s of inactivity during active playback
  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (isPlaying && !showInfo && !showSettings) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 4500);
    }
  }, [isPlaying, showInfo, showSettings]);

  useEffect(() => {
    if (!isPlaying || showInfo || showSettings) {
      setControlsVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      return;
    }
    hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), 4500);
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [isPlaying, showInfo, showSettings]);

  // Fullscreen toggle synced with browser Fullscreen API
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        const el = containerRef.current || document.documentElement;
        if (el.requestFullscreen) await el.requestFullscreen();
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial on restricted mobile browsers
    }
  }, []);

  // Keyboard shortcuts for effortless gallery listening
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      wakeControls();

      if (e.key === 'Escape') {
        if (showInfo) setShowInfo(false);
        else if (showSettings) setShowSettings(false);
        else onModeChange('classic');
      } else if (e.key === 'ArrowRight') {
        void advancePainting();
      } else if (e.key === 'ArrowLeft') {
        stepBackPainting();
      } else if (e.key.toLowerCase() === 'm') {
        onToggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    wakeControls,
    showInfo,
    showSettings,
    onModeChange,
    advancePainting,
    stepBackPainting,
    onToggleMute,
    toggleFullscreen,
  ]);

  const handleJumpChapter = (chapterIndex: number) => {
    const ch = book.chapters[chapterIndex];
    if (!ch) return;
    onSeek(ch.startProgress);
    const matchingSlide = excerptSlides.findIndex((s) => s.chapterIndex >= chapterIndex);
    if (matchingSlide >= 0) {
      setExcerptVisible(false);
      window.setTimeout(() => {
        setExcerptIdx(matchingSlide);
        setExcerptVisible(true);
      }, 220);
    }
  };

  const activeExcerpt = excerptSlides[excerptIdx] || null;
  const displayChapter =
    playerMode === 'cinema' && activeExcerpt
      ? formatChapterLabel(activeExcerpt.chapterTitle)
      : formatChapterLabel(telemetry.currentChapterTitle);

  return (
    <div
      ref={containerRef}
      onPointerMove={wakeControls}
      onClick={wakeControls}
      className="fixed inset-0 z-40 flex h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#181614] text-[#F6F2EA] select-none"
      role="region"
      aria-label={playerMode === 'cinema' ? 'Literary Cinema' : 'Art Gallery'}
    >
      {/* Living Paintings Full-Bleed Atmospheric Stage */}
      <LivingPaintingStage
        painting={currentPainting}
        mood={mood}
        tension={telemetry.currentTension}
        valence={telemetry.currentValence}
        activeNoteCount={telemetry.activeNotes.length}
        isPlaying={isPlaying}
        transitionSeconds={prefs.transitionSeconds}
        showExcerptScrim={playerMode === 'cinema'}
        ambientMotes={prefs.ambientMotes}
        reducedMotion={reducedMotion}
        fallbackToneHex={book.cover.clothHex}
      />

      {/* TOP AUTO-HIDING BAR */}
      <header
        onClick={(e) => e.stopPropagation()}
        className={`relative z-20 flex flex-wrap items-center justify-between gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 sm:px-7 sm:pt-5 transition-opacity duration-700 ${
          controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        {/* Left: Back + Title */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackToLibrary}
            aria-label="Back to library"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#F6F2EA]/20 bg-[#181614]/45 text-[#F6F2EA] backdrop-blur-sm transition-colors hover:border-[#CBB282]/70 hover:text-[#CBB282] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate font-serif text-lg leading-tight font-medium text-[#F6F2EA] sm:text-xl">
              {book.title}
            </h1>
            <p className="truncate text-[11px] tracking-[0.03em] text-[#F6F2EA]/72">
              {book.author}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="italic">{displayChapter}</span>
            </p>
          </div>
        </div>

        {/* Center/Right: Seamless 3-mode Switcher + Artwork Info + Fullscreen */}
        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center rounded-full border border-[#F6F2EA]/20 bg-[#181614]/50 p-0.5 backdrop-blur-sm"
            role="tablist"
            aria-label="Player mode"
          >
            {(
              [
                ['cinema', 'Cinema'],
                ['gallery', 'Gallery'],
                ['classic', 'Classic'],
              ] as Array<[PlayerModeId, string]>
            ).map(([id, label]) => {
              const active = playerMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onModeChange(id)}
                  className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer sm:px-3.5 sm:text-xs ${
                    active
                      ? 'bg-[#CBB282] text-[#181614]'
                      : 'text-[#F6F2EA]/80 hover:text-[#F6F2EA]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setShowSettings(false);
              setShowInfo((v) => !v);
            }}
            aria-label="Painting details and attribution"
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-sm transition-colors cursor-pointer ${
              showInfo
                ? 'border-[#CBB282] bg-[#CBB282]/20 text-[#CBB282]'
                : 'border-[#F6F2EA]/20 bg-[#181614]/45 text-[#F6F2EA] hover:border-[#CBB282]/60 hover:text-[#CBB282]'
            }`}
          >
            <Info className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="hidden h-10 w-10 items-center justify-center rounded-full border border-[#F6F2EA]/20 bg-[#181614]/45 text-[#F6F2EA] backdrop-blur-sm transition-colors hover:border-[#CBB282]/60 hover:text-[#CBB282] sm:inline-flex cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* MIDDLE / LOWER GALLERY STAGE: Running Literary Excerpts (Cinema mode only) */}
      <div className="relative z-10 flex flex-1 flex-col justify-end px-6 pb-6 sm:px-12 sm:pb-10">
        {playerMode === 'cinema' && activeExcerpt && (
          <div
            className={`mx-auto w-full max-w-3xl text-center transition-opacity ${
              reducedMotion ? 'duration-150' : 'duration-1000'
            } ${excerptVisible ? 'opacity-100' : 'opacity-0'}`}
          >
            <div className="mx-auto mb-5 h-px w-12 bg-[#CBB282]/65" aria-hidden="true" />
            <blockquote
              className={`font-serif font-normal tracking-[0.005em] text-[#F6F2EA] [text-wrap:balance] ${EXCERPT_SIZE_CLASSES[prefs.excerptSize]}`}
              style={{
                textShadow: '0 2px 24px rgba(10, 9, 8, 0.72), 0 1px 4px rgba(10, 9, 8, 0.85)',
              }}
            >
              “{activeExcerpt.text}”
            </blockquote>
            <p className="mt-4 font-sans text-[11px] tracking-[0.12em] uppercase text-[#CBB282]/88">
              {formatChapterLabel(activeExcerpt.chapterTitle)}
              {activeExcerpt.dominantTheme ? (
                <>
                  <span className="mx-2 opacity-60">·</span>
                  <span>{activeExcerpt.dominantTheme}</span>
                </>
              ) : null}
            </p>
          </div>
        )}

        {/* Art Gallery subtle museum plaque when excerpts are hidden */}
        {playerMode === 'gallery' && currentPainting && (
          <div
            className={`max-w-md transition-opacity duration-700 ${
              controlsVisible ? 'opacity-95' : 'opacity-45'
            }`}
          >
            <p className="font-serif text-lg leading-snug text-[#F6F2EA]">
              {currentPainting.title}
            </p>
            <p className="mt-0.5 text-xs text-[#F6F2EA]/75">
              {currentPainting.artist}, <span className="font-mono">{currentPainting.date}</span>
              <span className="mx-1.5 opacity-50">·</span>
              {currentPainting.institution}
            </p>
          </div>
        )}
      </div>

      {/* BOTTOM AUTO-HIDING TRANSPORT & CONTROLS BAR */}
      <footer
        onClick={(e) => e.stopPropagation()}
        className={`relative z-20 px-4 pt-2 pb-[max(1.1rem,env(safe-area-inset-bottom))] sm:px-7 sm:pb-6 transition-opacity duration-700 ${
          controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="mx-auto max-w-5xl rounded-xl border border-[#F6F2EA]/12 bg-[#181614]/58 px-4 py-3 backdrop-blur-md sm:px-5 sm:py-3.5">
          {/* Thin narrative progress scrub bar */}
          <div className="mb-3 flex items-center gap-3">
            <span className="font-mono text-[10px] text-[#F6F2EA]/68 tabular-nums">
              {formatTime(telemetry.elapsedSeconds)}
            </span>
            <div
              className="group relative flex h-5 flex-1 cursor-pointer items-center"
              role="slider"
              aria-label="Narrative progression"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(telemetry.progress * 100)}
              tabIndex={0}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const p = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                onSeek(p);
                const nearest = findNearestExcerptIndex(excerptSlides, p);
                setExcerptIdx(nearest);
              }}
            >
              <div className="h-[2px] w-full bg-[#F6F2EA]/22">
                <div
                  className="h-full bg-[#CBB282] transition-[width] duration-300"
                  style={{ width: `${Math.min(100, telemetry.progress * 100)}%` }}
                />
              </div>
            </div>
            <span className="font-mono text-[10px] text-[#F6F2EA]/68 tabular-nums">
              {formatTime(telemetry.sessionTargetSeconds)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Left: Play/Pause + Painting Prev/Next */}
            <div className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause music' : 'Play music'}
                className="inline-flex h-11 min-w-[44px] items-center justify-center gap-2 rounded-full bg-[#CBB282] px-4 text-xs font-medium text-[#181614] transition-colors hover:bg-[#DEC79A] cursor-pointer"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span className="hidden sm:inline">{isPlaying ? 'Pause' : 'Listen'}</span>
              </button>

              <button
                type="button"
                onClick={stepBackPainting}
                disabled={paintingHistory.length <= 1}
                aria-label="Previous painting"
                title="Previous painting (←)"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#F6F2EA]/18 text-[#F6F2EA]/85 transition-colors hover:border-[#CBB282]/65 hover:text-[#CBB282] disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => void advancePainting()}
                aria-label="Next painting"
                title="Next painting (→)"
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#F6F2EA]/18 px-3 text-xs text-[#F6F2EA]/88 transition-colors hover:border-[#CBB282]/65 hover:text-[#CBB282] cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Next painting</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Center: subtle quiet artwork / mood label on larger screens */}
            {currentPainting && (
              <div className="hidden min-w-0 flex-1 px-2 text-center lg:block">
                <p className="truncate font-serif text-sm text-[#F6F2EA]/90">
                  {currentPainting.title}
                </p>
                <p className="truncate text-[10px] tracking-[0.06em] uppercase text-[#CBB282]/80">
                  {currentPainting.artist} · {MOOD_LABELS[mood]}
                  {telemetry.currentKeyName ? ` · ${telemetry.currentKeyName}` : ''}
                </p>
              </div>
            )}

            {/* Right: Volume + Cinema Display Settings */}
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={settings.volume > 0.01 ? 'Mute' : 'Unmute'}
                  className="inline-flex h-9 w-9 items-center justify-center text-[#F6F2EA]/80 hover:text-[#CBB282] cursor-pointer"
                >
                  {settings.volume > 0.01 ? (
                    <Volume2 className="h-4 w-4" />
                  ) : (
                    <VolumeX className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={settings.volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="nm-cinema-slider w-20 sm:w-24"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowInfo(false);
                  setShowSettings((v) => !v);
                }}
                aria-label="Display and reading preferences"
                className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors cursor-pointer ${
                  showSettings
                    ? 'border-[#CBB282] bg-[#CBB282]/20 text-[#CBB282]'
                    : 'border-[#F6F2EA]/18 text-[#F6F2EA]/88 hover:border-[#CBB282]/65 hover:text-[#CBB282]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Salon</span>
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* MUSEUM WALL-LABEL ATTRIBUTION CARD */}
      {showInfo && currentPainting && (
        <aside
          onClick={(e) => e.stopPropagation()}
          className="fixed right-4 top-20 z-30 w-[calc(100%-2rem)] max-w-sm rounded-lg border border-[#F6F2EA]/18 bg-[#181614]/88 p-5 text-[#F6F2EA] shadow-2xl backdrop-blur-xl sm:right-7"
          aria-label="Artwork provenance"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] tracking-[0.14em] uppercase text-[#CBB282]">
                Curated plate · {MOOD_LABELS[currentPainting.mood]}
              </p>
              <h2 className="mt-1 font-serif text-2xl leading-tight font-medium text-[#F6F2EA]">
                {currentPainting.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowInfo(false)}
              aria-label="Close artwork details"
              className="p-1 text-[#F6F2EA]/65 hover:text-[#F6F2EA] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <dl className="mt-4 space-y-2 border-t border-[#F6F2EA]/12 pt-4 text-xs text-[#F6F2EA]/82">
            <div className="flex justify-between gap-4">
              <dt className="text-[#F6F2EA]/52">Artist</dt>
              <dd className="text-right font-medium text-[#F6F2EA]">{currentPainting.artist}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#F6F2EA]/52">Date</dt>
              <dd className="font-mono text-right">{currentPainting.date}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#F6F2EA]/52">Collection</dt>
              <dd className="text-right">{currentPainting.institution}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#F6F2EA]/52">License</dt>
              <dd className="text-right">{currentPainting.license}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#F6F2EA]/52">Novel gallery</dt>
              <dd className="text-right">{paintings.length} paintings</dd>
            </div>
          </dl>
          <div className="mt-4 flex items-center justify-between border-t border-[#F6F2EA]/12 pt-3">
            <a
              href={currentPainting.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-[#CBB282] hover:underline"
            >
              Wikimedia Commons
              <ExternalLink className="h-3 w-3" />
            </a>
            <span className="font-mono text-[10px] text-[#F6F2EA]/52">
              {telemetry.currentKeyName} · {telemetry.currentChordSymbol}
            </span>
          </div>
        </aside>
      )}

      {/* SALON READING & LIVING PAINTING PREFERENCES POPOVER */}
      {showSettings && (
        <aside
          onClick={(e) => e.stopPropagation()}
          className="fixed bottom-28 right-4 z-30 w-[calc(100%-2rem)] max-w-sm rounded-lg border border-[#F6F2EA]/18 bg-[#181614]/90 p-5 text-[#F6F2EA] shadow-2xl backdrop-blur-xl sm:bottom-24 sm:right-7"
          aria-label="Salon display preferences"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-medium text-[#F6F2EA]">Salon settings</h2>
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              aria-label="Close salon settings"
              className="p-1 text-[#F6F2EA]/65 hover:text-[#F6F2EA] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 space-y-4 text-xs">
            {/* Chapter jump */}
            {book.chapters.length > 0 && (
              <label className="block text-[#F6F2EA]/72">
                Jump to chapter
                <select
                  value={
                    playerMode === 'cinema' && activeExcerpt
                      ? activeExcerpt.chapterIndex
                      : telemetry.currentChapterIndex
                  }
                  onChange={(e) => handleJumpChapter(Number(e.target.value))}
                  className="mt-1.5 w-full rounded border border-[#F6F2EA]/20 bg-[#23201C] px-2.5 py-2 text-xs text-[#F6F2EA] outline-none focus:border-[#CBB282]"
                >
                  {book.chapters.map((ch) => (
                    <option key={ch.index} value={ch.index}>
                      {formatChapterLabel(ch.title)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {playerMode === 'cinema' && (
              <>
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[#F6F2EA]/72">Excerpt pace</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => stepExcerpt(-1)}
                        className="rounded border border-[#F6F2EA]/18 px-1.5 py-0.5 text-[10px] hover:border-[#CBB282] cursor-pointer"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        onClick={() => stepExcerpt(1)}
                        className="rounded border border-[#F6F2EA]/18 px-1.5 py-0.5 text-[10px] hover:border-[#CBB282] cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['slow', 'medium', 'brisk'] as ExcerptSpeedId[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updatePrefs({ excerptSpeed: id })}
                        className={`rounded border py-1.5 text-[11px] transition-colors cursor-pointer ${
                          prefs.excerptSpeed === id
                            ? 'border-[#CBB282] bg-[#CBB282]/20 text-[#CBB282]'
                            : 'border-[#F6F2EA]/16 text-[#F6F2EA]/75 hover:text-[#F6F2EA]'
                        }`}
                      >
                        {EXCERPT_SPEED_LABELS[id]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-[#F6F2EA]/72">Excerpt size</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['sm', 'md', 'lg', 'xl'] as ExcerptSizeId[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updatePrefs({ excerptSize: id })}
                        className={`rounded border py-1.5 text-[11px] transition-colors cursor-pointer ${
                          prefs.excerptSize === id
                            ? 'border-[#CBB282] bg-[#CBB282]/20 text-[#CBB282]'
                            : 'border-[#F6F2EA]/16 text-[#F6F2EA]/75 hover:text-[#F6F2EA]'
                        }`}
                      >
                        {EXCERPT_SIZE_LABELS[id]}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div>
              <div className="mb-1.5 flex justify-between text-[#F6F2EA]/72">
                <span>Painting duration</span>
                <span className="font-mono text-[#CBB282] tabular-nums">
                  {prefs.holdSeconds}s
                </span>
              </div>
              <input
                type="range"
                min={60}
                max={180}
                step={15}
                value={prefs.holdSeconds}
                onChange={(e) => updatePrefs({ holdSeconds: Number(e.target.value) })}
                className="nm-cinema-slider w-full"
              />
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-[#F6F2EA]/72">
                <span>Crossfade transition</span>
                <span className="font-mono text-[#CBB282] tabular-nums">
                  {prefs.transitionSeconds}s
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={30}
                step={2}
                value={prefs.transitionSeconds}
                onChange={(e) => updatePrefs({ transitionSeconds: Number(e.target.value) })}
                className="nm-cinema-slider w-full"
              />
            </div>

            <div className="space-y-2 border-t border-[#F6F2EA]/12 pt-3">
              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-[#F6F2EA]/82">Sync paintings to narrative mood</span>
                <input
                  type="checkbox"
                  checked={prefs.syncToNarrative}
                  onChange={(e) => updatePrefs({ syncToNarrative: e.target.checked })}
                  className="accent-[#CBB282]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-[#F6F2EA]/82">Subtle ambient light motes</span>
                <input
                  type="checkbox"
                  checked={prefs.ambientMotes}
                  onChange={(e) => updatePrefs({ ambientMotes: e.target.checked })}
                  className="accent-[#CBB282]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-[#F6F2EA]/82">Reduced motion</span>
                <input
                  type="checkbox"
                  checked={prefs.reducedMotionOverride}
                  onChange={(e) => updatePrefs({ reducedMotionOverride: e.target.checked })}
                  className="accent-[#CBB282]"
                />
              </label>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
