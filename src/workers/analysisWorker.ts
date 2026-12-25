import { analyzeNovelText } from '../analysis/analyzer.ts';
import type { AnalyzedBook, BookCoverTheme } from '../types/domain.ts';

export interface AnalyzeWorkerRequest {
  id: string;
  title: string;
  author: string;
  rawText: string;
  fileName: string;
}

export interface AnalyzeWorkerResponse {
  ok: boolean;
  book?: AnalyzedBook;
  error?: string;
}

const IMPORT_COVER: BookCoverTheme = {
  clothHex: '#33363B',
  spineHex: '#23252A',
  foilHex: '#DFD5BE',
  inkHex: '#F3F0EA',
  svgMotif: 'walden-pine',
};

self.onmessage = (event: MessageEvent<AnalyzeWorkerRequest>) => {
  try {
    const { id, title, author, rawText, fileName } = event.data;
    if (!rawText || rawText.trim().length < 250) {
      const res: AnalyzeWorkerResponse = {
        ok: false,
        error: 'The imported file is too short to analyze. Please choose a text with at least 250 characters.',
      };
      self.postMessage(res);
      return;
    }

    const analyzed = analyzeNovelText({
      id,
      title: title || fileName.replace(/\.txt$/i, ''),
      author: author || 'Personal Edition',
      year: new Date().getFullYear(),
      shortNote: 'Imported locally into your browser. Text never leaves your device.',
      rawText,
      attribution: {
        source: `Local file: ${fileName}`,
        editionYear: 'User-imported TXT',
        publicDomainStatus: 'Stored privately in browser memory/localStorage.',
        licenseNote: 'Processed entirely client-side inside a Web Worker.',
      },
      cover: IMPORT_COVER,
    });
    analyzed.isUserImported = true;
    analyzed.dataUrl = undefined;

    const res: AnalyzeWorkerResponse = {
      ok: true,
      book: analyzed,
    };
    self.postMessage(res);
  } catch (err) {
    const res: AnalyzeWorkerResponse = {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to analyze text file.',
    };
    self.postMessage(res);
  }
};
