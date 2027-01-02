# Third-Party Licenses & Attribution

Novel Music (formerly Silent Chapters) is designed to remain open source with zero paid APIs or mandatory recurring operating costs.

## Audio Samples

### Salamander Grand Piano V3 (Yamaha C5)
- **Author:** Alexander Holm
- **Source:** https://archive.org/details/SalamanderGrandPianoV3
- **License:** Creative Commons Attribution 3.0 Unported (CC BY 3.0) — https://creativecommons.org/licenses/by/3.0/
- **Redistribution & commercial use:** Permitted with attribution.
- **Usage in Novel Music:** Compressed stereo 64 kbps MP3 samples self-hosted under `public/samples/salamander/` across Lightweight (0.7 MB), Standard (2.2 MB), and High quality (3.6 MB) tiers.

## Pretrained Neural Music Models

### 1. Google Magenta ImprovRNN (`chord_pitches_improv`) — **IMPLEMENTED**
- **Author:** Google LLC / Magenta Team
- **Checkpoint URL:** https://storage.googleapis.com/magentadata/js/checkpoints/music_rnn/chord_pitches_improv
- **Architecture reference:** `@magenta/music` 1.23.1 (`MusicRNN`, 3-layer LSTM, `PitchChordEncoder`, `MelodyConverter(48, 83)`)
- **Runtime:** Pure TypeScript `Float32Array` Web Worker (`src/audio/engines/improvRnnCore.ts`, `src/workers/magentaWorker.ts`) — mathematically matched to Magenta.js with zero TensorFlow.js / Tone.js bundle bloat.
- **Download size:** ~5.35 MB (5,606,552 bytes, 2 float32 shards). Cached persistently in the browser Cache API (`silent-chapters-magenta-v1`).
- **Source & weight license:** Apache License 2.0.
- **Commercial / noncommercial use:** Permitted with attribution and license notice.
- **Training data notes:** Derived from the TensorFlow Magenta `chord_pitches_improv.mag` checkpoint trained on public MIDI lead-sheet/melody corpora. Do not redistribute original training songs; generated melodies are synthesized client-side.

### 2. Google Magenta MusicVAE (`mel_chords`) & Performance RNN — **DOCUMENTED / NOT BUNDLED**
- **Status of Performance RNN:** As of verification against `magenta/magenta-js` `checkpoints.json`, Performance RNN JS checkpoints are **not published** in the official Magenta.js checkpoint catalog (tested GCS endpoints return HTTP 404). It is intentionally NOT claimed as implemented.
- **Status of `mel_chords` (MusicVAE):** Verified live (17.6 MB, q2 quantized, Apache-2.0) at `https://storage.googleapis.com/magentadata/js/checkpoints/music_vae/mel_chords`. Reserved for optional future latent-space phrase interpolation.

### 3. SkyTNT MIDI Model (`Daanta/skytnt-midi-model-q4-onnx`) — **EXPERIMENTAL / OPT-IN ONLY**
- **Base model:** `skytnt/midi-model`
- **Repository:** https://huggingface.co/Daanta/skytnt-midi-model-q4-onnx
- **Source & weight license:** Apache License 2.0.
- **Training dataset:** `projectlosangeles/Los-Angeles-MIDI-Dataset` (check downstream dataset terms if redistributing derived checkpoints).
- **Footprint:** ~142.9 MB (`onnx/model_base.onnx` + `onnx/model_token.onnx`).
- **Mobile feasibility:** Not bundled and never auto-downloaded because 143 MB is unsuitable for inexpensive Android phones. Experimental mode safely runs expanded Magenta ImprovRNN candidate search (5.35 MB) while surfacing real browser WebGPU / RAM feasibility details.

## Literary Corpus

All ten bundled novels are public-domain editions sourced from Project Gutenberg with headers/footers stripped prior to structural feature extraction. See the in-app **About** view for per-book edition and Project Gutenberg IDs.

## Historical Paintings

58 curated public-domain paintings in `public/paintings/catalog.json` are sourced via Wikimedia Commons (`thumb.wikimedia.org` / `upload.wikimedia.org`). Artist, title, date, holding institution, license, and Wikimedia Commons source link are preserved for every artwork and displayed inside the **Literary Cinema** / **Art Gallery** wall-label popover and the **About** view.
