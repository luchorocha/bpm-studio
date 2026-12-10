import { analyzeTempoFromPcm } from '../algorithms/tempoEstimator';
import type { AnalyzerProgressEvent, TempoAnalysisResult } from '../types/analyzer';

export interface AnalyzerWorkerRequest {
  id: string;
  monoPcm: Float32Array;
  sampleRate: number;
}

export type AnalyzerWorkerResponse =
  | { id: string; type: 'progress'; payload: AnalyzerProgressEvent }
  | { id: string; type: 'result'; payload: TempoAnalysisResult }
  | { id: string; type: 'error'; message: string };

self.onmessage = (event: MessageEvent<AnalyzerWorkerRequest>) => {
  const { id, monoPcm, sampleRate } = event.data;
  try {
    const result = analyzeTempoFromPcm({
      monoPcm,
      sampleRate,
      onProgress: (progress) => {
        const msg: AnalyzerWorkerResponse = { id, type: 'progress', payload: progress };
        self.postMessage(msg);
      },
    });
    const doneMsg: AnalyzerWorkerResponse = { id, type: 'result', payload: result };
    self.postMessage(doneMsg);
  } catch (err) {
    const errMsg: AnalyzerWorkerResponse = {
      id,
      type: 'error',
      message: err instanceof Error ? err.message : 'Unexpected audio analysis error.',
    };
    self.postMessage(errMsg);
  }
};
