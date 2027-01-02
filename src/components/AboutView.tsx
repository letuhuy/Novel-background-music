import React from 'react';
import type { BookCatalogItem, PaintingsCatalog } from '../types/domain.ts';

interface AboutViewProps {
  books: BookCatalogItem[];
  paintingsCatalog?: PaintingsCatalog;
}

export const AboutView: React.FC<AboutViewProps> = ({ books, paintingsCatalog }) => {
  const classics = books.filter((b) => !b.isUserImported);
  const totalPaintings = paintingsCatalog
    ? Object.values(paintingsCatalog).reduce((sum, list) => sum + list.length, 0)
    : 58;

  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <div className="border-b border-[#DDD5C7] pb-8">
        <p className="text-xs tracking-[0.08em] text-[#5F574F]">Colophon &amp; architecture</p>
        <h1 className="mt-2 font-serif text-4xl leading-[1.08] font-medium text-[#211D1A] sm:text-5xl">
          Novel Music
        </h1>
        <p className="mt-2 font-serif text-xl italic text-[#786F64]">
          Where literature, painting, and music become one experience.
        </p>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#5F574F]">
          Novel Music unites classic public-domain literature, curated historical paintings,
          and continuously evolving polyphonic piano music. Every analysis window, harmonic
          transition, visual atmosphere shift, and audio sample runs directly in your browser
          with zero external APIs or recurring operating costs.
        </p>
      </div>

      {/* Multiscale mapping */}
      <section className="border-b border-[#DDD5C7] py-10">
        <h2 className="font-serif text-2xl font-medium text-[#211D1A]">
          Literary-to-musical architecture
        </h2>
        <div className="mt-6 grid gap-8 md:grid-cols-3">
          <div>
            <h3 className="text-sm font-medium text-[#211D1A]">01. Micro scale</h3>
            <p className="mt-1 text-xs text-[#7E756B]">Words, sentences, and punctuation</p>
            <p className="mt-3 text-sm leading-relaxed text-[#5F574F]">
              Sentence length, punctuation density, vocabulary diversity, linguistic rhythm,
              word rarity, and syntactic complexity shape note durations, breathing pauses,
              articulation, rubato, and subtle melodic contour.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-medium text-[#211D1A]">02. Meso scale</h3>
            <p className="mt-1 text-xs text-[#7E756B]">Paragraphs and scenes</p>
            <p className="mt-3 text-sm leading-relaxed text-[#5F574F]">
              Emotional valence, intensity, narrative tension, dialogue frequency, descriptive
              imagery, character recurrence, and setting shifts guide chord voicings, modal
              shading, register, counterpoint echoes, and motif recall.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-medium text-[#211D1A]">03. Macro scale</h3>
            <p className="mt-1 text-xs text-[#7E756B]">Chapters and narrative arcs</p>
            <p className="mt-3 text-sm leading-relaxed text-[#5F574F]">
              Overlapping Gaussian-smoothed windows drive gradual circle-of-fifths tonal
              drift, thematic inversion, chapter-boundary breathing cadences, and multi-hour
              structural coherence without abrupt jumps.
            </p>
          </div>
        </div>
      </section>

      {/* Public-domain verification table */}
      <section className="border-b border-[#DDD5C7] py-10">
        <h2 className="font-serif text-2xl font-medium text-[#211D1A]">
          Public-domain library &amp; attribution
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-[#5F574F]">
          Each work was preprocessed from verified Project Gutenberg plain-text editions with
          non-literary headers, footers, and licensing notices removed prior to structural
          analysis. Source attribution is retained below.
        </p>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#DDD5C7] text-[#5F574F]">
                <th className="py-2.5 pr-4 font-medium">Work</th>
                <th className="px-3 py-2.5 font-medium">Edition &amp; translator</th>
                <th className="px-3 py-2.5 font-medium">Source</th>
                <th className="px-3 py-2.5 text-right font-medium">Words</th>
                <th className="py-2.5 pl-3 text-right font-medium">Chapters</th>
              </tr>
            </thead>
            <tbody>
              {classics.map((b) => (
                <tr key={b.id} className="border-b border-[#EAE3D7] align-top">
                  <td className="py-3 pr-4">
                    <span className="font-serif text-base text-[#211D1A]">{b.title}</span>
                    <div className="text-[11px] text-[#7E756B]">{b.author}</div>
                  </td>
                  <td className="px-3 py-3 text-[#5F574F]">
                    <div>{b.attribution.editionYear}</div>
                    <div className="mt-0.5 text-[11px] text-[#7E756B]">
                      {b.attribution.publicDomainStatus}
                    </div>
                  </td>
                  <td className="px-3 py-3 font-mono text-[11px] text-[#5F574F]">
                    {b.attribution.gutenbergId ? `PG #${b.attribution.gutenbergId}` : b.attribution.source}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[#211D1A]">
                    {b.wordCount.toLocaleString()}
                  </td>
                  <td className="py-3 pl-3 text-right font-mono tabular-nums text-[#211D1A]">
                    {b.chapterCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audio & PWA notes */}
      <section className="py-10">
        <h2 className="font-serif text-2xl font-medium text-[#211D1A]">
          Acoustic grand piano &amp; mobile playback
        </h2>
        <div className="mt-4 max-w-2xl space-y-3 text-sm leading-relaxed text-[#5F574F]">
          <p>
            <strong className="font-medium text-[#211D1A]">Instrument attribution:</strong>{' '}
            Playback uses compressed stereo samples derived from{' '}
            <strong className="font-medium text-[#211D1A]">
              Salamander Grand Piano V3 (Yamaha C5)
            </strong>
            , recorded by Alexander Holm and licensed under{' '}
            <a
              href="https://creativecommons.org/licenses/by/3.0/"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 hover:text-[#211D1A]"
            >
              Creative Commons Attribution 3.0 (CC BY 3.0)
            </a>
            . Samples are self-hosted at 64 kbps MP3 in three tiers: Lightweight (1 velocity
            layer, 0.7 MB), Standard (3 layers, 2.2 MB — mobile default), and High quality
            (5 layers, 3.6 MB).
          </p>
          <p>
            Novel Music caches its application shell, cover plates, literary JSON files
            (~662 KB total), viewed historical paintings, and your chosen piano sample tier
            persistently in the browser via the Cache API and Service Worker for offline use.
          </p>
          <p>
            <strong className="font-medium text-[#211D1A]">Mobile background audio:</strong>{' '}
            Desktop Chromium, Firefox, and Safari sustain Web Audio scheduling indefinitely in
            background tabs. On Android Chrome and iOS Safari, locking the screen may suspend
            JavaScript timers or place the audio context into an interrupted state after a brief
            period. Returning to the foreground automatically resumes audio and resynchronizes
            the scheduler. For multi-hour phone sessions, keep the screen dimmed in foreground
            or install as a home-screen web app.
          </p>
        </div>
      </section>

      {/* Historical paintings & museum attribution */}
      <section className="border-t border-[#DDD5C7] py-10">
        <h2 className="font-serif text-2xl font-medium text-[#211D1A]">
          Historical paintings &amp; museum attribution
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#5F574F]">
          Literary Cinema and Art Gallery present {totalPaintings} verified public-domain
          artworks sourced via Wikimedia Commons. Each novel is paired with painters of its
          era, geography, and emotional atmosphere. Paintings crossfade gently over 10–30
          seconds using compositor-only transforms and honor your device’s reduced-motion
          preference.
        </p>
        {paintingsCatalog && (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#DDD5C7] text-[#5F574F]">
                  <th className="py-2.5 pr-4 font-medium">Novel</th>
                  <th className="px-3 py-2.5 font-medium">Featured artists</th>
                  <th className="px-3 py-2.5 text-right font-medium">Plates</th>
                  <th className="py-2.5 pl-3 font-medium">License</th>
                </tr>
              </thead>
              <tbody>
                {classics.map((b) => {
                  const list = paintingsCatalog[b.id] || [];
                  const artists = Array.from(new Set(list.map((p) => p.artist))).join(', ');
                  return (
                    <tr key={b.id} className="border-b border-[#EAE3D7] align-top">
                      <td className="py-3 pr-4 font-serif text-base text-[#211D1A]">
                        {b.title}
                      </td>
                      <td className="px-3 py-3 text-[#5F574F]">{artists || '—'}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-[#211D1A]">
                        {list.length}
                      </td>
                      <td className="py-3 pl-3 text-[#7E756B]">Public domain</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Neural engines & open-source licensing */}
      <section className="border-t border-[#DDD5C7] py-10">
        <h2 className="font-serif text-2xl font-medium text-[#211D1A]">
          Neural engines &amp; open-source licensing
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#5F574F]">
          Novel Music remains 100% open-source with zero paid APIs or server-side
          inference. Neural generation runs locally inside a background Web Worker and feeds
          note events directly into the sampled Salamander Grand Piano.
        </p>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#DDD5C7] text-[#5F574F]">
                <th className="py-2.5 pr-4 font-medium">Model / component</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">License</th>
                <th className="px-3 py-2.5 font-medium">Size &amp; notes</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-[#EAE3D7] align-top">
                <td className="py-3 pr-4">
                  <div className="font-medium text-[#211D1A]">
                    Google Magenta ImprovRNN (<code>chord_pitches_improv</code>)
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#7E756B]">
                    Pure-TS 3-layer LSTM worker matching Magenta.js 1.23.1
                  </div>
                </td>
                <td className="px-3 py-3 text-[#1E332B]">Implemented</td>
                <td className="px-3 py-3 text-[#5F574F]">Apache-2.0</td>
                <td className="px-3 py-3 text-[#5F574F]">
                  5.35 MB cached locally. Chord-conditioned 36-pitch melody; paired with Novel
                  Music polyphonic harmony and motif memory.
                </td>
              </tr>
              <tr className="border-b border-[#EAE3D7] align-top">
                <td className="py-3 pr-4">
                  <div className="font-medium text-[#211D1A]">Classic Procedural Engine</div>
                  <div className="mt-0.5 text-[11px] text-[#7E756B]">
                    Developmental Minimalism, Cinematic Minimalism, 6 classical styles
                  </div>
                </td>
                <td className="px-3 py-3 text-[#1E332B]">Implemented</td>
                <td className="px-3 py-3 text-[#5F574F]">Project source</td>
                <td className="px-3 py-3 text-[#5F574F]">
                  0 MB download. Used directly in Classic mode and as automatic seamless
                  fallback when offline or loading.
                </td>
              </tr>
              <tr className="border-b border-[#EAE3D7] align-top">
                <td className="py-3 pr-4">
                  <div className="font-medium text-[#211D1A]">
                    SkyTNT MIDI Model (<code>Daanta/skytnt-midi-model-q4-onnx</code>)
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#7E756B]">
                    Trained on Los-Angeles-MIDI-Dataset
                  </div>
                </td>
                <td className="px-3 py-3 text-[#7A351E]">Experimental / opt-in</td>
                <td className="px-3 py-3 text-[#5F574F]">Apache-2.0</td>
                <td className="px-3 py-3 text-[#5F574F]">
                  ~142.9 MB ONNX. Not auto-downloaded on mobile; documented for desktop WebGPU
                  exploration only.
                </td>
              </tr>
              <tr className="border-b border-[#EAE3D7] align-top">
                <td className="py-3 pr-4">
                  <div className="font-medium text-[#211D1A]">
                    Magenta Performance RNN / MusicVAE (<code>mel_chords</code>)
                  </div>
                </td>
                <td className="px-3 py-3 text-[#7E756B]">Documented / planned</td>
                <td className="px-3 py-3 text-[#5F574F]">Apache-2.0</td>
                <td className="px-3 py-3 text-[#5F574F]">
                  Performance RNN JS checkpoints are absent from the official Magenta.js
                  catalog (404). MusicVAE <code>mel_chords</code> (17.6 MB) is live and
                  reserved for optional latent interpolation.
                </td>
              </tr>
              <tr className="border-b border-[#EAE3D7] align-top">
                <td className="py-3 pr-4">
                  <div className="font-medium text-[#211D1A]">
                    Salamander Grand Piano V3 (Yamaha C5)
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#7E756B]">
                    Recorded by Alexander Holm
                  </div>
                </td>
                <td className="px-3 py-3 text-[#1E332B]">Implemented</td>
                <td className="px-3 py-3 text-[#5F574F]">CC BY 3.0</td>
                <td className="px-3 py-3 text-[#5F574F]">
                  0.7–3.6 MB self-hosted 64 kbps MP3 tiers. Attribution required for
                  redistribution.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-4 max-w-2xl text-xs leading-relaxed text-[#7E756B]">
          Training-data note: Magenta checkpoints were trained on public research MIDI corpora
          (such as Lakh MIDI Dataset subsets); SkyTNT Q4 ONNX was trained on the
          Los-Angeles-MIDI-Dataset. Both software and released weights carry Apache-2.0
          licenses allowing redistribution and commercial/noncommercial use with attribution,
          though generated output remains subject to standard originality review.
        </p>
      </section>
    </div>
  );
};
