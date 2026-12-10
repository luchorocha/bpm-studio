import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeTempoFromPcm } from '../modules/audio-analyzer/algorithms/tempoEstimator';
import { AudioAnalyzerView } from '../modules/audio-analyzer/components/AudioAnalyzerView';
import {
  downmixAndDecimateAudioBuffer,
  validateAudioFile,
} from '../modules/audio-analyzer/services/audioDecoder';
import { audioContextManager } from '../shared/audio/audioContextManager';

describe('audioDecoder validation and preprocessing', () => {
  it('validates supported and unsupported audio formats and empty files', () => {
    const emptyWav = new File([], 'empty.wav', { type: 'audio/wav' });
    expect(validateAudioFile(emptyWav)).toMatch(/empty/i);

    const textFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    expect(validateAudioFile(textFile)).toMatch(/unsupported format/i);

    expect(
      validateAudioFile(new File(['data'], 'song.mp3', { type: 'audio/mpeg' })),
    ).toBeNull();
    expect(
      validateAudioFile(new File(['data'], 'loop.wav', { type: 'audio/wav' })),
    ).toBeNull();
    expect(
      validateAudioFile(new File(['data'], 'track.ogg', { type: 'audio/ogg' })),
    ).toBeNull();
    expect(
      validateAudioFile(new File(['data'], 'voice.m4a', { type: 'audio/mp4' })),
    ).toBeNull();
  });

  it('downmixes stereo 44.1 kHz AudioBuffer to ~11.025 kHz mono', () => {
    const length = 44100 * 2;
    const ch0 = new Float32Array(length).fill(0.8);
    const ch1 = new Float32Array(length).fill(0.2);

    const mockBuffer = {
      numberOfChannels: 2,
      length,
      sampleRate: 44100,
      duration: 2.0,
      getChannelData: (idx: number) => (idx === 0 ? ch0 : ch1),
    } as unknown as AudioBuffer;

    const summary = downmixAndDecimateAudioBuffer(mockBuffer);
    expect(summary.channels).toBe(2);
    expect(summary.originalSampleRate).toBe(44100);
    expect(summary.sampleRate).toBeCloseTo(11025, 1);
    expect(summary.monoPcm.length).toBe(22050);
    expect(summary.monoPcm[100]).toBeCloseTo(0.5, 4);
  });
});

describe('AudioAnalyzerView UI', () => {
  beforeEach(() => {
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-audio');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-audio');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }
  });

  it('displays clear error message when uploading an unsupported file', async () => {
    render(
      <AudioAnalyzerView
        recentAnalyses={[]}
        onRecordHistory={vi.fn()}
      />,
    );

    const input = screen.getByLabelText(/upload local audio file/i);
    const badFile = new File(['not audio'], 'readme.txt', { type: 'text/plain' });

    fireEvent.change(input, { target: { files: [badFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/unsupported format/i);
    });
  });

  it('analyzes a valid local WAV file via worker, renders BPM/confidence/alternatives, and supports manual adjustment', async () => {
    // Generate 12 seconds of 120 BPM clicks at 11025 Hz
    const sampleRate = 11025;
    const pcm = new Float32Array(sampleRate * 12);
    for (let t = 0; t < 11.5; t += 0.5) {
      const start = Math.floor(t * sampleRate);
      for (let i = 0; i < 400 && start + i < pcm.length; i++) {
        pcm[start + i] = Math.sin((2 * Math.PI * 160 * i) / sampleRate) * Math.exp(-i / 120);
      }
    }

    const mockAudioBuffer = {
      numberOfChannels: 1,
      length: pcm.length,
      sampleRate,
      duration: 12,
      getChannelData: () => pcm,
    } as unknown as AudioBuffer;

    vi.spyOn(audioContextManager, 'acquireContext').mockReturnValue({
      decodeAudioData: vi.fn(async () => mockAudioBuffer),
    } as unknown as AudioContext);
    vi.spyOn(audioContextManager, 'releaseContext').mockImplementation(() => {});

    // Mock Worker running real DSP algorithm synchronously/microtask
    class InlineWorker {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: ((e: ErrorEvent) => void) | null = null;
      postMessage(data: { id: string; monoPcm: Float32Array; sampleRate: number }) {
        queueMicrotask(() => {
          const result = analyzeTempoFromPcm({
            monoPcm: data.monoPcm,
            sampleRate: data.sampleRate,
          });
          this.onmessage?.({
            data: { id: data.id, type: 'result', payload: result },
          } as MessageEvent);
        });
      }
      terminate = vi.fn();
    }
    vi.stubGlobal('Worker', InlineWorker);

    const onRecordHistory = vi.fn();
    render(
      <AudioAnalyzerView
        recentAnalyses={[]}
        onRecordHistory={onRecordHistory}
      />,
    );

    const input = screen.getByLabelText(/upload local audio file/i);
    const wavFile = new File([new Uint8Array(64)], 'beat-120.wav', { type: 'audio/wav' });
    fireEvent.change(input, { target: { files: [wavFile] } });

    await waitFor(() => {
      expect(screen.getByLabelText(/analyzed tempo: 120(\.\d+)? bpm/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/half-time \(60/i)).toBeInTheDocument();
    expect(screen.getByText(/double-time \(240/i)).toBeInTheDocument();
    expect(onRecordHistory).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '+1 BPM' }));
    expect(screen.getByLabelText(/analyzed tempo: 121(\.\d+)? bpm/i)).toBeInTheDocument();

    vi.unstubAllGlobals();
  });

  it('keeps confidence details and recent analyses inside the analyzer details drawer', () => {
    render(
      <AudioAnalyzerView
        recentAnalyses={[
          {
            id: 'loop-1',
            fileName: 'loop.wav',
            durationSeconds: 75,
            bpm: 128,
            confidence: 0.82,
            confidenceLevel: 'high',
            analyzedAt: Date.now(),
          },
        ]}
        onRecordHistory={vi.fn()}
      />,
    );

    expect(screen.queryByText('loop.wav')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /open analyzer details/i }));

    expect(screen.getByRole('dialog', { name: /analyzer details/i })).toBeInTheDocument();
    expect(screen.getByText('loop.wav')).toBeInTheDocument();
    expect(screen.getByText(/recent analyses/i)).toBeInTheDocument();
  });
});
