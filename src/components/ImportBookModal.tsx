import React, { useRef, useState } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import type { AnalyzedBook } from '../types/domain.ts';
import type { AnalyzeWorkerRequest, AnalyzeWorkerResponse } from '../workers/analysisWorker.ts';

interface ImportBookModalProps {
  onClose: () => void;
  onImported: (book: AnalyzedBook) => void;
}

export const ImportBookModal: React.FC<ImportBookModalProps> = ({ onClose, onImported }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setError(null);
    if (!title.trim()) {
      setTitle(f.name.replace(/\.txt$/i, '').replace(/[_-]+/g, ' ').trim());
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a plain-text (.txt) file first.');
      return;
    }

    setIsProcessing(true);
    setError(null);

    try {
      const rawText = await file.text();
      const worker = new Worker(new URL('../workers/analysisWorker.ts', import.meta.url), {
        type: 'module',
      });

      const result = await new Promise<AnalyzedBook>((resolve, reject) => {
        worker.onmessage = (msg: MessageEvent<AnalyzeWorkerResponse>) => {
          worker.terminate();
          if (msg.data.ok && msg.data.book) {
            resolve(msg.data.book);
          } else {
            reject(new Error(msg.data.error || 'Analysis failed.'));
          }
        };
        worker.onerror = (err) => {
          worker.terminate();
          reject(new Error(err.message || 'Worker error during text analysis.'));
        };

        const payload: AnalyzeWorkerRequest = {
          id: `custom-${Date.now()}`,
          title: title.trim() || file.name.replace(/\.txt$/i, ''),
          author: author.trim() || 'Personal Edition',
          rawText,
          fileName: file.name,
        };
        worker.postMessage(payload);
      });

      onImported(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process this file.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#211D1A]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-title"
    >
      <div className="w-full max-w-md rounded-[4px] border border-[#DDD5C7] bg-[#F7F4EE] p-7 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="import-title" className="font-serif text-3xl font-medium text-[#211D1A]">
              Import a text
            </h2>
            <p className="mt-1 text-sm text-[#5F574F]">
              Analyzed privately inside your browser. Your file is never uploaded.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 text-[#5F574F] hover:text-[#211D1A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleAnalyze} className="mt-6 space-y-4">
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,text/plain"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center justify-center gap-3 rounded-[3px] border border-dashed border-[#B9AF9E] bg-[#FBF9F5] px-4 py-6 text-sm text-[#5F574F] transition-colors hover:border-[#1E332B] hover:text-[#211D1A] cursor-pointer"
            >
              {file ? (
                <>
                  <FileText className="h-4 w-4 shrink-0 text-[#1E332B]" />
                  <span className="truncate font-medium text-[#211D1A]">{file.name}</span>
                  <span className="font-mono text-xs text-[#7E756B] tabular-nums">
                    ({Math.max(1, Math.round(file.size / 1024))} KB)
                  </span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 shrink-0" />
                  <span>Select a plain-text (.txt) novel or essay</span>
                </>
              )}
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs text-[#5F574F]">
              Title
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Book or essay title"
                className="mt-1.5 w-full rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-2 text-sm text-[#211D1A] outline-none focus:border-[#1E332B]"
              />
            </label>
            <label className="block text-xs text-[#5F574F]">
              Author
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Optional"
                className="mt-1.5 w-full rounded-[3px] border border-[#DDD5C7] bg-[#FBF9F5] px-3 py-2 text-sm text-[#211D1A] outline-none focus:border-[#1E332B]"
              />
            </label>
          </div>

          {error && (
            <p className="rounded-[3px] border border-[#8C4A32]/30 bg-[#8C4A32]/8 px-3 py-2 text-xs text-[#7A351E]">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-[#5F574F] hover:text-[#211D1A] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!file || isProcessing}
              className="rounded-[3px] bg-[#1E332B] px-5 py-2 text-sm font-medium text-[#F7F4EE] transition-colors hover:bg-[#152620] disabled:opacity-45 cursor-pointer"
            >
              {isProcessing ? 'Analyzing text…' : 'Analyze & listen'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
