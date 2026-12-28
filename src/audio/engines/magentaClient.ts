import {
  MAGENTA_IMPROV_RNN_ID,
  MAGENTA_IMPROV_RNN_VERSION,
} from './improvRnnCore.ts';
import type {
  NeuralPhraseRequest,
  NeuralPhraseResponse,
  NeuralStatusSnapshot,
} from './types.ts';

type PendingEntry = {
  resolve: (res: NeuralPhraseResponse) => void;
  reject: (err: Error) => void;
  timer: number;
};

/**
 * Main-thread bridge to the Magenta ImprovRNN Web Worker.
 * Guarantees non-blocking downloads, persistent browser caching, timeout-safe
 * phrase generation, and graceful fallback to Classic whenever unavailable.
 */
export class MagentaWorkerClient {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingEntry>();
  private statusListeners = new Set<(snap: NeuralStatusSnapshot) => void>();
  private initInFlight = false;
  private snapshot: NeuralStatusSnapshot = {
    status: 'idle',
    progress: 0,
    downloadedBytes: 0,
    totalBytes: 5_601_432,
    cached: false,
    modelId: MAGENTA_IMPROV_RNN_ID,
    modelLabel: 'Magenta ImprovRNN',
    modelVersion: MAGENTA_IMPROV_RNN_VERSION,
    source: 'classic-fallback',
    error: null,
    lastInferenceMs: null,
  };

  constructor() {
    this.ensureWorker();
  }

  private ensureWorker(): Worker | null {
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined') {
      this.updateSnapshot({
        status: 'fallback',
        source: 'classic-fallback',
        error: 'Web Workers unavailable; using Classic engine.',
      });
      return null;
    }

    try {
      const worker = new Worker(new URL('../../workers/magentaWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.addEventListener('message', (event: MessageEvent) => this.handleMessage(event.data));
      worker.addEventListener('error', (err) => {
        this.initInFlight = false;
        this.rejectAllPending(new Error(err.message || 'Neural worker error'));
        this.updateSnapshot({
          status: 'fallback',
          source: 'classic-fallback',
          error: 'Neural worker unavailable; continuing with Classic engine.',
        });
      });
      this.worker = worker;
      worker.postMessage({ type: 'CHECK_CACHE' });
      return worker;
    } catch (err) {
      this.updateSnapshot({
        status: 'fallback',
        source: 'classic-fallback',
        error:
          err instanceof Error
            ? `${err.message}; using Classic engine.`
            : 'Unable to start neural worker; using Classic engine.',
      });
      return null;
    }
  }

  private handleMessage(msg: {
    type: string;
    cached?: boolean;
    downloadedBytes?: number;
    totalBytes?: number;
    phase?: 'downloading' | 'initializing';
    modelId?: string;
    modelVersion?: string;
    response?: NeuralPhraseResponse;
    requestId?: string;
    message?: string;
  }): void {
    if (msg.type === 'CACHE_STATE') {
      this.updateSnapshot({ cached: Boolean(msg.cached) });
      return;
    }

    if (msg.type === 'PROGRESS') {
      const total = Math.max(1, msg.totalBytes || 5_606_552);
      const downloaded = Math.min(total, msg.downloadedBytes || 0);
      this.updateSnapshot({
        status: msg.phase === 'initializing' ? 'initializing' : 'downloading',
        progress: downloaded / total,
        downloadedBytes: downloaded,
        totalBytes: total,
        cached: Boolean(msg.cached),
        error: null,
      });
      return;
    }

    if (msg.type === 'READY') {
      this.initInFlight = false;
      this.updateSnapshot({
        status: 'ready',
        progress: 1,
        downloadedBytes: msg.totalBytes || 5_606_552,
        totalBytes: msg.totalBytes || 5_606_552,
        cached: Boolean(msg.cached),
        modelId: msg.modelId || MAGENTA_IMPROV_RNN_ID,
        modelVersion: msg.modelVersion || MAGENTA_IMPROV_RNN_VERSION,
        source: 'magenta-improv-rnn',
        error: null,
      });
      return;
    }

    if (msg.type === 'GENERATED' && msg.response) {
      const entry = this.pending.get(msg.response.requestId);
      if (entry) {
        window.clearTimeout(entry.timer);
        this.pending.delete(msg.response.requestId);
        entry.resolve(msg.response);
      }
      this.updateSnapshot({
        lastInferenceMs: msg.response.inferenceMs,
        source: 'magenta-improv-rnn',
      });
      return;
    }

    if (msg.type === 'ERROR') {
      if (msg.requestId) {
        const entry = this.pending.get(msg.requestId);
        if (entry) {
          window.clearTimeout(entry.timer);
          this.pending.delete(msg.requestId);
          entry.reject(new Error(msg.message || 'Neural generation failed'));
        }
      } else {
        this.initInFlight = false;
        this.updateSnapshot({
          status: 'fallback',
          source: 'classic-fallback',
          error: msg.message || 'Offline or blocked; using Classic engine seamlessly.',
        });
      }
    }
  }

  private rejectAllPending(err: Error): void {
    for (const [id, entry] of this.pending.entries()) {
      window.clearTimeout(entry.timer);
      entry.reject(err);
      this.pending.delete(id);
    }
  }

  private updateSnapshot(partial: Partial<NeuralStatusSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.statusListeners) {
      listener(this.snapshot);
    }
  }

  onStatusChange(listener: (snap: NeuralStatusSnapshot) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  getStatus(): NeuralStatusSnapshot {
    return this.snapshot;
  }

  isReady(): boolean {
    return this.snapshot.status === 'ready';
  }

  initialize(): void {
    if (this.snapshot.status === 'ready' || this.initInFlight) return;
    const worker = this.ensureWorker();
    if (!worker) return;
    this.initInFlight = true;
    this.updateSnapshot({
      status: 'downloading',
      progress: 0.02,
      error: null,
    });
    worker.postMessage({ type: 'INIT' });
  }

  retry(): void {
    this.initInFlight = false;
    this.updateSnapshot({ status: 'idle', error: null, progress: 0 });
    this.initialize();
  }

  generatePhrase(request: NeuralPhraseRequest, timeoutMs = 4500): Promise<NeuralPhraseResponse> {
    if (!this.worker || !this.isReady()) {
      return Promise.reject(new Error('Magenta ImprovRNN is not ready yet.'));
    }

    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(request.requestId);
        reject(new Error('Neural phrase inference timed out.'));
      }, timeoutMs);

      this.pending.set(request.requestId, { resolve, reject, timer });
      this.worker!.postMessage({ type: 'GENERATE', request });
    });
  }

  dispose(): void {
    this.rejectAllPending(new Error('Neural client disposed.'));
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'DISPOSE' });
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    this.statusListeners.clear();
  }
}
