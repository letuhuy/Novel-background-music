import type {
  AnalyzedBook,
  ExperimentRating,
  SavedListeningSession,
} from '../types/domain.ts';

const SESSIONS_KEY = 'silent_chapters_sessions_v1';
const RATINGS_KEY = 'silent_chapters_ratings_v1';
const IMPORTS_KEY = 'silent_chapters_imports_v1';
const LAST_BOOK_KEY = 'silent_chapters_last_book_v1';

export function loadSavedSessions(): Record<string, SavedListeningSession> {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SavedListeningSession>) : {};
  } catch {
    return {};
  }
}

export function saveListeningSession(session: SavedListeningSession): void {
  try {
    const all = loadSavedSessions();
    all[session.bookId] = session;
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(all));
    localStorage.setItem(LAST_BOOK_KEY, session.bookId);
  } catch {
    // ignore storage quota errors silently
  }
}

export function getSavedSession(bookId: string): SavedListeningSession | null {
  const all = loadSavedSessions();
  return all[bookId] || null;
}

export function getLastBookId(): string | null {
  try {
    return localStorage.getItem(LAST_BOOK_KEY);
  } catch {
    return null;
  }
}

export function loadExperimentRatings(): ExperimentRating[] {
  try {
    const raw = localStorage.getItem(RATINGS_KEY);
    return raw ? (JSON.parse(raw) as ExperimentRating[]) : [];
  } catch {
    return [];
  }
}

export function saveExperimentRating(rating: ExperimentRating): ExperimentRating[] {
  const list = [rating, ...loadExperimentRatings()].slice(0, 500);
  try {
    localStorage.setItem(RATINGS_KEY, JSON.stringify(list));
  } catch {
    // ignore quota
  }
  return list;
}

export function clearExperimentRatings(): void {
  try {
    localStorage.removeItem(RATINGS_KEY);
  } catch {
    // ignore
  }
}

function escapeCsvCell(value: string | number): string {
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportRatingsToCsv(ratings: ExperimentRating[]): Blob {
  const header = [
    'id',
    'timestamp',
    'bookId',
    'bookTitle',
    'style',
    'listeningMode',
    'engineMode',
    'modelVersion',
    'condition',
    'conditionLabel',
    'seed',
    'listenSeconds',
    'musicalBeauty',
    'harmonicSophistication',
    'melodicCoherence',
    'repetitiveness',
    'emotionalDepth',
    'narrativeAppropriateness',
    'backgroundSuitability',
    'notes',
  ];

  const rows = ratings.map((r) =>
    [
      r.id,
      r.timestamp,
      r.bookId,
      r.bookTitle,
      r.style,
      r.listeningMode,
      r.engineMode || '',
      r.modelVersion || '',
      r.condition,
      r.conditionLabel,
      r.seed,
      Math.round(r.listenSeconds),
      r.ratings.musicalBeauty ?? r.ratings.pleasantness ?? '',
      r.ratings.harmonicSophistication ?? r.ratings.harmonicRichness ?? '',
      r.ratings.melodicCoherence ?? r.ratings.coherence ?? '',
      r.ratings.repetitiveness,
      r.ratings.emotionalDepth ?? r.ratings.emotionalRichness ?? '',
      r.ratings.narrativeAppropriateness ?? '',
      r.ratings.backgroundSuitability ??
        r.ratings.longTermSuitability ??
        r.ratings.concentrationSuitability ??
        '',
      r.notes,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return new Blob([[header.join(','), ...rows].join('\n')], {
    type: 'text/csv;charset=utf-8',
  });
}

export function loadImportedBooks(): AnalyzedBook[] {
  try {
    const raw = localStorage.getItem(IMPORTS_KEY);
    return raw ? (JSON.parse(raw) as AnalyzedBook[]) : [];
  } catch {
    return [];
  }
}

export function saveImportedBook(book: AnalyzedBook): AnalyzedBook[] {
  const existing = loadImportedBooks().filter((b) => b.id !== book.id);
  const next = [book, ...existing].slice(0, 8);
  try {
    localStorage.setItem(IMPORTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota if user imports huge libraries
  }
  return next;
}

export function removeImportedBook(bookId: string): AnalyzedBook[] {
  const next = loadImportedBooks().filter((b) => b.id !== bookId);
  try {
    localStorage.setItem(IMPORTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
