import React, { useMemo, useState } from 'react';
import { Download, Pause, Play, Trash2 } from 'lucide-react';
import { MUSICAL_STYLES } from '../config/presets.ts';
import type {
  BookCatalogItem,
  EngineSettings,
  ExperimentCondition,
  ExperimentRating,
  LiveMusicalTelemetry,
} from '../types/domain.ts';
import {
  clearExperimentRatings,
  exportRatingsToCsv,
  formatTime,
  loadExperimentRatings,
  saveExperimentRating,
} from '../utils/storage.ts';

interface ComparisonViewProps {
  books: BookCatalogItem[];
  selectedBookId: string | null;
  activeCondition: ExperimentCondition;
  isPlaying: boolean;
  settings: EngineSettings;
  telemetry: LiveMusicalTelemetry;
  onSelectBook: (bookId: string) => void;
  onSwitchCondition: (cond: ExperimentCondition) => void;
  onTogglePlay: () => void;
  onUpdateSettings: (partial: Partial<EngineSettings>) => void;
}

const CONDITIONS: Array<{ id: ExperimentCondition; label: string; description: string }> = [
  {
    id: 'A',
    label: 'A — Classic procedural',
    description: 'Zero-download Classic engine using Developmental or Cinematic Minimalism without neural generation.',
  },
  {
    id: 'B',
    label: 'B — Neural (no novel)',
    description: 'Neural Enhanced with Google Magenta ImprovRNN and stateful harmony, without literary conditioning.',
  },
  {
    id: 'C',
    label: 'C — Neural (novel-guided)',
    description: 'Neural Enhanced guided continuously by the novel’s chapters, themes, tension, and prose.',
  },
  {
    id: 'D',
    label: 'D — Experimental neural',
    description: 'Expanded ImprovRNN candidate search with higher polyphonic exploration (SkyTNT 143 MB opt-in only).',
  },
];

const RATING_DIMENSIONS = [
  { key: 'musicalBeauty', label: 'Musical beauty', low: 'Plain', high: 'Beautiful' },
  { key: 'harmonicSophistication', label: 'Harmonic sophistication', low: 'Simple', high: 'Sophisticated' },
  { key: 'melodicCoherence', label: 'Melodic coherence', low: 'Fragmented', high: 'Cohesive' },
  { key: 'repetitiveness', label: 'Repetitiveness', low: 'Evolving', high: 'Repetitive' },
  { key: 'emotionalDepth', label: 'Emotional depth', low: 'Flat', high: 'Deep' },
  { key: 'narrativeAppropriateness', label: 'Narrative appropriateness', low: 'Detached', high: 'Fitting' },
  {
    key: 'backgroundSuitability',
    label: 'Suitability for background listening',
    low: 'Fatiguing',
    high: 'Ideal',
  },
] as const;

type RatingKey = (typeof RATING_DIMENSIONS)[number]['key'];

export const ComparisonView: React.FC<ComparisonViewProps> = ({
  books,
  selectedBookId,
  activeCondition,
  isPlaying,
  settings,
  telemetry,
  onSelectBook,
  onSwitchCondition,
  onTogglePlay,
  onUpdateSettings,
}) => {
  const [blindMode, setBlindMode] = useState(false);
  const [ratings, setRatings] = useState<ExperimentRating[]>(() => loadExperimentRatings());
  const [draft, setDraft] = useState<Record<RatingKey, number>>({
    musicalBeauty: 5,
    harmonicSophistication: 5,
    melodicCoherence: 5,
    repetitiveness: 3,
    emotionalDepth: 5,
    narrativeAppropriateness: 5,
    backgroundSuitability: 5,
  });
  const [notes, setNotes] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const currentBook = books.find((b) => b.id === selectedBookId) || books[0];

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentBook) return;
    const condMeta = CONDITIONS.find((c) => c.id === activeCondition) || CONDITIONS[2];
    const entry: ExperimentRating = {
      id: `trial-${Date.now()}`,
      timestamp: new Date().toISOString(),
      bookId: currentBook.id,
      bookTitle: currentBook.title,
      style: settings.style,
      listeningMode: settings.listeningMode,
      engineMode: telemetry.engineMode,
      modelVersion: telemetry.neuralModelVersion,
      condition: activeCondition,
      conditionLabel: condMeta.label,
      seed: settings.seed || 'random',
      listenSeconds: telemetry.elapsedSeconds,
      ratings: { ...draft },
      notes: notes.trim(),
    };
    const next = saveExperimentRating(entry);
    setRatings(next);
    setNotes('');
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2600);
  };

  const handleExportCsv = () => {
    const blob = exportRatingsToCsv(ratings);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `silent-chapters-study-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClear = () => {
    clearExperimentRatings();
    setRatings([]);
  };

  const averages = useMemo(() => {
    return (['A', 'B', 'C', 'D'] as ExperimentCondition[]).map((cond) => {
      const subset = ratings.filter((r) => r.condition === cond);
      if (subset.length === 0) return { cond, count: 0, values: null };
      const vals = {} as Record<RatingKey, number>;
      for (const dim of RATING_DIMENSIONS) {
        const valid = subset
          .map((r) => r.ratings[dim.key])
          .filter((v): v is number => typeof v === 'number');
        vals[dim.key] = valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
      }
      return { cond, count: subset.length, values: vals };
    });
  }, [ratings]);

  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <div className="border-b border-[#DDD5C7] pb-8">
        <p className="text-xs tracking-[0.08em] text-[#5F574F]">
          Experimental protocol · Controlled engine comparison
        </p>
        <h1 className="mt-2 max-w-2xl font-serif text-4xl leading-[1.08] font-medium text-[#211D1A] sm:text-5xl">
          Composition engine comparison
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#5F574F]">
          Compare Classic procedural (A), Neural Enhanced without literature (B), Neural
          Enhanced novel-guided (C), and Experimental neural search (D) using identical piano
          samples, volume, style, listening settings, and seed.
        </p>
      </div>

      {/* Shared experimental constants */}
      <div className="grid gap-6 border-b border-[#DDD5C7] py-7 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-xs text-[#5F574F]">
          Reference novel
          <select
            value={currentBook?.id || ''}
            onChange={(e) => onSelectBook(e.target.value)}
            className="mt-1.5 w-full rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-2 text-sm text-[#211D1A] outline-none focus:border-[#1E332B]"
          >
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs text-[#5F574F]">
          Musical style (fixed)
          <select
            value={settings.style}
            onChange={(e) => onUpdateSettings({ style: e.target.value as EngineSettings['style'] })}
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
          Shared seed
          <input
            type="text"
            value={settings.seed}
            onChange={(e) => onUpdateSettings({ seed: e.target.value })}
            placeholder="e.g. study-01"
            className="mt-1.5 w-full rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-2 font-mono text-sm text-[#211D1A] outline-none focus:border-[#1E332B]"
          />
        </label>

        <div className="flex flex-col justify-end gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#211D1A]">
            <input
              type="checkbox"
              checked={blindMode}
              onChange={(e) => setBlindMode(e.target.checked)}
              className="accent-[#1E332B]"
            />
            Mask condition descriptions
          </label>
          <p className="font-mono text-xs text-[#7E756B] tabular-nums">
            Intensity {Math.round(settings.intensity * 100)}% · Elapsed {formatTime(telemetry.elapsedSeconds)}
          </p>
        </div>
      </div>

      {/* Condition switcher + transport */}
      <div className="flex flex-col gap-5 border-b border-[#DDD5C7] py-8 md:flex-row md:items-start md:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-2">
          {CONDITIONS.map((c) => {
            const active = activeCondition === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSwitchCondition(c.id)}
                className={`rounded-[3px] border p-4 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#1E332B] bg-[#EFEBE2] text-[#211D1A]'
                    : 'border-[#DDD5C7] bg-[#FBF9F5] text-[#5F574F] hover:border-[#A89E8E]'
                }`}
              >
                <span className="font-serif text-xl font-medium text-[#211D1A]">
                  {blindMode ? `Condition ${c.id}` : c.label}
                </span>
                <p className="mt-1.5 text-xs leading-relaxed text-[#5F574F]">
                  {blindMode ? 'Blinded playback stream for unbiased evaluation.' : c.description}
                </p>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onTogglePlay}
          className="inline-flex shrink-0 items-center justify-center gap-2.5 self-start rounded-[3px] bg-[#1E332B] px-6 py-3 text-sm font-medium text-[#F7F4EE] transition-colors hover:bg-[#152620] whitespace-nowrap cursor-pointer"
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {isPlaying ? 'Pause stream' : `Play Condition ${activeCondition}`}
        </button>
      </div>

      {/* 7-dimension Likert rating form */}
      <form onSubmit={handleSave} className="py-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-serif text-2xl font-medium text-[#211D1A]">
            Rate Condition {activeCondition}
          </h2>
          <span className="text-xs text-[#5F574F]">1–7 scale · stored locally on this device</span>
        </div>

        <div className="mt-6 grid gap-x-10 gap-y-6 md:grid-cols-2">
          {RATING_DIMENSIONS.map((dim) => (
            <div key={dim.key} className="border-b border-[#E7E0D4] pb-4">
              <div className="flex items-baseline justify-between gap-2">
                <label className="text-sm font-medium text-[#211D1A]">{dim.label}</label>
                <span className="font-mono text-sm text-[#1E332B] tabular-nums">
                  {draft[dim.key]} / 7
                </span>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <span className="w-20 text-[11px] text-[#7E756B]">{dim.low}</span>
                <input
                  type="range"
                  min={1}
                  max={7}
                  step={1}
                  value={draft[dim.key]}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, [dim.key]: Number(e.target.value) }))
                  }
                  className="sc-slider flex-1"
                />
                <span className="w-20 text-right text-[11px] text-[#7E756B]">{dim.high}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-end">
          <label className="flex-1 text-xs text-[#5F574F]">
            Optional observation notes
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notice transitions, pacing, fatigue, or melodic prominence…"
              className="mt-1.5 w-full rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-2 text-sm text-[#211D1A] outline-none focus:border-[#1E332B]"
            />
          </label>
          <button
            type="submit"
            className="rounded-[3px] bg-[#1E332B] px-6 py-2.5 text-sm font-medium text-[#F7F4EE] transition-colors hover:bg-[#152620] whitespace-nowrap cursor-pointer"
          >
            Save rating
          </button>
        </div>

        {savedNotice && (
          <p className="mt-3 text-xs text-[#1E332B]">
            Saved trial rating for Condition {activeCondition}.
          </p>
        )}
      </form>

      {/* Summary table + CSV export */}
      <div className="border-t border-[#DDD5C7] pt-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl font-medium text-[#211D1A]">
              Recorded results
            </h2>
            <p className="mt-1 text-xs text-[#5F574F] tabular-nums">
              {ratings.length} {ratings.length === 1 ? 'trial' : 'trials'} saved locally
            </p>
          </div>
          <div className="flex items-center gap-3">
            {ratings.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-2 rounded-[3px] border border-[#1E332B]/30 bg-[#FBF9F5] px-4 py-2 text-xs font-medium text-[#1E332B] transition-colors hover:border-[#1E332B] whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#5F574F] transition-colors hover:text-[#7A351E] whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              </>
            )}
          </div>
        </div>

        {ratings.length === 0 ? (
          <p className="mt-6 text-sm text-[#7E756B]">
            No comparison ratings recorded yet. Switch between Conditions A, B, and C above
            and save your impressions to build a local dataset.
          </p>
        ) : (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#DDD5C7] text-[#5F574F]">
                  <th className="py-2.5 pr-4 font-medium">Condition</th>
                  <th className="px-2 py-2.5 text-right font-medium">n</th>
                  {RATING_DIMENSIONS.map((d) => (
                    <th key={d.key} className="px-2 py-2.5 text-right font-medium">
                      {d.label.split(' ')[0]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {averages.map((row) => (
                  <tr key={row.cond} className="border-b border-[#EAE3D7] text-[#211D1A]">
                    <td className="py-3 pr-4 font-sans text-sm">
                      Condition {row.cond}
                    </td>
                    <td className="px-2 py-3 text-right text-[#5F574F]">{row.count}</td>
                    {RATING_DIMENSIONS.map((d) => (
                      <td key={d.key} className="px-2 py-3 text-right">
                        {row.values ? row.values[d.key].toFixed(2) : '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
