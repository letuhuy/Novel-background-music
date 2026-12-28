/// <reference lib="webworker" />

import {
  ImprovRnnRuntime,
  isImprovRnnCached,
  loadImprovRnnWeights,
  MAGENTA_IMPROV_RNN_ID,
  MAGENTA_IMPROV_RNN_VERSION,
} from '../audio/engines/improvRnnCore.ts';
import type { NeuralPhraseRequest, NeuralPhraseResponse } from '../audio/engines/types.ts';

type WorkerInMessage =
  | { type: 'CHECK_CACHE' }
  | { type: 'INIT' }
  | { type: 'GENERATE'; request: NeuralPhraseRequest }
  | { type: 'DISPOSE' };

type WorkerOutMessage =
  | { type: 'CACHE_STATE'; cached: boolean }
  | {
      type: 'PROGRESS';
      downloadedBytes: number;
      totalBytes: number;
      cached: boolean;
      phase: 'downloading' | 'initializing';
    }
  | {
      type: 'READY';
      totalBytes: number;
      cached: boolean;
      modelId: string;
      modelVersion: string;
    }
  | { type: 'GENERATED'; response: NeuralPhraseResponse }
  | { type: 'ERROR'; requestId?: string; message: string };

let runtime: ImprovRnnRuntime | null = null;
let initPromise: Promise<void> | null = null;

function post(msg: WorkerOutMessage): void {
  self.postMessage(msg);
}

async function ensureInitialized(): Promise<void> {
  if (runtime) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const { weights, cached } = await loadImprovRnnWeights((downloaded, total, isCached) => {
      post({
        type: 'PROGRESS',
        downloadedBytes: downloaded,
        totalBytes: total,
        cached: isCached,
        phase: downloaded >= total ? 'initializing' : 'downloading',
      });
    });

    post({
      type: 'PROGRESS',
      downloadedBytes: weights.totalBytes,
      totalBytes: weights.totalBytes,
      cached,
      phase: 'initializing',
    });

    runtime = new ImprovRnnRuntime(weights);
    post({
      type: 'READY',
      totalBytes: weights.totalBytes,
      cached,
      modelId: MAGENTA_IMPROV_RNN_ID,
      modelVersion: MAGENTA_IMPROV_RNN_VERSION,
    });
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

self.addEventListener('message', (event: MessageEvent<WorkerInMessage>) => {
  const msg = event.data;

  if (msg.type === 'CHECK_CACHE') {
    void isImprovRnnCached().then((cached) => {
      post({ type: 'CACHE_STATE', cached });
    });
    return;
  }

  if (msg.type === 'INIT') {
    void ensureInitialized().catch((err) => {
      post({
        type: 'ERROR',
        message: err instanceof Error ? err.message : 'Unable to load Magenta ImprovRNN checkpoint.',
      });
    });
    return;
  }

  if (msg.type === 'GENERATE') {
    if (!runtime) {
      post({
        type: 'ERROR',
        requestId: msg.request.requestId,
        message: 'Neural model not initialized yet.',
      });
      return;
    }
    try {
      const response = runtime.generatePhrase(msg.request);
      post({ type: 'GENERATED', response });
    } catch (err) {
      post({
        type: 'ERROR',
        requestId: msg.request.requestId,
        message: err instanceof Error ? err.message : 'Neural inference failed.',
      });
    }
    return;
  }

  if (msg.type === 'DISPOSE') {
    runtime = null;
    initPromise = null;
  }
});
