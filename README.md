# Silent Chapters — Literature-Driven Generative Music

Silent Chapters generates continuously evolving, non-intrusive polyphonic piano music driven by the multiscale structure of classic public-domain novels (or any user-imported plain-text `.txt` file).

All text analysis, harmonic memory, voice leading, MIDI capture, and acoustic piano synthesis execute entirely in the browser with **zero paid APIs, zero backend requirements, and zero recurring operating costs**.

---

## Architecture Overview

```text
public/library/*.json          Preprocessed public-domain novels (~662 KB total)
scripts/build_library.ts       Project Gutenberg fetcher, boilerplate stripper & analyzer
scripts/generate_pwa_icons.mjs Zero-dependency archival PNG/SVG PWA icon generator

src/
├── analysis/
│   ├── lexicon.ts             Curated 19th-century literary NLP lexicons
│   └── analyzer.ts            Multiscale (micro / meso / macro) analysis engine
├── workers/
│   └── analysisWorker.ts      Web Worker for non-blocking local TXT imports
├── audio/
│   ├── pianoSynth.ts          Web Audio felt/grand piano synth + procedural reverb IR
│   ├── musicTheory.ts         Seeded PRNG, 7 style profiles, voice leading & memory
│   ├── midiExport.ts          Format 0 Standard MIDI File (.mid) exporter
│   └── compositionEngine.ts   Stateful 4-voice lookahead-scheduled engine
├── config/
│   └── presets.ts             Musical styles, listening modes, and duration presets
├── components/
│   ├── BookCover.tsx          Clothbound covers (generated plates + archival SVG engravings)
│   ├── NarrativeTimeline.tsx  Optional multiscale SVG timeline & passage inspector
│   ├── ComparisonView.tsx     Scientific comparison mode (A / B / C) + CSV export
│   ├── ImportBookModal.tsx    Local TXT import modal wired to Web Worker
│   ├── AboutView.tsx          Colophon, edition provenance & mobile audio notes
│   └── PWAInstallButton.tsx   Chromium/iOS install prompt & offline notice
└── utils/
    └── storage.ts             localStorage persistence for sessions, imports & ratings
```

### Upstream Repository Note

The referenced upstream repository (`https://github.com/letuhuy/You-Mozart`) was not publicly accessible from this build environment. Silent Chapters therefore implements a standalone Web Audio acoustic/felt piano synthesizer, smooth four-voice polyphonic voice-leading engine, seven musical style algorithms, real-time parameter interpolation, and Standard MIDI File (`.mid`) export directly in TypeScript so that the original You-Mozart repository remains untouched.

---

## Literary-to-Musical Mappings

Each novel is analyzed across overlapping sliding windows smoothed with Gaussian kernels at three interconnected temporal scales:

| Scale | Extracted Literary Features | Musical Expression |
| --- | --- | --- |
| **Micro** (words & sentences) | Sentence length, punctuation density, vocabulary diversity, linguistic rhythm, word rarity, syntactic complexity | Note duration, breathing pauses, rubato, articulation, interval variety, inner-voice ornament density |
| **Meso** (paragraphs & scenes) | Emotional valence, intensity, narrative tension, dialogue frequency, descriptive density, character recurrence, setting shifts | Chord voicings & extensions, modal shading, register placement, stereo shimmer, call-and-response counterpoint, motif recall |
| **Macro** (chapters & arcs) | Long-term emotional trajectories, thematic novelty, chapter boundaries | Gradual circle-of-fifths tonal drift, motif inversion/variation, gentle chapter-boundary breathing cadences |

### Non-Intrusive Listening Safeguards

Four listening modes (**Deep focus**, **Reading**, **Relaxation**, **Active listening**) enforce strict upper ceilings on note velocity, dissonance/tension extensions, rubato BPM delta, and tonic cadence frequency. Even dramatic chapters translate into calm, cohesive harmonic shading.

---

## Public-Domain Literary Library

Texts were retrieved from verified pre-1929 Project Gutenberg plain-text editions. Non-literary headers, footers, and licensing boilerplate were removed prior to analysis while preserving source attribution separately inside the app (`About` tab and each book's player sidebar):

1. *Pride and Prejudice* — Jane Austen (PG #1342, 1813)
2. *War and Peace* — Leo Tolstoy, tr. Louise & Aylmer Maude (PG #2600, 1922)
3. *Moby-Dick* — Herman Melville (PG #2701, 1851)
4. *Crime and Punishment* — Fyodor Dostoevsky, tr. Constance Garnett (PG #2554, 1914)
5. *The Brothers Karamazov* — Fyodor Dostoevsky, tr. Constance Garnett (PG #28054, 1912)
6. *Middlemarch* — George Eliot (PG #145, 1871–72)
7. *Great Expectations* — Charles Dickens (PG #1400, 1861)
8. *Jane Eyre* — Charlotte Brontë (PG #1260, 1847)
9. *Walden* — Henry David Thoreau (PG #205, 1854)
10. *The Count of Monte Cristo* — Alexandre Dumas, 1846 English tr. (PG #1184, 1846)

To regenerate the preprocessed JSON corpus locally:

```bash
npx tsx scripts/build_library.ts
```

---

## Scientific Comparison Mode

Under **Compare**, listeners evaluate three controlled conditions under identical piano voicing, musical style, intensity, and optional deterministic seed:

- **Condition A**: Conventional procedural ambient piano without literary input.
- **Condition B**: Same novel with analysis windows deterministically shuffled (no narrative arc).
- **Condition C**: Original sequential chapter-ordered multiscale structure.

Optional blind masking hides condition descriptions during evaluation. Ratings across all 7 dimensions (intrusiveness, repetitiveness, musical coherence, emotional richness, pleasantness, suitability for concentration, desire to continue listening) are stored in `localStorage` and exportable as RFC-4180 CSV.

---

## Static Deployment (GitHub Pages / Cloudflare Pages)

```bash
npm install
npm run build
```

Deploy the resulting `dist/` directory to GitHub Pages, Cloudflare Pages, Netlify, or any static host. No environment variables or server runtime are required.

---

## Known Limitations & Mobile Background Audio

- **iOS Safari & aggressive Android battery management**: Web Audio lookahead timers (`setInterval`) can be throttled or suspended when the screen locks. For multi-hour mobile sessions, keep the screen dimmed in foreground or install Silent Chapters as a standalone home-screen PWA.
- **MIDI export window**: To keep memory flat across 8+ hour sessions, the MIDI exporter maintains a rolling ring buffer of the most recent 720 generated note events.
- **Text analysis scope**: The browser-based analyzer uses deterministic 19th-century English lexicons and syntactic heuristics rather than an LLM; non-English texts or experimental punctuation may yield flatter valence curves.
