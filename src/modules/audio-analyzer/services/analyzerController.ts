import type { AnalyzerProgressEvent, DecodedAudioSummary, TempoAnalysisResult } from '../types/analyzer';
import type {
  AnalyzerWorkerRequest,
  AnalyzerWorkerResponse,
} from '../workers/analyzer.worker';
import { decodeAudioFileLocally } from './audioDecoder';

export interface AnalyzeFileOptions {
  file: File;
  onProgress?: (event: AnalyzerProgressEvent) => void;
}

export interface AnalyzeFileOutcome {
  summary: Omit<DecodedAudioSummary, 'monoPcm'>;
  result: TempoAnalysisResult;
}

export class AudioAnalyzerController {
  private activeWorker: Worker | null = null;
  private abortController: AbortController | null = null;

  cancel(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.activeWorker) {
      this.activeWorker.terminate();
      this.activeWorker = null;
    }
  }

  async analyzeFile({ file, onProgress }: AnalyzeFileOptions): Promise<AnalyzeFileOutcome> {
    this.cancel();

    const abortController = new AbortController();
    this.abortController = abortController;

    onProgress?.({
      stage: 'decoding',
      progress: 0.05,
      message: 'Decoding audio locally in browser…',
    });

    const decoded = await decodeAudioFileLocally(file, abortController.signal);
    const { monoPcm, ...summary } = decoded;

    if (abortController.signal.aborted) {
      throw new DOMException('Audio analysis cancelled.', 'AbortError');
    }

    const result = await this.runWorker(
      monoPcm,
      decoded.sampleRate,
      abortController.signal,
      onProgress,
    );

    if (this.abortController === abortController) {
      this.abortController = null;
    }

    return { summary, result };
  }

  private runWorker(
    monoPcm: Float32Array,
    sampleRate: number,
    signal: AbortSignal,
    onProgress?: (event: AnalyzerProgressEvent) => void,
  ): Promise<TempoAnalysisResult> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException('Audio analysis cancelled.', 'AbortError'));
        return;
      }

      const worker = new Worker(
        new URL('../workers/analyzer.worker.ts', import.meta.url),
        { type: 'module' },
      );
      this.activeWorker = worker;
      const jobId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const cleanup = () => {
        signal.removeEventListener('abort', onAbort);
        if (this.activeWorker === worker) {
          this.activeWorker = null;
        }
        worker.terminate();
      };

      const onAbort = () => {
        cleanup();
        reject(new DOMException('Audio analysis cancelled.', 'AbortError'));
      };

      signal.addEventListener('abort', onAbort, { once: true });

      worker.onmessage = (event: MessageEvent<AnalyzerWorkerResponse>) => {
        const msg = event.data;
        if (msg.id !== jobId) return;

        if (msg.type === 'progress') {
          onProgress?.(msg.payload);
        } else if (msg.type === 'result') {
          cleanup();
          resolve(msg.payload);
        } else if (msg.type === 'error') {
          cleanup();
          reject(new Error(msg.message));
        }
      };

      worker.onerror = (err) => {
        cleanup();
        reject(new Error(err.message || 'Audio analysis worker failed.'));
      };

      const request: AnalyzerWorkerRequest = {
        id: jobId,
        monoPcm,
        sampleRate,
      };

      // Transfer underlying ArrayBuffer without copying
      worker.postMessage(request, [monoPcm.buffer]);
    });
  }
}
