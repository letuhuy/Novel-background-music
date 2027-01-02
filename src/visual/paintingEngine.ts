import type {
  AnalyzedBook,
  CinemaPreferences,
  ExcerptSizeId,
  ExcerptSpeedId,
  LiveMusicalTelemetry,
  PaintingItem,
  PaintingMood,
  PaintingsCatalog,
} from '../types/domain.ts';

export const PAINTINGS_CACHE_NAME = 'novel-music-paintings-v1';

export const DEFAULT_CINEMA_PREFS: CinemaPreferences = {
  excerptSpeed: 'medium',
  excerptSize: 'md',
  transitionSeconds: 14,
  holdSeconds: 95,
  ambientMotes: true,
  syncToNarrative: true,
  reducedMotionOverride: false,
};

export const EXCERPT_SPEED_SECONDS: Record<ExcerptSpeedId, number> = {
  slow: 36,
  medium: 24,
  brisk: 14,
};

export const EXCERPT_SPEED_LABELS: Record<ExcerptSpeedId, string> = {
  slow: 'Slow',
  medium: 'Steady',
  brisk: 'Brisk',
};

export const EXCERPT_SIZE_LABELS: Record<ExcerptSizeId, string> = {
  sm: 'Small',
  md: 'Medium',
  lg: 'Large',
  xl: 'Grand',
};

export const MOOD_LABELS: Record<PaintingMood, string> = {
  serene: 'Serene',
  romantic: 'Romantic',
  suspenseful: 'Suspenseful',
  dramatic: 'Dramatic',
  reflective: 'Reflective',
  resolution: 'Resolution',
};

let catalogPromise: Promise<PaintingsCatalog> | null = null;
let catalogMemory: PaintingsCatalog | null = null;

export async function loadPaintingsCatalog(): Promise<PaintingsCatalog> {
  if (catalogMemory) return catalogMemory;
  if (catalogPromise) return catalogPromise;

  catalogPromise = fetch(`${import.meta.env.BASE_URL}paintings/catalog.json`)
    .then((res) => {
      if (!res.ok) throw new Error('Unable to load curated historical paintings catalog.');
      return res.json() as Promise<PaintingsCatalog>;
    })
    .then((data) => {
      catalogMemory = data;
      return data;
    })
    .catch((err) => {
      catalogPromise = null;
      throw err;
    });

  return catalogPromise;
}

/**
 * Returns the curated public-domain paintings for a novel.
 * For user-imported TXT novels, selects a tasteful collection of atmospheric
 * landscapes across the catalog matched loosely by the book's average valence/tension.
 */
export function getPaintingsForBook(
  catalog: PaintingsCatalog,
  book: AnalyzedBook | null,
): PaintingItem[] {
  if (!book) return [];
  const direct = catalog[book.id];
  if (direct && direct.length > 0) return direct;

  const pool = Object.values(catalog).flat();
  if (pool.length === 0) return [];

  const avgTension = book.summary?.avgTension ?? 0.3;
  const avgValence = book.summary?.avgValence ?? 0.2;

  const preferredIds =
    avgTension > 0.36
      ? ['jane-eyre', 'moby-dick', 'crime-and-punishment']
      : avgValence > 0.35
        ? ['pride-and-prejudice', 'walden', 'middlemarch']
        : ['brothers-karamazov', 'count-of-monte-cristo', 'great-expectations'];

  const curated = preferredIds.flatMap((id) => catalog[id] || []);
  return curated.length > 0 ? curated.slice(0, 8) : pool.slice(0, 8);
}

/**
 * Smoothly classifies the current narrative & musical state into one of
 * six literary moods using gentle hysteresis so paintings never flicker.
 */
export function deriveNarrativeMood(
  telemetry: LiveMusicalTelemetry,
  previousMood: PaintingMood,
): PaintingMood {
  const { currentValence, currentTension, currentDensity, progress } = telemetry;

  // Compute soft affinity scores for each mood
  const scores: Record<PaintingMood, number> = {
    serene: (1 - currentTension) * 0.65 + (currentValence > 0 ? currentValence * 0.4 : 0.1) + (1 - currentDensity) * 0.25,
    romantic: Math.max(0, currentValence) * 0.72 + (1 - Math.abs(currentTension - 0.28)) * 0.35 + (progress > 0.12 && progress < 0.85 ? 0.12 : 0),
    suspenseful: currentTension * 0.85 + (1 - Math.abs(currentValence)) * 0.25 + (1 - currentDensity) * 0.2,
    dramatic: currentTension * 0.78 + currentDensity * 0.48 + Math.max(0, -currentValence) * 0.32,
    reflective: (1 - currentDensity) * 0.52 + (1 - Math.abs(currentTension - 0.22)) * 0.3 + Math.max(0, -currentValence * 0.5 + 0.15),
    resolution: (progress > 0.8 ? 0.75 : 0) + (1 - currentTension) * 0.42 + Math.max(0, currentValence) * 0.38,
  };

  // Hysteresis bonus prevents abrupt mood toggling on slight fluctuations
  scores[previousMood] += 0.18;

  let best: PaintingMood = previousMood;
  let bestScore = scores[previousMood];
  (Object.keys(scores) as PaintingMood[]).forEach((mood) => {
    if (scores[mood] > bestScore) {
      best = mood;
      bestScore = scores[mood];
    }
  });
  return best;
}

/**
 * Selects the next painting based on mood affinity, avoiding recent repeats,
 * and giving a gentle nod to screen orientation when multiple matches exist.
 */
export function selectNextPainting(
  paintings: PaintingItem[],
  targetMood: PaintingMood,
  currentId: string | null,
  recentIds: string[],
  preferPortrait = false,
): PaintingItem | null {
  if (paintings.length === 0) return null;
  if (paintings.length === 1) return paintings[0];

  const recentSet = new Set(recentIds.slice(-Math.max(1, Math.min(3, paintings.length - 1))));
  const candidates = paintings.filter((p) => p.id !== currentId);

  let best: PaintingItem | null = null;
  let bestScore = -Infinity;

  for (const p of candidates) {
    let score = 0;
    if (p.mood === targetMood) score += 3.0;
    else if (
      (targetMood === 'serene' && p.mood === 'reflective') ||
      (targetMood === 'reflective' && p.mood === 'serene') ||
      (targetMood === 'dramatic' && p.mood === 'suspenseful') ||
      (targetMood === 'suspenseful' && p.mood === 'dramatic') ||
      (targetMood === 'romantic' && p.mood === 'resolution') ||
      (targetMood === 'resolution' && p.mood === 'serene')
    ) {
      score += 1.4;
    }

    if (!recentSet.has(p.id)) score += 2.2;
    if (preferPortrait && p.orientation === 'portrait') score += 0.5;
    if (!preferPortrait && p.orientation === 'landscape') score += 0.5;

    // Slight deterministic jitter from index avoids rigid round-robin
    score += Math.random() * 0.45;

    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }

  return best || candidates[0];
}

/**
 * Computes restrained, gallery-grade atmospheric glazing & lighting shifts
 * driven gently by narrative mood and current musical intensity.
 * Pure CSS values (zero expensive canvas pixel shaders).
 */
export interface AtmosphereVisuals {
  glazeBackground: string;
  filter: string;
  motionScaleDurationFactor: number;
  accentHex: string;
  vignetteStrength: number;
}

export function getAtmosphereStyle(
  mood: PaintingMood,
  tension: number,
  valence: number,
  activeNoteCount: number,
): AtmosphereVisuals {
  const pulse = Math.min(1, activeNoteCount / 7);
  const clampedTension = Math.max(0, Math.min(1, tension));
  const clampedValence = Math.max(-1, Math.min(1, valence));

  const warmthBoost = clampedValence * 0.05 + pulse * 0.025;
  const contrast = (1.01 + clampedTension * 0.05).toFixed(3);
  const saturate = (0.94 + Math.max(0, clampedValence) * 0.07 - clampedTension * 0.05).toFixed(3);
  const brightness = (0.86 + pulse * 0.045 - clampedTension * 0.055 + Math.max(0, warmthBoost)).toFixed(3);

  switch (mood) {
    case 'serene':
      return {
        glazeBackground: 'radial-gradient(ellipse at 50% 35%, rgba(235, 224, 198, 0.14), rgba(24, 22, 20, 0.24) 75%)',
        filter: `brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`,
        motionScaleDurationFactor: 1.08,
        accentHex: '#CBB282',
        vignetteStrength: 0.48,
      };
    case 'romantic':
      return {
        glazeBackground: 'radial-gradient(ellipse at 48% 42%, rgba(214, 176, 124, 0.18), rgba(28, 21, 18, 0.28) 78%)',
        filter: `brightness(${brightness}) contrast(${contrast}) saturate(${saturate}) sepia(0.06)`,
        motionScaleDurationFactor: 1.0,
        accentHex: '#D5B886',
        vignetteStrength: 0.5,
      };
    case 'suspenseful':
      return {
        glazeBackground: 'radial-gradient(ellipse at 50% 45%, rgba(62, 74, 88, 0.16), rgba(14, 15, 18, 0.44) 80%)',
        filter: `brightness(${Math.max(0.76, Number(brightness) - 0.04).toFixed(3)}) contrast(1.06) saturate(0.86)`,
        motionScaleDurationFactor: 1.15,
        accentHex: '#A8B1BC',
        vignetteStrength: 0.62,
      };
    case 'dramatic':
      return {
        glazeBackground: 'radial-gradient(ellipse at 50% 38%, rgba(128, 92, 62, 0.16), rgba(18, 15, 13, 0.46) 78%)',
        filter: `brightness(${Math.max(0.78, Number(brightness) - 0.03).toFixed(3)}) contrast(1.08) saturate(0.92)`,
        motionScaleDurationFactor: 0.88,
        accentHex: '#C8A46C',
        vignetteStrength: 0.6,
      };
    case 'resolution':
      return {
        glazeBackground: 'radial-gradient(ellipse at 52% 30%, rgba(242, 228, 194, 0.2), rgba(22, 19, 16, 0.22) 78%)',
        filter: `brightness(${Math.min(0.98, Number(brightness) + 0.05).toFixed(3)}) contrast(1.0) saturate(0.98) sepia(0.04)`,
        motionScaleDurationFactor: 1.2,
        accentHex: '#DEC79A',
        vignetteStrength: 0.44,
      };
    case 'reflective':
    default:
      return {
        glazeBackground: 'radial-gradient(ellipse at 50% 40%, rgba(168, 158, 140, 0.12), rgba(20, 18, 16, 0.34) 80%)',
        filter: `brightness(${brightness}) contrast(${contrast}) saturate(0.9)`,
        motionScaleDurationFactor: 1.12,
        accentHex: '#C2B192',
        vignetteStrength: 0.54,
      };
  }
}

/**
 * Progressively fetches & caches a Wikimedia painting into the browser's
 * Cache API (`novel-music-paintings-v1`) and decodes it off the main paint path.
 */
const preloadedUrls = new Set<string>();

export async function preloadPainting(imageUrl: string): Promise<boolean> {
  if (!imageUrl) return false;
  if (preloadedUrls.has(imageUrl)) return true;

  try {
    // Store in Cache API for instant revisit / offline Art Gallery experience
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(PAINTINGS_CACHE_NAME);
      const cached = await cache.match(imageUrl);
      if (!cached) {
        const res = await fetch(imageUrl, { mode: 'cors', credentials: 'omit' });
        if (res.ok) {
          await cache.put(imageUrl, res.clone());
        }
      }
    }
  } catch {
    // Ignore CORS/quota cache failures — <img> loading still works
  }

  return new Promise<boolean>((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.onload = () => {
      preloadedUrls.add(imageUrl);
      resolve(true);
    };
    img.onerror = () => resolve(false);
    img.src = imageUrl;
  });
}

export function prefetchBookPaintings(paintings: PaintingItem[], priorityUrl?: string): void {
  const ordered = priorityUrl
    ? [
        ...paintings.filter((p) => p.imageUrl === priorityUrl),
        ...paintings.filter((p) => p.imageUrl !== priorityUrl),
      ]
    : paintings;

  // Sequentially warm cache so we don't saturate mobile bandwidth or audio scheduling
  let idx = 0;
  const step = () => {
    if (idx >= ordered.length) return;
    const item = ordered[idx++];
    void preloadPainting(item.imageUrl).finally(() => {
      if (typeof window !== 'undefined') {
        window.setTimeout(step, 900);
      }
    });
  };
  if (typeof window !== 'undefined') {
    window.setTimeout(step, 600);
  }
}

export interface LiteraryExcerptSlide {
  index: number;
  windowIndex: number;
  chapterIndex: number;
  chapterTitle: string;
  progress: number;
  text: string;
  dominantTheme: string;
}

/**
 * Formats an authentic Project Gutenberg excerpt strictly for clean typography
 * without altering, inventing, or summarizing any words.
 */
export function formatLiteraryExcerpt(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/--+/g, '—')
    .replace(/\s+—\s+/g, ' — ')
    .replace(/_([^_]{1,42})_/g, '$1')
    .replace(/\.\.\.\s*$/, '…')
    .trim();
}

/**
 * Extracts sequential authentic passages directly from `book.windows[].excerpt`.
 */
export function extractSequentialExcerpts(book: AnalyzedBook | null): LiteraryExcerptSlide[] {
  if (!book || !book.windows || book.windows.length === 0) return [];

  const slides: LiteraryExcerptSlide[] = [];
  const seen = new Set<string>();

  for (const w of book.windows) {
    const cleaned = formatLiteraryExcerpt(w.excerpt || '');
    if (cleaned.length < 24) continue;
    const key = cleaned.toLowerCase().slice(0, 64);
    if (seen.has(key)) continue;
    seen.add(key);

    const ch = book.chapters[w.chapterIndex];
    slides.push({
      index: slides.length,
      windowIndex: w.idx,
      chapterIndex: w.chapterIndex,
      chapterTitle: ch?.title || `Chapter ${w.chapterIndex + 1}`,
      progress: w.progress,
      text: cleaned,
      dominantTheme: w.dominantTheme,
    });
  }

  return slides;
}

export function findNearestExcerptIndex(
  slides: LiteraryExcerptSlide[],
  progress: number,
): number {
  if (slides.length === 0) return 0;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < slides.length; i++) {
    const d = Math.abs(slides[i].progress - progress);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Normalizes chapter titles like "CHAPTER XII" -> "Chapter XII" for refined typography.
 */
export function formatChapterLabel(raw: string): string {
  if (!raw) return 'Opening';
  if (raw === raw.toUpperCase() && raw.length > 3) {
    return raw.replace(/\bCHAPTER\b/g, 'Chapter').replace(/\bBOOK\b/g, 'Book').replace(/\bPART\b/g, 'Part').replace(/\bEPILOGUE\b/g, 'Epilogue').replace(/\bPROLOGUE\b/g, 'Prologue').replace(/\bVOLUME\b/g, 'Volume');
  }
  return raw;
}
