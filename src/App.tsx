import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SilentChaptersEngine } from './audio/compositionEngine.ts';
import { AboutView } from './components/AboutView.tsx';
import { BookCover } from './components/BookCover.tsx';
import { ComparisonView } from './components/ComparisonView.tsx';
import { ImportBookModal } from './components/ImportBookModal.tsx';
import { LiteraryCinemaView } from './components/LiteraryCinemaView.tsx';
import { NarrativeTimeline } from './components/NarrativeTimeline.tsx';
import { OfflineNotice, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { assessSkyTntFeasibility } from './audio/engines/skytntExperimental.ts';
import {
  getPaintingsForBook,
  loadPaintingsCatalog,
} from './visual/paintingEngine.ts';
import {
  DEFAULT_SETTINGS,
  DURATION_OPTIONS,
  ENGINE_MODES,
  getDefaultPianoQuality,
  getEngineModeMeta,
  getListeningModePreset,
  getPianoQualityMeta,
  getStyleMeta,
  LISTENING_MODES,
  MUSICAL_STYLES,
  PIANO_QUALITIES,
} from './config/presets.ts';
import type {
  AnalyzedBook,
  BookCatalogItem,
  DurationModeId,
  EngineModeId,
  EngineSettings,
  ExperimentCondition,
  ListeningModeId,
  LiveMusicalTelemetry,
  MusicalStyleId,
  PaintingsCatalog,
  PianoQualityId,
  PlayerModeId,
} from './types/domain.ts';
import {
  formatTime,
  getLastBookId,
  getSavedSession,
  loadImportedBooks,
  loadSavedSessions,
  removeImportedBook,
  saveImportedBook,
  saveListeningSession,
} from './utils/storage.ts';

type AppView = 'library' | 'player' | 'compare' | 'about';

const INITIAL_TELEMETRY: LiveMusicalTelemetry = {
  currentChapterIndex: 0,
  currentChapterTitle: 'Opening',
  currentWindowIndex: 0,
  progress: 0,
  elapsedSeconds: 0,
  sessionTargetSeconds: 7200,
  currentKeyName: 'D Aeolian',
  currentChordSymbol: 'Dm9',
  currentBpm: 68,
  currentTension: 0.2,
  currentValence: 0.1,
  currentDensity: 0.3,
  currentComplexity: 0.72,
  activeNotes: [],
  isSilencePhrase: false,
  lastMotifWord: '',
  currentExcerpt: '',
  measureCount: 0,
  noveltyScore: 0.85,
  activeEngineLabel: 'Developmental Minimalism',
  activeTexture: 'Independent melodies',
  activeMotifLabel: 'Opening theme',
  motifBankSize: 0,
  repetitionIndex: 0.12,
  pianoLoadStatus: 'idle',
  pianoLoadProgress: 0,
  pianoLoadedCount: 0,
  pianoTotalCount: 51,
  pianoQuality: getDefaultPianoQuality(),
  pianoError: null,
  engineMode: 'neural-enhanced',
  neuralModelStatus: 'idle',
  neuralModelLabel: 'Magenta ImprovRNN',
  neuralModelVersion: 'magenta-music-rnn-1.23.1',
  neuralLoadProgress: 0,
  neuralCached: false,
  neuralSource: 'classic-fallback',
  neuralQueueDepth: 0,
  neuralError: null,
  neuralInferenceMs: null,
};

interface SliderRowProps {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}) => (
  <div>
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <label className="text-xs text-[#211D1A]">{label}</label>
      <span className="font-mono text-[11px] text-[#5F574F] tabular-nums">{valueLabel}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="sc-slider"
    />
  </div>
);

export function App() {
  const [view, setView] = useState<AppView>('library');
  const [playerMode, setPlayerMode] = useState<PlayerModeId>('cinema');
  const [catalog, setCatalog] = useState<BookCatalogItem[]>([]);
  const [paintingsCatalog, setPaintingsCatalog] = useState<PaintingsCatalog>({});
  const [importedBooks, setImportedBooks] = useState<AnalyzedBook[]>(() => loadImportedBooks());
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedBook, setSelectedBook] = useState<AnalyzedBook | null>(null);
  const [loadingBookId, setLoadingBookId] = useState<string | null>(null);
  const [settings, setSettings] = useState<EngineSettings>(DEFAULT_SETTINGS);
  const [condition, setCondition] = useState<ExperimentCondition>('C');
  const [isPlaying, setIsPlaying] = useState(false);
  const [telemetry, setTelemetry] = useState<LiveMusicalTelemetry>(INITIAL_TELEMETRY);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false); // Hidden by default per specification
  const [showImportModal, setShowImportModal] = useState(false);
  const [seedDraft, setSeedDraft] = useState('');
  const [lastMutedVol, setLastMutedVol] = useState(0.72);
  const [sessionsMap, setSessionsMap] = useState(() => loadSavedSessions());
  const [midiNotice, setMidiNotice] = useState<string | null>(null);
  const [pianoTestNotice, setPianoTestNotice] = useState<string | null>(null);
  const [isTestingPiano, setIsTestingPiano] = useState(false);

  const engineRef = useRef<SilentChaptersEngine | null>(null);
  const loadedBooksCacheRef = useRef<Map<string, AnalyzedBook>>(new Map());
  const catalogRef = useRef<BookCatalogItem[]>([]);
  const settingsRef = useRef<EngineSettings>(settings);
  const selectedBookRef = useRef<AnalyzedBook | null>(selectedBook);
  const conditionRef = useRef<ExperimentCondition>(condition);

  useEffect(() => {
    catalogRef.current = catalog;
  }, [catalog]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    selectedBookRef.current = selectedBook;
  }, [selectedBook]);
  useEffect(() => {
    conditionRef.current = condition;
  }, [condition]);

  const allBooks = useMemo<BookCatalogItem[]>(() => {
    const customItems: BookCatalogItem[] = importedBooks.map(
      ({ chapters: _c, windows: _w, ...rest }) => rest,
    );
    return [...customItems, ...catalog];
  }, [importedBooks, catalog]);

  const loadBookData = useCallback(
    async (bookId: string): Promise<AnalyzedBook> => {
      const cached = loadedBooksCacheRef.current.get(bookId);
      if (cached) return cached;

      const custom = importedBooks.find((b) => b.id === bookId);
      if (custom) {
        loadedBooksCacheRef.current.set(bookId, custom);
        return custom;
      }

      const res = await fetch(`${import.meta.env.BASE_URL}library/${bookId}.json`);
      if (!res.ok) throw new Error(`Could not load "${bookId}".`);
      const data = (await res.json()) as AnalyzedBook;
      loadedBooksCacheRef.current.set(bookId, data);
      return data;
    },
    [importedBooks],
  );

  const openBook = useCallback(
    async (bookId: string, options?: { autoPlay?: boolean; targetView?: AppView; fresh?: boolean }) => {
      setLoadingBookId(bookId);
      try {
        const data = await loadBookData(bookId);
        const saved = options?.fresh ? null : getSavedSession(bookId);
        const nextSettings: EngineSettings = saved?.settings
          ? { ...settingsRef.current, ...saved.settings }
          : settingsRef.current;

        setSelectedBook(data);
        setSettings(nextSettings);
        setSeedDraft(nextSettings.seed || '');

        if (engineRef.current) {
          engineRef.current.updateSettings(nextSettings);
          engineRef.current.loadBook(data, {
            startProgress: saved?.progress ?? 0,
            startElapsedSeconds: saved?.elapsedSeconds ?? 0,
            condition: conditionRef.current,
            seed: nextSettings.seed,
          });
          if (options?.autoPlay) {
            engineRef.current.start();
            setIsPlaying(true);
          }
        }

        if (options?.targetView) {
          setView(options.targetView);
          if (options.targetView === 'player') {
            engineRef.current?.setComparisonMode(false);
          }
        }
      } catch (err) {
        setCatalogError(err instanceof Error ? err.message : 'Unable to open selected book.');
      } finally {
        setLoadingBookId(null);
      }
    },
    [loadBookData],
  );

  // Initialize audio engine once
  useEffect(() => {
    const engine = new SilentChaptersEngine(DEFAULT_SETTINGS);
    engineRef.current = engine;

    engine.setCallbacks(
      (t) => {
        setTelemetry(t);
        const active = selectedBookRef.current;
        if (active && engine.getIsPlaying() && Math.floor(t.elapsedSeconds) % 5 === 0) {
          const entry = {
            bookId: active.id,
            progress: t.progress,
            elapsedSeconds: t.elapsedSeconds,
            chapterIndex: t.currentChapterIndex,
            settings: {
              style: settingsRef.current.style,
              listeningMode: settingsRef.current.listeningMode,
              durationMode: settingsRef.current.durationMode,
              tempo: settingsRef.current.tempo,
              volume: settingsRef.current.volume,
              seed: settingsRef.current.seed,
              pianoQuality: settingsRef.current.pianoQuality,
              engineMode: settingsRef.current.engineMode,
              neuralTemperature: settingsRef.current.neuralTemperature,
            },
            updatedAt: new Date().toISOString(),
          };
          saveListeningSession(entry);
          setSessionsMap((prev) => ({ ...prev, [active.id]: entry }));
        }
      },
      () => {
        // Continuous library mode: advance smoothly to the next novel
        const list = catalogRef.current;
        const cur = selectedBookRef.current;
        if (list.length === 0) return;
        const idx = cur ? list.findIndex((b) => b.id === cur.id) : -1;
        const nextItem = list[(idx + 1) % list.length];
        void openBook(nextItem.id, { autoPlay: true, fresh: true });
      },
    );

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [openBook]);

  // Fetch preprocessed literary catalog
  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}library/catalog.json`)
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load literary library catalog.');
        return res.json() as Promise<BookCatalogItem[]>;
      })
      .then((items) => {
        if (cancelled) return;
        setCatalog(items);
        setLoadingCatalog(false);

        const lastId = getLastBookId();
        const initialId =
          lastId && items.some((b) => b.id === lastId) ? lastId : items[0]?.id;
        if (initialId) {
          void loadBookData(initialId).then((book) => {
            if (cancelled) return;
            setSelectedBook(book);
            const saved = getSavedSession(initialId);
            const nextSettings: EngineSettings = saved?.settings
              ? { ...DEFAULT_SETTINGS, ...saved.settings }
              : DEFAULT_SETTINGS;
            setSettings(nextSettings);
            setSeedDraft(nextSettings.seed || '');
            engineRef.current?.updateSettings(nextSettings);
            engineRef.current?.loadBook(book, {
              startProgress: saved?.progress ?? 0,
              startElapsedSeconds: saved?.elapsedSeconds ?? 0,
              condition: 'C',
              seed: nextSettings.seed,
            });
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCatalogError(err instanceof Error ? err.message : 'Catalog load failed.');
          setLoadingCatalog(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loadBookData]);

  // Load curated public-domain historical paintings catalog once
  useEffect(() => {
    let cancelled = false;
    loadPaintingsCatalog()
      .then((data) => {
        if (!cancelled) setPaintingsCatalog(data);
      })
      .catch(() => {
        // Fallback painterly gradients remain active if catalog fetch fails offline
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keyboard Space shortcut for Play/Pause (ignored inside inputs)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      e.preventDefault();
      if (!selectedBookRef.current || !engineRef.current) return;
      if (engineRef.current.getIsPlaying()) {
        engineRef.current.pause();
        setIsPlaying(false);
      } else {
        engineRef.current.start();
        setIsPlaying(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const updateSettings = useCallback((partial: Partial<EngineSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.updateSettings(partial);
      return next;
    });
  }, []);

  const handleStyleChange = (style: MusicalStyleId) => {
    const meta = getStyleMeta(style);
    updateSettings({ style, tempo: meta.defaultTempo });
  };

  const handleListeningModeChange = (listeningMode: ListeningModeId) => {
    const preset = getListeningModePreset(listeningMode);
    updateSettings({
      listeningMode,
      ...preset.overrides,
    });
  };

  const handlePianoQualityChange = (pianoQuality: PianoQualityId) => {
    setSettings((prev) => ({ ...prev, pianoQuality }));
    if (engineRef.current) {
      void engineRef.current.setPianoQuality(pianoQuality);
    }
  };

  const handleSoundTest = async () => {
    if (!engineRef.current || isTestingPiano) return;
    setIsTestingPiano(true);
    setPianoTestNotice('Playing Salamander Grand Piano (Yamaha C5) audition passage…');
    try {
      await engineRef.current.playSoundTest();
    } catch {
      setPianoTestNotice('Could not start sound test. Check audio output and retry.');
    }
    window.setTimeout(() => {
      setIsTestingPiano(false);
      setPianoTestNotice(null);
    }, 8600);
  };

  const handleTogglePlay = async () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (!selectedBook && allBooks[0]) {
      await openBook(allBooks[0].id, { autoPlay: true });
      return;
    }
    if (engine.getIsPlaying()) {
      engine.pause();
      setIsPlaying(false);
    } else {
      engine.start();
      setIsPlaying(true);
    }
  };

  const handleSeek = (progress: number) => {
    engineRef.current?.seekToProgress(progress);
    if (selectedBook) {
      const entry = {
        bookId: selectedBook.id,
        progress,
        elapsedSeconds: progress * telemetry.sessionTargetSeconds,
        chapterIndex: telemetry.currentChapterIndex,
        settings: {
          style: settings.style,
          listeningMode: settings.listeningMode,
          durationMode: settings.durationMode,
          tempo: settings.tempo,
          volume: settings.volume,
          seed: settings.seed,
          pianoQuality: settings.pianoQuality,
        },
        updatedAt: new Date().toISOString(),
      };
      saveListeningSession(entry);
      setSessionsMap((prev) => ({ ...prev, [selectedBook.id]: entry }));
    }
  };

  const handleApplySeed = (newSeed: string) => {
    setSeedDraft(newSeed);
    updateSettings({ seed: newSeed });
    if (selectedBook && engineRef.current) {
      const wasPlaying = engineRef.current.getIsPlaying();
      engineRef.current.loadBook(selectedBook, {
        startProgress: telemetry.progress,
        startElapsedSeconds: telemetry.elapsedSeconds,
        condition,
        seed: newSeed,
      });
      if (wasPlaying) engineRef.current.start();
    }
  };

  const handleRandomizeSeed = () => {
    const words = ['cedar', 'linen', 'mist', 'harbor', 'dusk', 'quill', 'frost', 'reed', 'vesper', 'still'];
    const token = `${words[Math.floor(Math.random() * words.length)]}-${Math.floor(100 + Math.random() * 899)}`;
    handleApplySeed(token);
  };

  const handleSwitchCondition = (nextCond: ExperimentCondition) => {
    setCondition(nextCond);
    if (!engineRef.current) return;
    const wasPlaying = engineRef.current.getIsPlaying();
    engineRef.current.setCondition(nextCond, false);
    if (wasPlaying) engineRef.current.start();
  };

  const handleNavigate = (nextView: AppView) => {
    setView(nextView);
    if (engineRef.current) {
      if (nextView === 'compare') {
        engineRef.current.setComparisonMode(true);
      } else {
        engineRef.current.setComparisonMode(false);
      }
    }
  };

  const handleExportMidi = () => {
    try {
      const blob = engineRef.current?.exportMidiBlob();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `novel-music-${selectedBook?.id || 'session'}.mid`;
      a.click();
      URL.revokeObjectURL(url);
      setMidiNotice('Saved MIDI capture of recent phrases.');
      window.setTimeout(() => setMidiNotice(null), 2600);
    } catch (err) {
      setMidiNotice(err instanceof Error ? err.message : 'Play briefly before exporting MIDI.');
      window.setTimeout(() => setMidiNotice(null), 2800);
    }
  };

  const handleImported = (book: AnalyzedBook) => {
    const nextList = saveImportedBook(book);
    setImportedBooks(nextList);
    loadedBooksCacheRef.current.set(book.id, book);
    setShowImportModal(false);
    void openBook(book.id, { targetView: 'player', autoPlay: false, fresh: true });
  };

  const handleRemoveImport = (bookId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = removeImportedBook(bookId);
    setImportedBooks(next);
    loadedBooksCacheRef.current.delete(bookId);
  };

  const handleToggleMute = () => {
    if (settings.volume > 0.01) {
      setLastMutedVol(settings.volume);
      updateSettings({ volume: 0 });
    } else {
      updateSettings({ volume: lastMutedVol > 0.05 ? lastMutedVol : 0.72 });
    }
  };

  const resumeId = getLastBookId();
  const resumeBook = resumeId ? allBooks.find((b) => b.id === resumeId) : null;
  const resumeSession = resumeId ? sessionsMap[resumeId] : null;
  const currentStyleMeta = getStyleMeta(settings.style);
  const currentModePreset = getListeningModePreset(settings.listeningMode);
  const currentEngineMeta = getEngineModeMeta(settings.engineMode);
  const skyTntInfo = useMemo(() => assessSkyTntFeasibility(), []);

  const activeBookPaintings = useMemo(
    () => getPaintingsForBook(paintingsCatalog, selectedBook),
    [paintingsCatalog, selectedBook],
  );

  const handlePlayerModeChange = useCallback((nextMode: PlayerModeId) => {
    setPlayerMode(nextMode);
    setView('player');
    engineRef.current?.setComparisonMode(false);
  }, []);

  const showFullScreenCinema =
    view === 'player' &&
    Boolean(selectedBook) &&
    (playerMode === 'cinema' || playerMode === 'gallery');

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F2EA] text-[#1D1A17]">
      {/* Strictly 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#D8CFC0] bg-[#F6F2EA]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <button
            type="button"
            onClick={() => setView('library')}
            className="font-serif text-[1.5rem] font-medium tracking-[-0.01em] text-[#1D1A17] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Novel Music
          </button>

          <nav className="hidden items-center gap-7 md:flex" aria-label="Primary navigation">
            {(
              [
                ['library', 'Library'],
                ['player', playerMode === 'classic' ? 'Classic Player' : 'Literary Cinema'],
                ['compare', 'Compare'],
                ['about', 'About'],
              ] as Array<[AppView, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`border-b py-1 text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  view === id
                    ? 'border-[#B89A61] font-medium text-[#1D1A17]'
                    : 'border-transparent text-[#5C544B] hover:text-[#1D1A17]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="rounded-[3px] bg-[#181614] px-4 py-2 text-xs font-medium text-[#F6F2EA] transition-colors hover:bg-[#2E2A25] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Import TXT
            </button>
          </div>
        </div>

        {/* Compact mobile nav bar */}
        <nav
          className="flex items-center justify-around border-t border-[#E6DFD2] px-4 py-2 md:hidden"
          aria-label="Mobile navigation"
        >
          {(
            [
              ['library', 'Library'],
              ['player', 'Cinema'],
              ['compare', 'Compare'],
              ['about', 'About'],
            ] as Array<[AppView, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => handleNavigate(id)}
              className={`px-2 py-1 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                view === id ? 'font-medium text-[#1D1A17] underline decoration-[#B89A61] underline-offset-4' : 'text-[#5C544B]'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1">
        {/* ============================================================ */}
        {/* VIEW 1: LITERARY LIBRARY HOME                                */}
        {/* ============================================================ */}
        {view === 'library' && (
          <div className="mx-auto max-w-6xl px-6 py-12 sm:py-16">
            <div className="flex flex-col justify-between gap-8 border-b border-[#DDD5C7] pb-10 lg:flex-row lg:items-end">
              <div className="max-w-2xl">
                <p className="text-xs tracking-[0.08em] text-[#786F64]">
                  Classic literature · Curated historical paintings · Acoustic piano
                </p>
                <h1 className="mt-3 font-serif text-[clamp(2.4rem,4.4vw,3.7rem)] leading-[1.06] font-medium tracking-[-0.015em] text-[#1D1A17] [text-wrap:balance]">
                  Where literature, painting, and music become one.
                </h1>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-[#5C544B]">
                  Step inside an intimate gallery salon where classic novels guide slowly
                  evolving historical paintings, authentic prose excerpts, and continuous
                  grand piano music.
                </p>
              </div>

              {resumeBook && resumeSession && resumeSession.progress > 0.005 && (
                <button
                  type="button"
                  onClick={() => {
                    setPlayerMode('cinema');
                    void openBook(resumeBook.id, { targetView: 'player', autoPlay: true });
                  }}
                  className="group flex items-center gap-4 self-start rounded-[3px] border border-[#D8CFC0] bg-[#FBF9F5] p-3 pr-5 text-left transition-colors hover:border-[#B89A61] lg:self-end cursor-pointer"
                >
                  <div className="w-11 shrink-0">
                    <BookCover
                      title={resumeBook.title}
                      author={resumeBook.author}
                      cover={resumeBook.cover}
                      size="mini"
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[11px] text-[#7E756B]">
                      Resume session ·{' '}
                      <span className="font-mono tabular-nums">
                        {Math.round(resumeSession.progress * 100)}%
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate font-serif text-lg font-medium text-[#211D1A] group-hover:text-[#1E332B]">
                      {resumeBook.title}
                    </span>
                  </div>
                </button>
              )}
            </div>

            {catalogError && (
              <p className="mt-8 rounded-[3px] border border-[#8C4A32]/30 bg-[#8C4A32]/8 px-4 py-3 text-sm text-[#7A351E]">
                {catalogError}
              </p>
            )}

            {loadingCatalog ? (
              <div className="mt-10 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
                {Array.from({ length: 10 }).map((_, idx) => (
                  <div key={idx} className="space-y-3">
                    <div className="aspect-[3/4] w-full animate-pulse rounded-[3px] bg-[#E8E1D4]" />
                    <div className="h-4 w-3/4 animate-pulse rounded bg-[#E8E1D4]" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-[#EAE3D7]" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-10 grid grid-cols-2 gap-x-6 gap-y-12 sm:grid-cols-3 lg:grid-cols-5">
                {allBooks.map((book) => {
                  const saved = sessionsMap[book.id];
                  const isActive = selectedBook?.id === book.id;
                  const isLoadingThis = loadingBookId === book.id;
                  return (
                    <article key={book.id} className="group flex flex-col">
                      <button
                        type="button"
                        onClick={() => {
                          setPlayerMode('cinema');
                          void openBook(book.id, { targetView: 'player', autoPlay: true });
                        }}
                        className="w-full text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B89A61] cursor-pointer"
                      >
                        <div className="transition-transform duration-300 ease-out group-hover:-translate-y-1">
                          <BookCover
                            title={book.title}
                            author={book.author}
                            year={book.year}
                            cover={book.cover}
                            size="grid"
                          />
                        </div>
                        <div className="mt-4">
                          <h2 className="font-serif text-[1.22rem] leading-snug font-medium text-[#211D1A] transition-colors group-hover:text-[#1E332B]">
                            {book.title}
                          </h2>
                          <p className="mt-0.5 text-xs text-[#5F574F]">
                            {book.author}
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{book.year}</span>
                          </p>
                          <p className="mt-1.5 text-[11px] text-[#7E756B]">
                            {isLoadingThis
                              ? 'Opening edition…'
                              : `${book.chapterCount} chapters · ${Math.round(book.wordCount / 1000)}k words`}
                            {saved && saved.progress > 0.01 && (
                              <>
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                <span className="font-mono text-[#1E332B] tabular-nums">
                                  {Math.round(saved.progress * 100)}%
                                </span>
                              </>
                            )}
                            {isActive && isPlaying && (
                              <>
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                <span className="text-[#1E332B]">Playing</span>
                              </>
                            )}
                          </p>
                        </div>
                      </button>
                      {book.isUserImported && (
                        <button
                          type="button"
                          onClick={(e) => handleRemoveImport(book.id, e)}
                          className="mt-1.5 self-start text-[11px] text-[#7E756B] underline underline-offset-2 hover:text-[#7A351E] cursor-pointer"
                        >
                          Remove import
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            <div className="mt-16 flex flex-col items-start justify-between gap-4 border-t border-[#DDD5C7] pt-8 sm:flex-row sm:items-center">
              <p className="text-sm text-[#5F574F]">
                Ten verified public-domain editions, or import any personal plain-text file.
              </p>
              <PWAInstallButton />
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 2: LISTENING ROOM / PLAYER                              */}
        {/* ============================================================ */}
        {view === 'player' && (
          <div className="mx-auto max-w-5xl px-6 py-10 sm:py-14">
            {!selectedBook ? (
              <div className="py-20 text-center">
                <p className="font-serif text-2xl text-[#5F574F]">
                  Choose a novel from the library to begin listening.
                </p>
                <button
                  type="button"
                  onClick={() => setView('library')}
                  className="mt-6 rounded-[3px] bg-[#1E332B] px-5 py-2.5 text-sm font-medium text-[#F7F4EE] cursor-pointer"
                >
                  Open library
                </button>
              </div>
            ) : (
              <>
                <div className="grid items-start gap-10 lg:grid-cols-[290px_1fr] lg:gap-14">
                  {/* Left: Clothbound edition cover + discreet provenance */}
                  <div className="mx-auto w-full max-w-[260px] lg:mx-0 lg:max-w-none">
                    <BookCover
                      title={selectedBook.title}
                      author={selectedBook.author}
                      year={selectedBook.year}
                      cover={selectedBook.cover}
                      size="player"
                    />

                    <div className="mt-5 space-y-1.5 text-xs leading-relaxed text-[#5F574F]">
                      <p className="font-medium text-[#211D1A]">
                        {selectedBook.attribution.editionYear}
                      </p>
                      <p>{selectedBook.attribution.source}</p>
                      <p className="text-[11px] text-[#7E756B]">
                        {selectedBook.attribution.publicDomainStatus}
                      </p>
                    </div>
                  </div>

                  {/* Right: Calm minimalist player controls */}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setView('library')}
                        className="text-xs text-[#5C544B] underline-offset-4 hover:text-[#1D1A17] hover:underline cursor-pointer"
                      >
                        ← Back to library
                      </button>

                      <div className="flex flex-wrap items-center gap-3">
                        <div
                          className="inline-flex items-center rounded-full border border-[#D8CFC0] bg-[#EDE7DC]/70 p-0.5"
                          role="tablist"
                          aria-label="Player mode"
                        >
                          {(
                            [
                              ['cinema', 'Literary Cinema'],
                              ['gallery', 'Art Gallery'],
                              ['classic', 'Classic Player'],
                            ] as Array<[PlayerModeId, string]>
                          ).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              role="tab"
                              aria-selected={playerMode === id}
                              onClick={() => handlePlayerModeChange(id)}
                              className={`rounded-full px-3 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                                playerMode === id
                                  ? 'bg-[#181614] text-[#F6F2EA]'
                                  : 'text-[#5C544B] hover:text-[#1D1A17]'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        <span className="font-mono text-xs text-[#786F64] tabular-nums">
                          {telemetry.currentKeyName} · {telemetry.currentChordSymbol}
                        </span>
                      </div>
                    </div>

                    <h1 className="mt-4 font-serif text-[clamp(2.1rem,3.6vw,3.1rem)] leading-[1.06] font-medium text-[#211D1A]">
                      {selectedBook.title}
                    </h1>
                    <p className="mt-1.5 text-base text-[#5F574F]">{selectedBook.author}</p>

                    <div className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-[#DDD5C7] pb-5 text-sm text-[#211D1A]">
                      <span className="font-serif text-lg italic">{telemetry.currentChapterTitle}</span>
                      <span className="text-[#B9AF9E]" aria-hidden="true">·</span>
                      <span className="text-xs text-[#5F574F]">{telemetry.activeEngineLabel}</span>
                      <span className="text-[#B9AF9E]" aria-hidden="true">·</span>
                      <span className="text-xs text-[#5F574F]">{currentModePreset.label}</span>
                      {condition !== 'C' && (
                        <>
                          <span className="text-[#B9AF9E]" aria-hidden="true">·</span>
                          <span className="text-xs text-[#7A351E]">
                            Comparison Condition {condition}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Narrative progression scrub bar */}
                    <div className="mt-6">
                      <div className="mb-2 flex items-baseline justify-between text-xs text-[#5F574F]">
                        <span>Narrative progression</span>
                        <span className="font-mono tabular-nums">
                          {formatTime(telemetry.elapsedSeconds)} /{' '}
                          {formatTime(telemetry.sessionTargetSeconds)} ({Math.round(telemetry.progress * 100)}%)
                        </span>
                      </div>
                      <div
                        className="group relative h-6 cursor-pointer py-2"
                        role="slider"
                        aria-label="Narrative progression"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(telemetry.progress * 100)}
                        tabIndex={0}
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const p = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                          handleSeek(p);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowRight') handleSeek(Math.min(0.999, telemetry.progress + 0.02));
                          if (e.key === 'ArrowLeft') handleSeek(Math.max(0, telemetry.progress - 0.02));
                        }}
                      >
                        <div className="h-[2px] w-full bg-[#D8CFC0]">
                          <div
                            className="h-full bg-[#1E332B] transition-[width] duration-200"
                            style={{ width: `${Math.min(100, telemetry.progress * 100)}%` }}
                          />
                        </div>
                        <div
                          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#F7F4EE] bg-[#1E332B] shadow-sm transition-transform group-hover:scale-110"
                          style={{ left: `${Math.min(100, telemetry.progress * 100)}%` }}
                        />
                      </div>
                    </div>

                    {/* Primary Transport + Volume */}
                    <div className="mt-5 flex flex-wrap items-center gap-6">
                      <button
                        type="button"
                        onClick={() => void handleTogglePlay()}
                        className="inline-flex h-12 min-w-[144px] items-center justify-center gap-2.5 rounded-[3px] bg-[#1E332B] px-6 text-sm font-medium text-[#F7F4EE] transition-colors hover:bg-[#152620] whitespace-nowrap cursor-pointer"
                      >
                        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        {isPlaying ? 'Pause' : 'Play'}
                      </button>

                      <div className="flex min-w-[170px] flex-1 items-center gap-3 sm:max-w-[230px]">
                        <button
                          type="button"
                          onClick={handleToggleMute}
                          aria-label={settings.volume > 0.01 ? 'Mute' : 'Unmute'}
                          className="p-1 text-[#5F574F] hover:text-[#211D1A] cursor-pointer"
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
                          onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
                          aria-label="Volume"
                          className="sc-slider flex-1"
                        />
                        <span className="w-8 text-right font-mono text-[11px] text-[#5F574F] tabular-nums">
                          {Math.round(settings.volume * 100)}%
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={handleExportMidi}
                        className="inline-flex items-center gap-1.5 text-xs text-[#5F574F] transition-colors hover:text-[#1E332B] whitespace-nowrap cursor-pointer"
                        title="Export recent polyphonic phrases as a Standard MIDI file"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Save MIDI
                      </button>
                    </div>

                    {midiNotice && (
                      <p className="mt-3 text-xs text-[#1E332B]">{midiNotice}</p>
                    )}

                    {/* Core selectors: Style, Listening Mode, Session Duration */}
                    <div className="mt-8 grid gap-5 border-t border-[#DDD5C7] pt-7 sm:grid-cols-3">
                      <label className="block text-xs text-[#5F574F]">
                        Musical style
                        <select
                          value={settings.style}
                          onChange={(e) => handleStyleChange(e.target.value as MusicalStyleId)}
                          className="mt-1.5 w-full rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-2 text-sm text-[#211D1A] outline-none focus:border-[#1E332B]"
                        >
                          {MUSICAL_STYLES.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block text-xs text-[#5F574F]">
                        Listening mode
                        <select
                          value={settings.listeningMode}
                          onChange={(e) =>
                            handleListeningModeChange(e.target.value as ListeningModeId)
                          }
                          className="mt-1.5 w-full rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-2 text-sm text-[#211D1A] outline-none focus:border-[#1E332B]"
                        >
                          {LISTENING_MODES.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block text-xs text-[#5F574F]">
                        Session duration
                        <select
                          value={settings.durationMode}
                          onChange={(e) =>
                            updateSettings({ durationMode: e.target.value as DurationModeId })
                          }
                          className="mt-1.5 w-full rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-2 text-sm text-[#211D1A] outline-none focus:border-[#1E332B]"
                        >
                          {DURATION_OPTIONS.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <p className="mt-3 text-xs text-[#7E756B]">
                      {currentStyleMeta.note} {currentModePreset.description}
                    </p>

                    {/* Composition Engine & Acoustic Grand Piano Controls */}
                    <div className="mt-5 grid gap-4 border-t border-[#EAE3D7] pt-5 sm:grid-cols-2">
                      <label className="block text-xs text-[#5F574F]">
                        Composition engine
                        <select
                          value={settings.engineMode}
                          onChange={(e) =>
                            updateSettings({ engineMode: e.target.value as EngineModeId })
                          }
                          className="mt-1.5 w-full rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-2 text-sm text-[#211D1A] outline-none focus:border-[#1E332B]"
                        >
                          {ENGINE_MODES.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="flex items-end gap-2">
                        <label className="block flex-1 text-xs text-[#5F574F]">
                          Piano sample quality
                          <select
                            value={settings.pianoQuality}
                            onChange={(e) =>
                              handlePianoQualityChange(e.target.value as PianoQualityId)
                            }
                            className="mt-1.5 w-full rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-2 text-sm text-[#211D1A] outline-none focus:border-[#1E332B]"
                          >
                            {PIANO_QUALITIES.map((q) => (
                              <option key={q.id} value={q.id}>
                                {q.label} — {q.layersLabel} ({q.sizeLabel})
                              </option>
                            ))}
                          </select>
                        </label>

                        <button
                          type="button"
                          onClick={() => void handleSoundTest()}
                          disabled={isTestingPiano}
                          className="inline-flex h-[38px] items-center justify-center gap-1.5 rounded-[3px] border border-[#1E332B]/35 bg-[#FBF9F5] px-3.5 text-xs font-medium text-[#1E332B] transition-colors hover:border-[#1E332B] hover:bg-[#EFEBE2] disabled:opacity-55 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {isTestingPiano ? 'Testing…' : 'Test piano'}
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1 text-[11px] text-[#7E756B]">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span>{currentEngineMeta.implementationNote}</span>
                        {settings.engineMode !== 'classic' &&
                          telemetry.neuralModelStatus === 'downloading' && (
                            <span className="font-mono text-[#1E332B] tabular-nums">
                              · Downloading Magenta ImprovRNN{' '}
                              {Math.round(telemetry.neuralLoadProgress * 100)}% (5.4 MB)
                            </span>
                          )}
                        {settings.engineMode !== 'classic' &&
                          telemetry.neuralModelStatus === 'initializing' && (
                            <span className="text-[#1E332B]">· Initializing worker…</span>
                          )}
                        {settings.engineMode !== 'classic' &&
                          telemetry.neuralModelStatus === 'ready' && (
                            <span className="text-[#1E332B]">
                              · {telemetry.neuralModelLabel} ready
                              {telemetry.neuralCached ? ' (cached locally)' : ''}
                            </span>
                          )}
                        {settings.engineMode !== 'classic' &&
                          telemetry.neuralModelStatus === 'fallback' && (
                            <>
                              <span className="text-[#7A351E]">
                                · Using Classic fallback ({telemetry.neuralError || 'offline'})
                              </span>
                              <button
                                type="button"
                                onClick={() => engineRef.current?.retryNeuralModel()}
                                className="underline underline-offset-2 text-[#1E332B] cursor-pointer"
                              >
                                Retry model
                              </button>
                            </>
                          )}
                      </div>

                      {settings.engineMode === 'experimental' && (
                        <p className="text-[11px] text-[#5F574F]">
                          {skyTntInfo.statusLabel}: {skyTntInfo.explanation}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          Salamander Grand Piano V3 (Yamaha C5) ·{' '}
                          {getPianoQualityMeta(settings.pianoQuality).layersLabel}
                        </span>
                        {telemetry.pianoLoadStatus === 'loading' && (
                          <span className="font-mono text-[#1E332B] tabular-nums">
                            · Caching samples {Math.round(telemetry.pianoLoadProgress * 100)}% (
                            {telemetry.pianoLoadedCount}/{telemetry.pianoTotalCount})
                          </span>
                        )}
                        {telemetry.pianoLoadStatus === 'ready' && (
                          <span>· Cached locally</span>
                        )}
                        {telemetry.pianoError && (
                          <span className="text-[#7A351E]">· {telemetry.pianoError}</span>
                        )}
                      </div>
                    </div>
                    {pianoTestNotice && (
                      <p className="mt-2 text-xs text-[#1E332B]">{pianoTestNotice}</p>
                    )}

                    {/* Expandable quiet toggles: Advanced settings & Structural timeline (both hidden by default) */}
                    <div className="mt-7 flex flex-wrap items-center gap-6 border-t border-[#EAE3D7] pt-5">
                      <button
                        type="button"
                        onClick={() => setShowAdvanced((v) => !v)}
                        className="inline-flex items-center gap-2 text-xs font-medium text-[#211D1A] transition-colors hover:text-[#1E332B] cursor-pointer"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Advanced settings
                        {showAdvanced ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowTimeline((v) => !v)}
                        className="inline-flex items-center gap-2 text-xs font-medium text-[#211D1A] transition-colors hover:text-[#1E332B] cursor-pointer"
                      >
                        {showTimeline ? 'Hide structural timeline' : 'Show structural timeline'}
                        {showTimeline ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Expandable Advanced Controls Panel (10 live sliders + deterministic seed) */}
                {showAdvanced && (
                  <section className="mt-10 border-t border-[#DDD5C7] pt-8">
                    <div className="flex flex-wrap items-baseline justify-between gap-4">
                      <div>
                        <h2 className="font-serif text-xl font-medium text-[#211D1A]">
                          Composition parameters
                        </h2>
                        <p className="mt-1 text-xs text-[#5F574F]">
                          Musical complexity stays independent of intensity — keep playback quiet while raising harmonic and polyphonic depth.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const mode = getListeningModePreset(settings.listeningMode);
                          const style = getStyleMeta(settings.style);
                          updateSettings({
                            ...mode.overrides,
                            musicalNovelty: DEFAULT_SETTINGS.musicalNovelty,
                            tempo: style.defaultTempo,
                            progressionRate: 1,
                            literaryInfluence: DEFAULT_SETTINGS.literaryInfluence,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 text-xs text-[#5F574F] hover:text-[#211D1A] cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset to preset
                      </button>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[#EAE3D7] pb-4 font-mono text-[11px] text-[#7E756B] tabular-nums">
                      <span>Texture: {telemetry.activeTexture}</span>
                      <span>·</span>
                      <span>Motif: {telemetry.activeMotifLabel}</span>
                      <span>·</span>
                      <span>Bank: {telemetry.motifBankSize}</span>
                      <span>·</span>
                      <span>Novelty: {Math.round((1 - telemetry.repetitionIndex) * 100)}%</span>
                    </div>

                    <div className="mt-6 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
                      <SliderRow
                        label="Harmonic richness"
                        valueLabel={`${Math.round(settings.harmonicComplexity * 100)}%`}
                        min={0}
                        max={1}
                        step={0.01}
                        value={settings.harmonicComplexity}
                        onChange={(v) => updateSettings({ harmonicComplexity: v })}
                      />
                      <SliderRow
                        label="Polyphonic complexity"
                        valueLabel={`${Math.round(settings.polyphonicRichness * 100)}%`}
                        min={0}
                        max={1}
                        step={0.01}
                        value={settings.polyphonicRichness}
                        onChange={(v) => updateSettings({ polyphonicRichness: v })}
                      />
                      <SliderRow
                        label="Musical novelty"
                        valueLabel={`${Math.round(settings.musicalNovelty * 100)}%`}
                        min={0}
                        max={1}
                        step={0.01}
                        value={settings.musicalNovelty}
                        onChange={(v) => updateSettings({ musicalNovelty: v })}
                      />
                      <SliderRow
                        label="Thematic development"
                        valueLabel={`${Math.round(settings.thematicDevelopment * 100)}%`}
                        min={0}
                        max={1}
                        step={0.01}
                        value={settings.thematicDevelopment}
                        onChange={(v) => updateSettings({ thematicDevelopment: v })}
                      />
                      <SliderRow
                        label="Rhythmic independence"
                        valueLabel={`${Math.round(settings.rhythmicIndependence * 100)}%`}
                        min={0}
                        max={1}
                        step={0.01}
                        value={settings.rhythmicIndependence}
                        onChange={(v) => updateSettings({ rhythmicIndependence: v })}
                      />
                      <SliderRow
                        label="Structural predictability"
                        valueLabel={`${Math.round(settings.structuralPredictability * 100)}%`}
                        min={0}
                        max={1}
                        step={0.01}
                        value={settings.structuralPredictability}
                        onChange={(v) => updateSettings({ structuralPredictability: v })}
                      />
                      <SliderRow
                        label="Literary influence"
                        valueLabel={`${Math.round(settings.literaryInfluence * 100)}%`}
                        min={0}
                        max={1}
                        step={0.01}
                        value={settings.literaryInfluence}
                        onChange={(v) => updateSettings({ literaryInfluence: v })}
                      />
                      <SliderRow
                        label="Melodic prominence"
                        valueLabel={`${Math.round(settings.melodicProminence * 100)}%`}
                        min={0}
                        max={1}
                        step={0.01}
                        value={settings.melodicProminence}
                        onChange={(v) => updateSettings({ melodicProminence: v })}
                      />
                      <SliderRow
                        label="Musical intensity"
                        valueLabel={`${Math.round(settings.intensity * 100)}%`}
                        min={0.05}
                        max={1}
                        step={0.01}
                        value={settings.intensity}
                        onChange={(v) => updateSettings({ intensity: v })}
                      />
                      <SliderRow
                        label="Rhythmic density"
                        valueLabel={`${Math.round(settings.rhythmicDensity * 100)}%`}
                        min={0.08}
                        max={1}
                        step={0.01}
                        value={settings.rhythmicDensity}
                        onChange={(v) => updateSettings({ rhythmicDensity: v })}
                      />
                      <SliderRow
                        label="Tempo"
                        valueLabel={`${Math.round(settings.tempo)} BPM`}
                        min={44}
                        max={108}
                        step={1}
                        value={settings.tempo}
                        onChange={(v) => updateSettings({ tempo: v })}
                      />
                      <SliderRow
                        label="Amount of silence"
                        valueLabel={`${Math.round(settings.silenceAmount * 100)}%`}
                        min={0}
                        max={0.9}
                        step={0.01}
                        value={settings.silenceAmount}
                        onChange={(v) => updateSettings({ silenceAmount: v })}
                      />
                      <SliderRow
                        label="Rate of literary progression"
                        valueLabel={`${settings.progressionRate.toFixed(2)}×`}
                        min={0.25}
                        max={4}
                        step={0.05}
                        value={settings.progressionRate}
                        onChange={(v) => updateSettings({ progressionRate: v })}
                      />
                      <SliderRow
                        label="Neural phrasing freedom"
                        valueLabel={settings.neuralTemperature.toFixed(2)}
                        min={0.6}
                        max={1.28}
                        step={0.02}
                        value={settings.neuralTemperature}
                        onChange={(v) => updateSettings({ neuralTemperature: v })}
                      />

                      {/* Deterministic Seed */}
                      <div className="sm:col-span-2">
                        <label className="block text-xs text-[#211D1A]">
                          Deterministic seed (optional)
                        </label>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={seedDraft}
                            onChange={(e) => setSeedDraft(e.target.value)}
                            placeholder="Leave blank for a unique interpretation"
                            className="min-w-[200px] flex-1 rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-1.5 font-mono text-xs text-[#211D1A] outline-none focus:border-[#1E332B]"
                          />
                          <button
                            type="button"
                            onClick={() => handleApplySeed(seedDraft)}
                            className="rounded-[3px] border border-[#1E332B]/35 px-3.5 py-1.5 text-xs font-medium text-[#1E332B] hover:border-[#1E332B] cursor-pointer"
                          >
                            Apply seed
                          </button>
                          <button
                            type="button"
                            onClick={handleRandomizeSeed}
                            className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#DDD5C7] px-3.5 py-1.5 text-xs text-[#5F574F] hover:text-[#211D1A] cursor-pointer"
                          >
                            <Shuffle className="h-3 w-3" />
                            New variation
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {/* Optional Structural Timeline (Hidden by default) */}
                {showTimeline && (
                  <div className="mt-10">
                    <NarrativeTimeline
                      book={selectedBook}
                      progress={telemetry.progress}
                      currentExcerpt={telemetry.currentExcerpt}
                      onSeek={handleSeek}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 3: SCIENTIFIC COMPARISON MODE                           */}
        {/* ============================================================ */}
        {view === 'compare' && (
          <ComparisonView
            books={allBooks}
            selectedBookId={selectedBook?.id || null}
            activeCondition={condition}
            isPlaying={isPlaying}
            settings={settings}
            telemetry={telemetry}
            onSelectBook={(id) => void openBook(id)}
            onSwitchCondition={handleSwitchCondition}
            onTogglePlay={() => void handleTogglePlay()}
            onUpdateSettings={updateSettings}
          />
        )}

        {/* ============================================================ */}
        {/* VIEW 4: ABOUT / COLOPHON                                     */}
        {/* ============================================================ */}
        {view === 'about' && (
          <AboutView books={allBooks} paintingsCatalog={paintingsCatalog} />
        )}
      </main>

      {/* Quiet editorial footer + offline notice */}
      <footer className="border-t border-[#D8CFC0] bg-[#EDE7DC]/70">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-6 py-5 text-xs text-[#5C544B] sm:flex-row sm:items-center">
          <p>
            Novel Music · Where literature, painting, and music become one experience
          </p>
          <div className="flex items-center gap-5">
            {isPlaying && selectedBook && view !== 'player' && (
              <button
                type="button"
                onClick={() => setView('player')}
                className="font-medium text-[#1D1A17] hover:underline cursor-pointer"
              >
                Playing: {selectedBook.title}
              </button>
            )}
            <button
              type="button"
              onClick={() => setView('about')}
              className="hover:text-[#1D1A17] cursor-pointer"
            >
              Editions &amp; attribution
            </button>
          </div>
        </div>
        <OfflineNotice />
      </footer>

      {/* FULL-SCREEN LITERARY CINEMA & ART GALLERY OVERLAY (audio plays seamlessly underneath) */}
      {showFullScreenCinema && selectedBook && (
        <LiteraryCinemaView
          book={selectedBook}
          paintings={activeBookPaintings}
          playerMode={playerMode === 'gallery' ? 'gallery' : 'cinema'}
          isPlaying={isPlaying}
          settings={settings}
          telemetry={telemetry}
          onModeChange={handlePlayerModeChange}
          onBackToLibrary={() => setView('library')}
          onTogglePlay={() => void handleTogglePlay()}
          onVolumeChange={(v) => updateSettings({ volume: v })}
          onToggleMute={handleToggleMute}
          onSeek={handleSeek}
        />
      )}

      {showImportModal && (
        <ImportBookModal
          onClose={() => setShowImportModal(false)}
          onImported={handleImported}
        />
      )}
    </div>
  );
}

export default App;
