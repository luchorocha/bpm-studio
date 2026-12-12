import {
  audioContextManager,
  getAudioCapabilities,
} from '../../../shared/audio/audioContextManager';
import type {
  LiveDetectorConfig,
  LiveDetectorSnapshot,
} from '../types/liveDetector';
import { LiveTempoTracker } from './liveTempoTracker';

const CONSUMER_ID = 'live-bpm-detector';
const WORKLET_PATH = '/worklets/onset-processor.js';
const WORKLET_NAME = 'onset-detector-processor';

export interface LiveDetectorCallbacks {
  onSnapshot: (snapshot: LiveDetectorSnapshot) => void;
}

function mapMediaErrorMessage(err: unknown): string {
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return 'Microphone permission was denied. Enable microphone access in your browser site settings and try again.';
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No microphone was found on this device. Connect a microphone and try again.';
      case 'NotReadableError':
      case 'TrackStartError':
        return 'The microphone is currently in use by another application or could not be opened.';
      case 'OverconstrainedError':
        return 'The browser could not satisfy the microphone audio constraints.';
      case 'SecurityError':
        return 'Microphone access requires a secure context (HTTPS or localhost).';
      default:
        return `Microphone initialization failed (${err.name}): ${err.message}`;
    }
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Unable to access microphone for live BPM detection.';
}

function mapAnalysisStartupErrorMessage(err: unknown): string {
  if (err instanceof DOMException) {
    return `The live analysis engine could not start (${err.name}): ${err.message}`;
  }
  if (err instanceof Error) {
    return `The live analysis engine could not start: ${err.message}`;
  }
  return 'The live analysis engine could not start.';
}

export class LiveDetectorController {
  private tracker: LiveTempoTracker;
  private callbacks: LiveDetectorCallbacks;

  private isRunning = false;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private highpassNode: BiquadFilterNode | null = null;
  private lowpassNode: BiquadFilterNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private fallbackAnalyser: AnalyserNode | null = null;
  private fallbackRafId: number | null = null;
  private silentSinkGain: GainNode | null = null;
  private trackEndedListeners: Array<{ track: MediaStreamTrack; fn: () => void }> = [];

  constructor(config: LiveDetectorConfig, callbacks: LiveDetectorCallbacks) {
    this.tracker = new LiveTempoTracker(config);
    this.callbacks = callbacks;
  }

  updateConfig(config: LiveDetectorConfig): void {
    this.tracker.updateConfig(config);
  }

  getIsRunning(): boolean {
    return this.isRunning;
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      this.stop();
    }

    const caps = getAudioCapabilities();
    if (!caps.secureContext) {
      throw new Error(
        'Microphone access requires HTTPS or localhost (secure context).',
      );
    }
    if (!caps.webAudioSupported || !caps.mediaDevicesSupported) {
      throw new Error(
        'Live microphone BPM detection is not supported in this browser.',
      );
    }

    this.tracker.reset();
    this.emit({
      status: 'initializing',
      bpm: null,
      confidence: 0,
      signalLevel: 0,
      isSignalActive: false,
      onsetPulse: false,
      activeSeconds: 0,
      errorMessage: null,
    });

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });
    } catch (err) {
      const message = mapMediaErrorMessage(err);
      this.emit({
        status: 'error',
        bpm: null,
        confidence: 0,
        signalLevel: 0,
        isSignalActive: false,
        onsetPulse: false,
        activeSeconds: 0,
        errorMessage: message,
      });
      throw new Error(message);
    }

    try {
      const ctx = await audioContextManager.ensureResumed(CONSUMER_ID);
      this.stream = stream;
      this.isRunning = true;

      for (const track of stream.getAudioTracks()) {
        const onEnded = () => {
          this.stop('Microphone disconnected. Please reconnect your audio input and start again.');
        };
        track.addEventListener('ended', onEnded);
        this.trackEndedListeners.push({ track, fn: onEnded });
      }

      const source = ctx.createMediaStreamSource(stream);
      this.sourceNode = source;

      // Rhythm emphasis band-pass chain (40 Hz - 4.5 kHz)
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(42, ctx.currentTime);
      hp.Q.setValueAtTime(0.7, ctx.currentTime);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(4500, ctx.currentTime);
      lp.Q.setValueAtTime(0.7, ctx.currentTime);

      // Keep graph connected cleanly with zero feedback to speakers
      const silentGain = ctx.createGain();
      silentGain.gain.setValueAtTime(0, ctx.currentTime);
      silentGain.connect(ctx.destination);

      this.highpassNode = hp;
      this.lowpassNode = lp;
      this.silentSinkGain = silentGain;

      source.connect(hp);
      hp.connect(lp);

      if (caps.audioWorkletSupported) {
        try {
          await audioContextManager.registerWorkletModule(ctx, WORKLET_PATH);
          if (!this.isRunning) {
            this.cleanupNodesAndStream();
            return;
          }
          const worklet = new AudioWorkletNode(ctx, WORKLET_NAME, {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 1,
          });
          worklet.port.onmessage = (event: MessageEvent<{ type: string; rms: number; flux: number; timeSec: number }>) => {
            if (!this.isRunning || event.data?.type !== 'frame') return;
            const snap = this.tracker.pushFrame(event.data);
            this.emit(snap);
          };
          this.workletNode = worklet;
          lp.connect(worklet);
          worklet.connect(silentGain);
        } catch (workletError) {
          this.teardownWorkletNode();
          if (!this.isRunning) {
            this.cleanupNodesAndStream();
            return;
          }
          // The Worklet is an optimization. Keep listening through the
          // AnalyserNode instead of reporting a misleading microphone failure.
          console.warn(
            'AudioWorklet unavailable; falling back to AnalyserNode.',
            workletError,
          );
          this.startAnalyserEngine(ctx, lp, silentGain);
        }
      } else {
        // Fallback AnalyserNode path when AudioWorklet is unavailable
        this.startAnalyserEngine(ctx, lp, silentGain);
      }

      this.emit({
        status: 'listening',
        bpm: null,
        confidence: 0,
        signalLevel: 0,
        isSignalActive: false,
        onsetPulse: false,
        activeSeconds: 0,
        errorMessage: null,
      });
    } catch (err) {
      this.cleanupNodesAndStream();
      this.isRunning = false;
      audioContextManager.releaseContext(CONSUMER_ID);
      const message = mapAnalysisStartupErrorMessage(err);
      this.emit({
        status: 'error',
        bpm: null,
        confidence: 0,
        signalLevel: 0,
        isSignalActive: false,
        onsetPulse: false,
        activeSeconds: 0,
        errorMessage: message,
      });
      throw new Error(message);
    }
  }

  stop(disconnectError?: string): void {
    const wasRunning = this.isRunning;
    this.isRunning = false;

    if (this.fallbackRafId !== null) {
      cancelAnimationFrame(this.fallbackRafId);
      this.fallbackRafId = null;
    }

    this.cleanupNodesAndStream();

    if (wasRunning) {
      audioContextManager.releaseContext(CONSUMER_ID);
    }

    this.tracker.reset();
    this.emit({
      status: disconnectError ? 'error' : 'idle',
      bpm: null,
      confidence: 0,
      signalLevel: 0,
      isSignalActive: false,
      onsetPulse: false,
      activeSeconds: 0,
      errorMessage: disconnectError ?? null,
    });
  }

  dispose(): void {
    this.stop();
  }

  private startAnalyserEngine(
    ctx: AudioContext,
    input: AudioNode,
    sink: AudioNode,
  ): void {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    input.connect(analyser);
    analyser.connect(sink);
    this.fallbackAnalyser = analyser;
    this.startAnalyserFallback(ctx, analyser);
  }

  private startAnalyserFallback(ctx: AudioContext, analyser: AnalyserNode): void {
    const buf = new Float32Array(analyser.fftSize);
    const previousBands = [0, 0, 0];
    const bandState = { low: 0, mid: 0 };

    const deriveMultiBandFlux = (): { rms: number; flux: number } => {
      let sq = 0;
      let lowSq = 0;
      let midSq = 0;
      let highSq = 0;
      const lowAlpha = Math.min(0.95, (2 * Math.PI * 180) / (ctx.sampleRate + 2 * Math.PI * 180));
      const midAlpha = Math.min(0.95, (2 * Math.PI * 1050) / (ctx.sampleRate + 2 * Math.PI * 1050));

      for (let i = 0; i < buf.length; i++) {
        const sample = buf[i]!;
        bandState.low += lowAlpha * (sample - bandState.low);
        bandState.mid += midAlpha * (sample - bandState.mid);
        const low = bandState.low;
        const mid = bandState.mid - low;
        const high = sample - bandState.mid;
        sq += sample * sample;
        lowSq += low * low;
        midSq += mid * mid;
        highSq += high * high;
      }

      const levels = [
        Math.log1p(Math.sqrt(lowSq / buf.length) * 32),
        Math.log1p(Math.sqrt(midSq / buf.length) * 32),
        Math.log1p(Math.sqrt(highSq / buf.length) * 32),
      ];
      const weights = [0.46, 0.34, 0.2];
      let flux = 0;
      for (let band = 0; band < levels.length; band++) {
        flux += weights[band]! * Math.max(0, levels[band]! - previousBands[band]!);
        previousBands[band] = levels[band]!;
      }

      return { rms: Math.sqrt(sq / buf.length), flux };
    };

    const tick = () => {
      if (!this.isRunning || !this.fallbackAnalyser) return;
      analyser.getFloatTimeDomainData(buf);
      const { rms, flux } = deriveMultiBandFlux();

      const snap = this.tracker.pushFrame({
        rms,
        flux,
        timeSec: ctx.currentTime,
      });
      this.emit(snap);
      this.fallbackRafId = requestAnimationFrame(tick);
    };

    this.fallbackRafId = requestAnimationFrame(tick);
  }

  private teardownWorkletNode(): void {
    if (!this.workletNode) return;
    this.workletNode.port.onmessage = null;
    try {
      this.workletNode.disconnect();
    } catch {
      // ignore
    }
    this.workletNode = null;
  }

  private cleanupNodesAndStream(): void {
    for (const { track, fn } of this.trackEndedListeners) {
      track.removeEventListener('ended', fn);
    }
    this.trackEndedListeners = [];

    this.teardownWorkletNode();

    for (const node of [
      this.fallbackAnalyser,
      this.lowpassNode,
      this.highpassNode,
      this.sourceNode,
      this.silentSinkGain,
    ]) {
      if (node) {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      }
    }

    this.fallbackAnalyser = null;
    this.lowpassNode = null;
    this.highpassNode = null;
    this.sourceNode = null;
    this.silentSinkGain = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }

  private emit(snapshot: LiveDetectorSnapshot): void {
    this.callbacks.onSnapshot(snapshot);
  }
}
