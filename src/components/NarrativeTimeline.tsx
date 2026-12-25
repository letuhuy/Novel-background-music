import React, { useMemo, useState } from 'react';
import type { AnalysisWindow, AnalyzedBook } from '../types/domain.ts';

interface NarrativeTimelineProps {
  book: AnalyzedBook;
  progress: number; // 0..1
  currentExcerpt: string;
  onSeek: (progress: number) => void;
}

const SERIES = [
  { key: 'valence', label: 'Emotional valence', color: '#1E332B', signed: true },
  { key: 'tension', label: 'Narrative tension', color: '#8C4A32', signed: false },
  { key: 'syntacticComplexity', label: 'Linguistic complexity', color: '#39556E', signed: false },
  { key: 'harmonicComplexity', label: 'Harmonic complexity', color: '#6E5A38', signed: false },
  { key: 'musicalDensity', label: 'Musical density', color: '#5E4B63', signed: false },
] as const;

type SeriesKey = (typeof SERIES)[number]['key'];

export const NarrativeTimeline: React.FC<NarrativeTimelineProps> = ({
  book,
  progress,
  currentExcerpt,
  onSeek,
}) => {
  const [visible, setVisible] = useState<Record<SeriesKey, boolean>>({
    valence: true,
    tension: true,
    syntacticComplexity: true,
    harmonicComplexity: true,
    musicalDensity: true,
  });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 920;
  const height = 210;
  const padX = 24;
  const padY = 18;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const paths = useMemo(() => {
    const wins = book.windows;
    const n = wins.length;
    if (n < 2) return {} as Record<SeriesKey, string>;

    const result = {} as Record<SeriesKey, string>;
    for (const s of SERIES) {
      const pts: string[] = [];
      for (let i = 0; i < n; i++) {
        const w = wins[i];
        const x = padX + (i / (n - 1)) * plotW;
        const raw = w[s.key];
        const norm = s.signed ? (raw + 1) * 0.5 : raw;
        const y = padY + (1 - Math.max(0, Math.min(1, norm))) * plotH;
        pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
      }
      result[s.key] = pts.join(' ');
    }
    return result;
  }, [book.windows, plotW, plotH]);

  const activeWindow: AnalysisWindow | null = useMemo(() => {
    const wins = book.windows;
    if (wins.length === 0) return null;
    if (hoverIdx !== null) return wins[Math.max(0, Math.min(wins.length - 1, hoverIdx))];
    const idx = Math.round(progress * (wins.length - 1));
    return wins[Math.max(0, Math.min(wins.length - 1, idx))];
  }, [book.windows, progress, hoverIdx]);

  const activeChapter = useMemo(() => {
    if (!activeWindow || book.chapters.length === 0) return null;
    return book.chapters[Math.max(0, Math.min(book.chapters.length - 1, activeWindow.chapterIndex))];
  }, [book.chapters, activeWindow]);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const scaledX = relX * width;
    const norm = Math.max(0, Math.min(1, (scaledX - padX) / plotW));
    onSeek(norm);
  };

  const handleSvgMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const scaledX = relX * width;
    const norm = Math.max(0, Math.min(1, (scaledX - padX) / plotW));
    setHoverIdx(Math.round(norm * (book.windows.length - 1)));
  };

  const playheadX = padX + Math.max(0, Math.min(1, progress)) * plotW;
  const hoverX =
    hoverIdx !== null && book.windows.length > 1
      ? padX + (hoverIdx / (book.windows.length - 1)) * plotW
      : null;

  return (
    <div className="border-t border-[#DDD5C7] pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h3 className="font-serif text-xl font-medium text-[#211D1A]">
            Structural timeline
          </h3>
          <p className="mt-1 text-xs text-[#5F574F]">
            Click anywhere along the novel arc to reposition playback smoothly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {SERIES.map((s) => {
            const on = visible[s.key];
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setVisible((prev) => ({ ...prev, [s.key]: !prev[s.key] }))}
                className={`inline-flex items-center gap-1.5 text-xs transition-opacity whitespace-nowrap cursor-pointer ${
                  on ? 'text-[#211D1A] opacity-100' : 'text-[#7E756B] opacity-50 line-through'
                }`}
              >
                <span
                  className="h-[2px] w-3 rounded-full"
                  style={{ backgroundColor: s.color }}
                  aria-hidden="true"
                />
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[190px] w-full cursor-crosshair select-none sm:h-[220px]"
          onClick={handleSvgClick}
          onMouseMove={handleSvgMove}
          onMouseLeave={() => setHoverIdx(null)}
          role="img"
          aria-label={`Multiscale literary and musical timeline for ${book.title}`}
        >
          {/* Baseline grid */}
          <line
            x1={padX}
            y1={padY + plotH * 0.5}
            x2={padX + plotW}
            y2={padY + plotH * 0.5}
            stroke="#DDD5C7"
            strokeDasharray="3 4"
            strokeWidth="1"
          />
          <line x1={padX} y1={padY} x2={padX + plotW} y2={padY} stroke="#EAE3D7" strokeWidth="1" />
          <line
            x1={padX}
            y1={padY + plotH}
            x2={padX + plotW}
            y2={padY + plotH}
            stroke="#EAE3D7"
            strokeWidth="1"
          />

          {/* Chapter boundary vertical hairlines (thin down when many chapters) */}
          {book.chapters
            .filter((_, i) => i % Math.max(1, Math.floor(book.chapters.length / 18)) === 0)
            .map((ch) => {
              const cx = padX + ch.startProgress * plotW;
              return (
                <line
                  key={ch.index}
                  x1={cx}
                  y1={padY}
                  x2={cx}
                  y2={padY + plotH}
                  stroke="#E0D8C9"
                  strokeWidth="1"
                />
              );
            })}

          {/* Multiscale feature curves */}
          {SERIES.map((s) =>
            visible[s.key] && paths[s.key] ? (
              <path
                key={s.key}
                d={paths[s.key]}
                fill="none"
                stroke={s.color}
                strokeWidth={s.key === 'valence' || s.key === 'tension' ? 1.85 : 1.3}
                strokeOpacity={s.key === 'valence' || s.key === 'tension' ? 0.92 : 0.72}
              />
            ) : null,
          )}

          {/* Hover cursor */}
          {hoverX !== null && (
            <line
              x1={hoverX}
              y1={padY - 4}
              x2={hoverX}
              y2={padY + plotH + 4}
              stroke="#7E756B"
              strokeDasharray="2 3"
              strokeWidth="1"
            />
          )}

          {/* Current playhead */}
          <line
            x1={playheadX}
            y1={padY - 6}
            x2={playheadX}
            y2={padY + plotH + 6}
            stroke="#1E332B"
            strokeWidth="1.8"
          />
          <circle cx={playheadX} cy={padY - 6} r="3.5" fill="#1E332B" />
        </svg>

        <div className="mt-2 flex items-center justify-between px-2 font-mono text-[10px] text-[#7E756B] tabular-nums">
          <span>{book.chapters[0]?.title || 'Start'}</span>
          <span>50%</span>
          <span>{book.chapters[book.chapters.length - 1]?.title || 'End'}</span>
        </div>
      </div>

      {/* Currently inspected / active passage */}
      {activeWindow && (
        <div className="mt-5 grid gap-6 border-b border-[#DDD5C7] pb-6 md:grid-cols-[1fr_280px]">
          <div>
            <p className="text-xs text-[#5F574F]">
              {hoverIdx !== null ? 'Inspected passage' : 'Active passage'}
              <span className="mx-2" aria-hidden="true">·</span>
              <span>{activeChapter?.title || `Section ${activeWindow.chapterIndex + 1}`}</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{Math.round(activeWindow.progress * 100)}%</span>
            </p>
            <blockquote className="mt-2 max-w-2xl font-serif text-lg leading-relaxed italic text-[#211D1A]">
              “{hoverIdx !== null ? activeWindow.excerpt : currentExcerpt || activeWindow.excerpt}”
            </blockquote>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 self-start text-xs">
            <div className="flex justify-between border-b border-[#E6DFD3] pb-1">
              <dt className="text-[#5F574F]">Theme</dt>
              <dd className="text-[#211D1A]">{activeWindow.dominantTheme}</dd>
            </div>
            <div className="flex justify-between border-b border-[#E6DFD3] pb-1">
              <dt className="text-[#5F574F]">Motif cue</dt>
              <dd className="italic text-[#211D1A]">{activeWindow.topMotifWord}</dd>
            </div>
            <div className="flex justify-between border-b border-[#E6DFD3] pb-1">
              <dt className="text-[#5F574F]">Valence</dt>
              <dd className="font-mono tabular-nums text-[#211D1A]">
                {activeWindow.valence >= 0 ? '+' : ''}
                {activeWindow.valence.toFixed(2)}
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#E6DFD3] pb-1">
              <dt className="text-[#5F574F]">Tension</dt>
              <dd className="font-mono tabular-nums text-[#211D1A]">
                {activeWindow.tension.toFixed(2)}
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#E6DFD3] pb-1">
              <dt className="text-[#5F574F]">Dialogue</dt>
              <dd className="font-mono tabular-nums text-[#211D1A]">
                {Math.round(activeWindow.dialogueFreq * 100)}%
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#E6DFD3] pb-1">
              <dt className="text-[#5F574F]">Complexity</dt>
              <dd className="font-mono tabular-nums text-[#211D1A]">
                {Math.round(activeWindow.harmonicComplexity * 100)}%
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
};
