import fs from 'node:fs';
import path from 'node:path';
import { analyzeNovelText } from '../src/analysis/analyzer.ts';
import type { BookCatalogItem, BookCoverTheme } from '../src/types/domain.ts';

interface NovelSpec {
  id: string;
  title: string;
  author: string;
  year: number;
  shortNote: string;
  gutenbergId: number;
  translator?: string;
  editionYear: string;
  publicDomainStatus: string;
  cover: BookCoverTheme;
  targetWindows: number;
}

const NOVELS: NovelSpec[] = [
  {
    id: 'pride-and-prejudice',
    title: 'Pride and Prejudice',
    author: 'Jane Austen',
    year: 1813,
    shortNote: 'Brisk social dialogue, balanced irony, and luminous domestic cadence.',
    gutenbergId: 1342,
    editionYear: '1813 English edition',
    publicDomainStatus: 'Public domain worldwide (author d. 1817).',
    cover: {
      clothHex: '#31423A',
      spineHex: '#23302A',
      foilHex: '#E5D8B9',
      inkHex: '#F7F3EA',
      imagePath: '/src/assets/images/cover_pride_prejudice_1798211654662.jpg',
    },
    targetWindows: 72,
  },
  {
    id: 'war-and-peace',
    title: 'War and Peace',
    author: 'Leo Tolstoy',
    year: 1869,
    shortNote: 'Monumental narrative sweep alternating intimate salons and winter campaigns.',
    gutenbergId: 2600,
    translator: 'Louise and Aylmer Maude (1922)',
    editionYear: '1922 Maude translation',
    publicDomainStatus: 'Public domain in the US (pre-1929 translation).',
    cover: {
      clothHex: '#28364A',
      spineHex: '#1D2837',
      foilHex: '#DFCFB2',
      inkHex: '#F3F0EA',
      imagePath: '/src/assets/images/cover_war_peace_1798211653517.jpg',
    },
    targetWindows: 96,
  },
  {
    id: 'moby-dick',
    title: 'Moby-Dick',
    author: 'Herman Melville',
    year: 1851,
    shortNote: 'Expansive maritime prose oscillating between meditative calm and sudden squall.',
    gutenbergId: 2701,
    editionYear: '1851 American edition',
    publicDomainStatus: 'Public domain worldwide (author d. 1891).',
    cover: {
      clothHex: '#1F303B',
      spineHex: '#16232B',
      foilHex: '#D8DEE2',
      inkHex: '#EFF2F3',
      imagePath: '/src/assets/images/cover_moby_dick_1798211655420.jpg',
    },
    targetWindows: 84,
  },
  {
    id: 'crime-and-punishment',
    title: 'Crime and Punishment',
    author: 'Fyodor Dostoevsky',
    year: 1866,
    shortNote: 'Psychological tension, nocturnal dialogue, and gradual moral thaw.',
    gutenbergId: 2554,
    translator: 'Constance Garnett (1914)',
    editionYear: '1914 Garnett translation',
    publicDomainStatus: 'Public domain in the US (pre-1929 translation).',
    cover: {
      clothHex: '#3B3028',
      spineHex: '#2A221C',
      foilHex: '#DFCAA6',
      inkHex: '#F4EFE7',
      imagePath: '/src/assets/images/cover_crime_punishment_1798211656372.jpg',
    },
    targetWindows: 78,
  },
  {
    id: 'brothers-karamazov',
    title: 'The Brothers Karamazov',
    author: 'Fyodor Dostoevsky',
    year: 1880,
    shortNote: 'Polyphonic philosophical discourse moving between cloister stillness and inquiry.',
    gutenbergId: 28054,
    translator: 'Constance Garnett (1912)',
    editionYear: '1912 Garnett translation',
    publicDomainStatus: 'Public domain in the US (pre-1929 translation).',
    cover: {
      clothHex: '#3D262A',
      spineHex: '#2B1A1D',
      foilHex: '#E0C9A4',
      inkHex: '#F5EFEA',
      imagePath: '/src/assets/images/cover_brothers_karamazov_1798211655089.jpg',
    },
    targetWindows: 90,
  },
  {
    id: 'middlemarch',
    title: 'Middlemarch',
    author: 'George Eliot',
    year: 1871,
    shortNote: 'Measured, reflective Victorian sentences woven with interlocking civic lives.',
    gutenbergId: 145,
    editionYear: '1871–1872 English edition',
    publicDomainStatus: 'Public domain worldwide (author d. 1880).',
    cover: {
      clothHex: '#424234',
      spineHex: '#303025',
      foilHex: '#E2D6B8',
      inkHex: '#F6F3EC',
      imagePath: '/src/assets/images/cover_middlemarch_1798211656810.jpg',
    },
    targetWindows: 86,
  },
  {
    id: 'great-expectations',
    title: 'Great Expectations',
    author: 'Charles Dickens',
    year: 1861,
    shortNote: 'Atmospheric Kent marshes yielding to crisp urban ironies and memory.',
    gutenbergId: 1400,
    editionYear: '1861 English edition',
    publicDomainStatus: 'Public domain worldwide (author d. 1870).',
    cover: {
      clothHex: '#2D3A3E',
      spineHex: '#202A2D',
      foilHex: '#DCCDA9',
      inkHex: '#F2EFE9',
      svgMotif: 'marsh-lantern',
    },
    targetWindows: 76,
  },
  {
    id: 'jane-eyre',
    title: 'Jane Eyre',
    author: 'Charlotte Brontë',
    year: 1847,
    shortNote: 'Quiet inward resilience set against stark moorland weather and candor.',
    gutenbergId: 1260,
    editionYear: '1847 English edition',
    publicDomainStatus: 'Public domain worldwide (author d. 1855).',
    cover: {
      clothHex: '#3B3642',
      spineHex: '#2A262F',
      foilHex: '#DED2BE',
      inkHex: '#F4F1EC',
      svgMotif: 'moor-arch',
    },
    targetWindows: 76,
  },
  {
    id: 'walden',
    title: 'Walden',
    author: 'Henry David Thoreau',
    year: 1854,
    shortNote: 'Unrushed contemplative prose steeped in seasonal silence and observation.',
    gutenbergId: 205,
    editionYear: '1854 American edition',
    publicDomainStatus: 'Public domain worldwide (author d. 1862).',
    cover: {
      clothHex: '#27382F',
      spineHex: '#1C2922',
      foilHex: '#D9CFB0',
      inkHex: '#F2F0E8',
      svgMotif: 'walden-pine',
    },
    targetWindows: 64,
  },
  {
    id: 'count-of-monte-cristo',
    title: 'The Count of Monte Cristo',
    author: 'Alexandre Dumas',
    year: 1844,
    shortNote: 'Long arcs of patience, Mediterranean horizons, and intricate return.',
    gutenbergId: 1184,
    translator: 'Anonymous English translation (1846)',
    editionYear: '1846 English edition',
    publicDomainStatus: 'Public domain worldwide (author d. 1870; 1846 tr.).',
    cover: {
      clothHex: '#223344',
      spineHex: '#172330',
      foilHex: '#E1CEA4',
      inkHex: '#F3F0E8',
      svgMotif: 'monte-cristo-sea',
    },
    targetWindows: 92,
  },
];

const cacheDir = '/tmp/pg_cache';
const outDir = path.resolve(process.cwd(), 'public/library');
fs.mkdirSync(cacheDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

async function fetchText(gutenbergId: number): Promise<string> {
  const cached = path.join(cacheDir, `pg${gutenbergId}.txt`);
  if (fs.existsSync(cached)) {
    return fs.readFileSync(cached, 'utf8');
  }

  const urls = [
    `https://www.gutenberg.org/cache/epub/${gutenbergId}/pg${gutenbergId}.txt`,
    `https://www.gutenberg.org/files/${gutenbergId}/${gutenbergId}-0.txt`,
    `https://www.gutenberg.org/files/${gutenbergId}/${gutenbergId}.txt`,
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const text = await res.text();
        if (text.length > 50000) {
          fs.writeFileSync(cached, text, 'utf8');
          return text;
        }
      }
    } catch {
      // try next mirror path
    }
  }
  throw new Error(`Could not fetch Gutenberg text #${gutenbergId}`);
}

async function main() {
  const catalog: BookCatalogItem[] = [];

  for (const spec of NOVELS) {
    process.stdout.write(`Fetching & analyzing: ${spec.title} (PG #${spec.gutenbergId})... `);
    const rawText = await fetchText(spec.gutenbergId);

    const analyzed = analyzeNovelText({
      id: spec.id,
      title: spec.title,
      author: spec.author,
      year: spec.year,
      shortNote: spec.shortNote,
      rawText,
      targetWindows: spec.targetWindows,
      attribution: {
        source: `Project Gutenberg eBook #${spec.gutenbergId}`,
        gutenbergId: spec.gutenbergId,
        translator: spec.translator,
        editionYear: spec.editionYear,
        publicDomainStatus: spec.publicDomainStatus,
        licenseNote:
          'Text extracted with non-literary Project Gutenberg licensing headers and footers removed prior to analysis. Retained solely for structural feature extraction.',
      },
      cover: spec.cover,
    });

    const outPath = path.join(outDir, `${spec.id}.json`);
    fs.writeFileSync(outPath, JSON.stringify(analyzed));

    const { chapters: _c, windows: _w, ...catalogEntry } = analyzed;
    catalog.push(catalogEntry);

    console.log(
      `${analyzed.wordCount.toLocaleString()} words, ${analyzed.chapterCount} ch, ${analyzed.windowCount} win | val=${analyzed.summary.avgValence} ten=${analyzed.summary.avgTension} cmp=${analyzed.summary.avgComplexity} dlg=${analyzed.summary.avgDialogue} mode=${analyzed.summary.suggestedMode}`,
    );
  }

  fs.writeFileSync(path.join(outDir, 'catalog.json'), JSON.stringify(catalog, null, 2));
  console.log(`\nWrote ${catalog.length} preprocessed classic novels to ${outDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
