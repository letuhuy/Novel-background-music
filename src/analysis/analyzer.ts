import {
  DESCRIPTIVE_WORDS,
  INTENSITY_WORDS,
  NEGATIVE_WORDS,
  POSITIVE_WORDS,
  SETTING_WORDS,
  STOPWORDS,
  SUBORDINATING_MARKERS,
  TENSION_WORDS,
  THEME_BUCKETS,
} from './lexicon.ts';
import type {
  AnalysisWindow,
  AnalyzedBook,
  BookAttribution,
  BookCoverTheme,
  BookProfileSummary,
  ChapterMarker,
} from '../types/domain.ts';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Strips Project Gutenberg boilerplate headers, footers, and licensing notices
 * while preserving the pure literary body text.
 */
export function stripGutenbergBoilerplate(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const startMarkers = [
    /\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i,
    /\*\*\*\s*START OF THE PROJECT GUTENBERG[^\n]*\*\*\*/i,
    /START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*/i,
  ];
  for (const re of startMarkers) {
    const m = text.match(re);
    if (m && m.index !== undefined) {
      text = text.slice(m.index + m[0].length);
      break;
    }
  }

  const endMarkers = [
    /\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i,
    /END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*/i,
    /End of the Project Gutenberg EBook/i,
    /End of Project Gutenberg's/i,
  ];
  for (const re of endMarkers) {
    const m = text.match(re);
    if (m && m.index !== undefined) {
      text = text.slice(0, m.index);
      break;
    }
  }

  // Strip transcriber notes and illustration tags
  text = text
    .replace(/\[Illustration[^\]]*\]/gi, '')
    .replace(/\[Footnote[^\]]*\]/gi, '')
    .replace(/Produced by[^\n]*\n(?:[^\n]*\n){0,4}\n/i, '')
    .trim();

  return text;
}

interface RawChapter {
  title: string;
  text: string;
  startChar: number;
}

const CHAPTER_HEADING_RE =
  /^(?:CHAPTER|Chapter|LETTER|Letter|BOOK|Book|PART|Part|EPILOGUE|Epilogue|PROLOGUE|Prologue|Stave)\s+(?:[IVXLCDM]+|\d+|ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|ELEVEN|TWELVE|THIRTEEN|FOURTEEN|FIFTEEN|SIXTEEN|SEVENTEEN|EIGHTEEN|NINETEEN|TWENTY)(?:[.:—–\-\s][^\n]{0,80})?$/;

const FIRST_CHAPTER_RE =
  /^(?:CHAPTER|Chapter)\s+(?:I|1)(?:[.:—–\-\s]|$)/;

/**
 * Splits cleaned literary text into chapters while gracefully skipping table-of-contents lines
 * and prefaces, and handling essay works like Walden that use titled single-line headings.
 */
export function detectChapters(cleaned: string, bookTitle?: string): RawChapter[] {
  const lines = cleaned.split('\n');
  const candidates: Array<{ lineIdx: number; charIdx: number; title: string }> = [];

  let charCursor = 0;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const prevEmpty = i === 0 || lines[i - 1].trim() === '';
    const nextEmpty = i === lines.length - 1 || lines[i + 1].trim() === '';

    if (
      prevEmpty &&
      trimmed.length >= 4 &&
      trimmed.length <= 72 &&
      CHAPTER_HEADING_RE.test(trimmed) &&
      !/\.\s*\.\s*\./.test(trimmed) &&
      !/\s{3,}\d+$/.test(trimmed)
    ) {
      candidates.push({
        lineIdx: i,
        charIdx: charCursor,
        title: trimmed.replace(/\s+/g, ' ').replace(/\.$/, ''),
      });
    } else if (
      bookTitle &&
      /walden/i.test(bookTitle) &&
      prevEmpty &&
      nextEmpty &&
      trimmed.length >= 4 &&
      trimmed.length <= 42 &&
      /^[A-Z][A-Za-z ,'-]+$/.test(trimmed) &&
      !trimmed.endsWith('.') &&
      !/^(BY|THE|CONTENTS|WALDEN|OR|LIFE IN THE WOODS|THE PRETENSIONS OF POVERTY|COMPLEMENTAL VERSES|THE END)$/i.test(trimmed)
    ) {
      candidates.push({
        lineIdx: i,
        charIdx: charCursor,
        title: trimmed,
      });
    }
    charCursor += lines[i].length + 1;
  }

  // Filter out table-of-contents runs: drop any candidate preceded closely by >=2 tight headings
  const isTocEntry = new Array<boolean>(candidates.length).fill(false);
  for (let i = 0; i < candidates.length; i++) {
    const cur = candidates[i];
    const next = candidates[i + 1];
    const prev = candidates[i - 1];
    const spanToNext = next ? next.charIdx - cur.charIdx : cleaned.length - cur.charIdx;
    const spanFromPrev = prev ? cur.charIdx - prev.charIdx : 999999;
    if (spanToNext < 500) {
      isTocEntry[i] = true;
    } else if (i > 0 && isTocEntry[i - 1] && spanFromPrev < 500 && cur.charIdx < cleaned.length * 0.15) {
      // Tail entry of a Table of Contents block (e.g., Moby-Dick Ch 135 or Middlemarch Book VIII)
      isTocEntry[i] = true;
    }
  }

  let filtered = candidates.filter((_, i) => !isTocEntry[i]);

  // If a real Chapter I / Chapter 1 appears after front-matter/preface/epigraph within the first 25%, anchor there
  const firstChapMatches = filtered.filter(
    (c) => FIRST_CHAPTER_RE.test(c.title) && c.charIdx < cleaned.length * 0.25,
  );
  if (firstChapMatches.length > 0) {
    const anchor =
      firstChapMatches.length >= 2 && firstChapMatches[1].charIdx - firstChapMatches[0].charIdx < 3500
        ? firstChapMatches[1]
        : firstChapMatches[0];
    if (anchor.charIdx < cleaned.length * 0.1) {
      filtered = filtered.filter((c) => c.charIdx >= anchor.charIdx);
    }
  }

  // Fallback: chunk by balanced segments if headings are sparse
  if (filtered.length < 3) {
    const targetChapters = clamp(Math.round(cleaned.length / 26000), 6, 24);
    const chunkSize = Math.ceil(cleaned.length / targetChapters);
    const chapters: RawChapter[] = [];
    for (let i = 0; i < targetChapters; i++) {
      const start = i * chunkSize;
      const end = Math.min(cleaned.length, (i + 1) * chunkSize);
      const slice = cleaned.slice(start, end).trim();
      if (slice.length > 200) {
        chapters.push({
          title: `Section ${i + 1}`,
          text: slice,
          startChar: start,
        });
      }
    }
    return chapters;
  }

  const chapters: RawChapter[] = [];
  for (let i = 0; i < filtered.length; i++) {
    const start = filtered[i].charIdx;
    const end = i + 1 < filtered.length ? filtered[i + 1].charIdx : cleaned.length;
    const text = cleaned.slice(start, end).trim();
    if (text.length > 350) {
      chapters.push({
        title: filtered[i].title,
        text,
        startChar: start,
      });
    }
  }

  return chapters;
}

function gaussianSmooth(values: number[], radius: number): number[] {
  const n = values.length;
  if (n <= 2 || radius <= 0) return values.slice();
  const sigma = Math.max(0.8, radius * 0.52);
  const kernel: number[] = [];
  let kSum = 0;
  for (let k = -radius; k <= radius; k++) {
    const w = Math.exp(-(k * k) / (2 * sigma * sigma));
    kernel.push(w);
    kSum += w;
  }
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    let wAcc = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = i + k;
      if (j >= 0 && j < n) {
        const w = kernel[k + radius];
        acc += values[j] * w;
        wAcc += w;
      }
    }
    out[i] = wAcc > 0 ? acc / wAcc : values[i];
  }
  return out;
}

function extractCleanExcerpt(slice: string): string {
  // Choose a crisp sentence from the middle of the window
  const normalized = slice.replace(/\s+/g, ' ').trim();
  const sentences = normalized.split(/(?<=[.!?])\s+/).filter((s) => s.length >= 45 && s.length <= 240);
  if (sentences.length > 0) {
    const mid = sentences[Math.floor(sentences.length / 2)];
    return mid.length > 195 ? mid.slice(0, 192).trim() + '...' : mid;
  }
  return normalized.slice(0, 180).trim() + (normalized.length > 180 ? '...' : '');
}

function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z]{2,}/g) || []);
}

export interface AnalyzeBookInput {
  id: string;
  title: string;
  author: string;
  year: number;
  shortNote: string;
  rawText: string;
  attribution: BookAttribution;
  cover: BookCoverTheme;
  targetWindows?: number;
}

/**
 * Full multiscale literary analysis engine (Micro -> Meso -> Macro).
 * Deterministic, pure JavaScript/TypeScript, zero external API dependencies.
 */
export function analyzeNovelText(input: AnalyzeBookInput): AnalyzedBook {
  let cleaned = stripGutenbergBoilerplate(input.rawText);
  let rawChapters = detectChapters(cleaned, input.title);

  // Trim front-matter / prefaces / ToC preceding the first real detected chapter
  if (rawChapters.length > 0 && rawChapters[0].startChar > 0 && rawChapters[0].startChar < cleaned.length * 0.15) {
    const offset = rawChapters[0].startChar;
    cleaned = cleaned.slice(offset);
    rawChapters = rawChapters.map((c) => ({ ...c, startChar: Math.max(0, c.startChar - offset) }));
  }

  // Build flat word index with chapter mapping
  const allTokens = tokenizeWords(cleaned);
  const totalWords = allTokens.length;

  // Global word frequency table for rarity/novelty and motif discovery
  const globalFreq = new Map<string, number>();
  for (const w of allTokens) {
    globalFreq.set(w, (globalFreq.get(w) || 0) + 1);
  }

  // Extract recurring capitalized proper names (likely characters/places)
  const capCounts = new Map<string, number>();
  const sentencesForCaps = cleaned.split(/(?<=[.!?])\s+/);
  for (const s of sentencesForCaps) {
    const words = s.split(/\s+/);
    for (let i = 1; i < words.length; i++) {
      const m = words[i].match(/^([A-Z][a-z]{3,16})[.,;:'"!?—-]*$/);
      if (m) {
        const name = m[1];
        const lower = name.toLowerCase();
        if (!STOPWORDS.has(lower) && !SETTING_WORDS.has(lower) && !DESCRIPTIVE_WORDS.has(lower)) {
          capCounts.set(name, (capCounts.get(name) || 0) + 1);
        }
      }
    }
  }

  const dominantCharacters = Array.from(capCounts.entries())
    .filter(([, count]) => count >= Math.max(4, Math.floor(totalWords / 9000)))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name]) => name);
  const characterSet = new Set(dominantCharacters.map((n) => n.toLowerCase()));

  // Decide overlapping window count so every classic yields rich, compact JSON (~64-96 windows)
  const desiredWindows = input.targetWindows ?? clamp(Math.round(totalWords / 3500), 48, 96);
  const stepChars = Math.max(1, Math.floor(cleaned.length / desiredWindows));
  // 55% overlap for smooth multiscale continuity
  const windowSpanChars = Math.max(stepChars, Math.floor(stepChars * 1.85));

  const windows: AnalysisWindow[] = [];
  const rawValence: number[] = [];
  const rawTension: number[] = [];
  const rawIntensity: number[] = [];
  const rawDensity: number[] = [];
  const rawComplexity: number[] = [];

  const themeGlobalTotals: Record<string, number> = {};
  for (const k of Object.keys(THEME_BUCKETS)) themeGlobalTotals[k] = 0;

  let prevSettingProfile = new Set<string>();

  for (let idx = 0; idx < desiredWindows; idx++) {
    const startChar = Math.min(cleaned.length - 1, idx * stepChars);
    const endChar = Math.min(cleaned.length, startChar + windowSpanChars);
    const midChar = (startChar + endChar) * 0.5;
    const slice = cleaned.slice(startChar, endChar);
    const words = tokenizeWords(slice);
    const nWords = Math.max(1, words.length);

    // Chapter association
    let chapterIdx = 0;
    for (let c = 0; c < rawChapters.length; c++) {
      if (rawChapters[c].startChar <= midChar) {
        chapterIdx = c;
      } else {
        break;
      }
    }

    // --- MICRO SCALE: words, sentences, punctuation, rhythm ---
    const sentences = slice.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 6);
    const nSent = Math.max(1, sentences.length);
    const sentLengths = sentences.map((s) => (s.match(/[A-Za-z]+/g) || []).length);
    const avgSentLen = sentLengths.reduce((a, b) => a + b, 0) / nSent;
    const sentLenVar =
      Math.sqrt(
        sentLengths.reduce((acc, l) => acc + (l - avgSentLen) * (l - avgSentLen), 0) / nSent,
      ) / Math.max(8, avgSentLen);

    const sentenceLength = clamp((avgSentLen - 8) / 28, 0, 1);
    const linguisticRhythm = clamp(sentLenVar, 0, 1);

    const punctCount = (slice.match(/[,;:—–\-?!]/g) || []).length;
    const punctuationDensity = clamp(punctCount / (nWords * 0.24), 0, 1);

    // Type-token ratio normalized on first 400 tokens for length invariance
    const sampleForTtr = words.slice(0, 400);
    const uniqueSample = new Set(sampleForTtr).size;
    const lexicalDiversity = clamp((uniqueSample / Math.max(1, sampleForTtr.length) - 0.34) / 0.38, 0, 1);

    let subordCount = 0;
    let longWordCount = 0;
    let rareWordCount = 0;
    let posCount = 0;
    let negCount = 0;
    let tensionCount = 0;
    let intensityCount = 0;
    let descCount = 0;
    let charHits = 0;
    const curSettingSet = new Set<string>();
    const motifCounts = new Map<string, number>();
    const themeScores: Record<string, number> = {};
    for (const k of Object.keys(THEME_BUCKETS)) themeScores[k] = 0;

    for (const w of words) {
      if (w.length >= 8) longWordCount++;
      if (SUBORDINATING_MARKERS.has(w)) subordCount++;
      const gFreq = globalFreq.get(w) || 1;
      if (gFreq <= 12) rareWordCount++;

      if (POSITIVE_WORDS.has(w)) posCount++;
      if (NEGATIVE_WORDS.has(w)) negCount++;
      if (TENSION_WORDS.has(w)) tensionCount++;
      if (INTENSITY_WORDS.has(w)) intensityCount++;
      if (DESCRIPTIVE_WORDS.has(w)) descCount++;
      if (characterSet.has(w)) charHits++;
      if (SETTING_WORDS.has(w)) curSettingSet.add(w);

      if (!STOPWORDS.has(w) && w.length >= 5) {
        motifCounts.set(w, (motifCounts.get(w) || 0) + 1);
      }

      for (const [theme, kws] of Object.entries(THEME_BUCKETS)) {
        if (kws.includes(w)) {
          themeScores[theme]++;
          themeGlobalTotals[theme]++;
        }
      }
    }

    const wordRarity = clamp(rareWordCount / (nWords * 0.14), 0, 1);
    const syntacticComplexity = clamp(
      0.42 * sentenceLength + 0.3 * (subordCount / (nWords * 0.032)) + 0.28 * (longWordCount / (nWords * 0.18)),
      0,
      1,
    );

    // --- MESO SCALE: valence, intensity, tension, dialogue, description, recurrence, setting shift ---
    const sentimentTotal = posCount + negCount;
    const rawVal = sentimentTotal > 0 ? (posCount - negCount) / (sentimentTotal + 4) : 0;
    const valence = clamp(rawVal * 1.45, -1, 1);

    const exclamations = (slice.match(/[!?]/g) || []).length;
    const intensity = clamp(
      0.5 * (intensityCount / (nWords * 0.03)) +
        0.3 * ((posCount + negCount) / (nWords * 0.065)) +
        0.2 * (exclamations / (nSent * 0.32)),
      0,
      1,
    );

    const tension = clamp(
      0.62 * (tensionCount / (nWords * 0.025)) +
        0.23 * Math.max(0, -valence) +
        0.15 * clamp(exclamations / (nSent * 0.28), 0, 1),
      0,
      1,
    );

    const quoteMatches = (slice.match(/["“”]/g) || []).length;
    const dialogueFreq = clamp((quoteMatches / 2) / (nSent * 0.55), 0, 1);

    const descriptiveDensity = clamp(descCount / (nWords * 0.045), 0, 1);
    const characterRecurrence = clamp(charHits / (nWords * 0.028), 0, 1);

    let settingShift = 0.25;
    if (prevSettingProfile.size > 0 && curSettingSet.size > 0) {
      let overlap = 0;
      for (const s of curSettingSet) {
        if (prevSettingProfile.has(s)) overlap++;
      }
      const union = prevSettingProfile.size + curSettingSet.size - overlap;
      settingShift = clamp(1 - overlap / Math.max(1, union), 0, 1);
    }
    prevSettingProfile = curSettingSet;

    // Dominant theme & motif word for optional inspection
    let dominantTheme = 'Inquiry';
    let bestThemeScore = -1;
    for (const [k, v] of Object.entries(themeScores)) {
      if (v > bestThemeScore) {
        bestThemeScore = v;
        dominantTheme = k;
      }
    }

    let topMotifWord = dominantCharacters[0] || dominantTheme.toLowerCase();
    let bestMotif = 0;
    for (const [word, count] of motifCounts.entries()) {
      if (count > bestMotif && !SETTING_WORDS.has(word)) {
        bestMotif = count;
        topMotifWord = word;
      }
    }

    const compTarget = clamp(0.45 * syntacticComplexity + 0.3 * lexicalDiversity + 0.25 * wordRarity, 0, 1);
    const densTarget = clamp(0.35 * dialogueFreq + 0.35 * intensity + 0.3 * linguisticRhythm, 0, 1);

    rawValence.push(valence);
    rawTension.push(tension);
    rawIntensity.push(intensity);
    rawDensity.push(densTarget);
    rawComplexity.push(compTarget);

    windows.push({
      idx,
      chapterIndex: chapterIdx,
      progress: round3(idx / Math.max(1, desiredWindows - 1)),
      sentenceLength: round3(sentenceLength),
      punctuationDensity: round3(punctuationDensity),
      lexicalDiversity: round3(lexicalDiversity),
      linguisticRhythm: round3(linguisticRhythm),
      wordRarity: round3(wordRarity),
      syntacticComplexity: round3(syntacticComplexity),
      valence: round3(valence),
      intensity: round3(intensity),
      tension: round3(tension),
      dialogueFreq: round3(dialogueFreq),
      descriptiveDensity: round3(descriptiveDensity),
      characterRecurrence: round3(characterRecurrence),
      settingShift: round3(settingShift),
      macroValence: 0,
      macroTension: 0,
      thematicNovelty: round3(clamp(0.5 * wordRarity + 0.5 * settingShift, 0, 1)),
      harmonicComplexity: round3(compTarget),
      musicalDensity: round3(densTarget),
      dominantTheme,
      topMotifWord,
      excerpt: extractCleanExcerpt(slice),
    });
  }

  // --- MACRO SCALE: overlapping Gaussian temporal smoothing ---
  const smoothVal = gaussianSmooth(rawValence, 2);
  const smoothTen = gaussianSmooth(rawTension, 2);
  const smoothInt = gaussianSmooth(rawIntensity, 2);
  const smoothComp = gaussianSmooth(rawComplexity, 3);
  const smoothDens = gaussianSmooth(rawDensity, 2);

  const macroVal = gaussianSmooth(rawValence, 7);
  const macroTen = gaussianSmooth(rawTension, 7);

  for (let i = 0; i < windows.length; i++) {
    windows[i].valence = round3(smoothVal[i]);
    windows[i].tension = round3(smoothTen[i]);
    windows[i].intensity = round3(smoothInt[i]);
    windows[i].harmonicComplexity = round3(smoothComp[i]);
    windows[i].musicalDensity = round3(smoothDens[i]);
    windows[i].macroValence = round3(macroVal[i]);
    windows[i].macroTension = round3(macroTen[i]);
  }

  // Chapter markers mapped to window indices
  const chapters: ChapterMarker[] = rawChapters.map((ch, idx) => {
    const startP = ch.startChar / Math.max(1, cleaned.length);
    const endP =
      idx + 1 < rawChapters.length
        ? rawChapters[idx + 1].startChar / Math.max(1, cleaned.length)
        : 1;
    let wStart = 0;
    let wEnd = windows.length - 1;
    const foundStart = windows.findIndex((w) => w.chapterIndex >= idx);
    if (foundStart !== -1) wStart = foundStart;
    for (let j = windows.length - 1; j >= 0; j--) {
      if (windows[j].chapterIndex <= idx) {
        wEnd = j;
        break;
      }
    }
    return {
      index: idx,
      title: ch.title,
      startProgress: round3(startP),
      endProgress: round3(endP),
      windowStart: wStart,
      windowEnd: Math.max(wStart, wEnd),
      wordCount: (ch.text.match(/[A-Za-z]+/g) || []).length,
    };
  });

  // Summary & suggested starting tonal center derived deterministically from the novel's voice
  const avgValence = round3(rawValence.reduce((a, b) => a + b, 0) / Math.max(1, rawValence.length));
  const avgTension = round3(rawTension.reduce((a, b) => a + b, 0) / Math.max(1, rawTension.length));
  const avgComplexity = round3(rawComplexity.reduce((a, b) => a + b, 0) / Math.max(1, rawComplexity.length));
  const avgDialogue = round3(
    windows.reduce((a, b) => a + b.dialogueFreq, 0) / Math.max(1, windows.length),
  );
  const avgDescriptive = round3(
    windows.reduce((a, b) => a + b.descriptiveDensity, 0) / Math.max(1, windows.length),
  );

  // Hash id deterministically to pick an evocative tonic pitch class across the circle of fifths
  const circleOfFifths = [0, 7, 2, 9, 4, 11, 5, 10, 3, 8, 1, 6];
  let hash = 0;
  for (let i = 0; i < input.id.length; i++) {
    hash = (hash * 31 + input.id.charCodeAt(i)) >>> 0;
  }
  const suggestedTonicPc = circleOfFifths[hash % circleOfFifths.length];

  let suggestedMode: BookProfileSummary['suggestedMode'] = 'major';
  if (avgTension > 0.34 && avgValence < 0.05) {
    suggestedMode = 'minor';
  } else if (avgValence < -0.05) {
    suggestedMode = 'aeolian';
  } else if (avgDescriptive > 0.48 && avgValence >= 0.05) {
    suggestedMode = 'lydian';
  } else if (avgTension > 0.25) {
    suggestedMode = 'dorian';
  } else if (avgDialogue > 0.42) {
    suggestedMode = 'mixolydian';
  }

  const themePalette = Object.entries(themeGlobalTotals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => k);

  return {
    id: input.id,
    title: input.title,
    author: input.author,
    year: input.year,
    shortNote: input.shortNote,
    wordCount: totalWords,
    chapterCount: chapters.length,
    windowCount: windows.length,
    readingHoursEstimate: Math.round((totalWords / 15000) * 10) / 10,
    attribution: input.attribution,
    cover: input.cover,
    summary: {
      avgValence,
      avgTension,
      avgComplexity,
      avgDialogue,
      avgDescriptive,
      suggestedTonicPc,
      suggestedMode,
      dominantCharacters: dominantCharacters.slice(0, 6),
      themePalette,
    },
    chapters,
    windows,
    dataUrl: `/library/${input.id}.json`,
  };
}

/**
 * Generates a shuffled-passage variant of an analyzed book (Experimental Condition B)
 * using a seeded PRNG so comparisons are strictly reproducible.
 */
export function buildShuffledBook(book: AnalyzedBook, seedValue: string): AnalyzedBook {
  let state = 2166136261 >>> 0;
  for (let i = 0; i < seedValue.length; i++) {
    state ^= seedValue.charCodeAt(i);
    state = Math.imul(state, 16777619) >>> 0;
  }
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const shuffled = book.windows.map((w) => ({ ...w }));
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  // Re-index progress linearly so playback advances evenly across the randomized order
  const reindexed = shuffled.map((w, i) => ({
    ...w,
    idx: i,
    progress: round3(i / Math.max(1, shuffled.length - 1)),
  }));

  return {
    ...book,
    windows: reindexed,
  };
}
