import { audioContextManager } from '../../../shared/audio/audioContextManager';
import type {
  MetronomeConfig,
  MetronomePlaybackSnapshot,
  ScheduledBeatEvent,
} from '../types/metronome';
import {
  getStepDurationSeconds,
  getSubdivisionFactor,
  getTimeSignature,
  normalizeAccents,
} from '../services/timeSignatures';
import { ClickSynthesizer, type ClickRole } from './clickSynthesizer';

const LOOKAHEAD_INTERVAL_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.12;
const CONSUMER_ID = 'metronome-module';

export interface MetronomeSchedulerCallbacks {
  onStateChange?: (snapshot: MetronomePlaybackSnapshot) => void;
  onComplete?: () => void;
}

export class MetronomeScheduler {
  private ctx: AudioContext | null = null;
  private synthesizer = new ClickSynthesizer();
  private config: MetronomeConfig;
  private callbacks: MetronomeSchedulerCallbacks;

  private isPlaying = false;
  private timerId: number | null = null;
  private completionTimerId: number | null = null;

  private nextNoteTime = 0;
  private currentMeasure = 1;
  private countInRemaining = 0;
  private currentBeat = 0;
  private currentSub = 0;
  private totalMeasuresScheduled = 0;
  private interruptedByBrowser = false;

  private eventQueue: ScheduledBeatEvent[] = [];
  private lastVisualSnapshot: MetronomePlaybackSnapshot;
  private contextStateListener: (() => void) | null = null;
  private visibilityListener: (() => void) | null = null;

  constructor(initialConfig: MetronomeConfig, callbacks: MetronomeSchedulerCallbacks = {}) {
    this.config = initialConfig;
    this.callbacks = callbacks;
    this.lastVisualSnapshot = this.buildIdleSnapshot();
  }

  private buildIdleSnapshot(): MetronomePlaybackSnapshot {
    return {
      isPlaying: false,
      isCountIn: false,
      currentMeasure: 1,
      currentBeat: 0,
      currentSubdivision: 0,
      isAccent: false,
      interruptedByBrowser: this.interruptedByBrowser,
    };
  }

  async start(overrideCtx?: AudioContext): Promise<void> {
    if (this.isPlaying) {
      this.stop();
    }

    const ctx = overrideCtx ?? (await audioContextManager.ensureResumed(CONSUMER_ID));
    this.ctx = ctx;
    this.interruptedByBrowser = false;

    this.attachLifecycleListeners(ctx);

    const hasCountIn = this.config.countInMeasures > 0;
    this.isPlaying = true;
    this.countInRemaining = this.config.countInMeasures;
    this.currentMeasure = 1;
    this.currentBeat = 0;
    this.currentSub = 0;
    this.totalMeasuresScheduled = 0;
    this.eventQueue = [];
    this.nextNoteTime = ctx.currentTime + 0.03;

    this.lastVisualSnapshot = {
      isPlaying: true,
      isCountIn: hasCountIn,
      currentMeasure: 1,
      currentBeat: 0,
      currentSubdivision: 0,
      isAccent: false,
      interruptedByBrowser: false,
    };
    this.callbacks.onStateChange?.(this.lastVisualSnapshot);

    this.scheduleLoop();
    this.timerId = window.setInterval(() => {
      this.scheduleLoop();
    }, LOOKAHEAD_INTERVAL_MS);
  }

  stop(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.completionTimerId !== null) {
      window.clearTimeout(this.completionTimerId);
      this.completionTimerId = null;
    }

    this.isPlaying = false;
    this.eventQueue = [];
    this.synthesizer.cancelAll();
    this.detachLifecycleListeners();

    if (this.ctx) {
      audioContextManager.releaseContext(CONSUMER_ID);
      this.ctx = null;
    }

    this.lastVisualSnapshot = this.buildIdleSnapshot();
    this.callbacks.onStateChange?.(this.lastVisualSnapshot);
  }

  updateConfig(nextConfig: MetronomeConfig): void {
    const prevSig = this.config.timeSignatureId;
    this.config = nextConfig;

    if (this.ctx && this.isPlaying) {
      this.synthesizer.setVolume(this.ctx, nextConfig.volume);
      const sig = getTimeSignature(nextConfig.timeSignatureId);
      if (prevSig !== nextConfig.timeSignatureId && this.currentBeat >= sig.numerator) {
        this.currentBeat = 0;
        this.currentSub = 0;
      }
    }
  }

  /**
   * Called from requestAnimationFrame to synchronize UI beat indicators with AudioContext.currentTime.
   */
  pollVisualState(): MetronomePlaybackSnapshot {
    if (!this.isPlaying || !this.ctx) {
      return this.lastVisualSnapshot;
    }

    const now = this.ctx.currentTime;
    let latestEvent: ScheduledBeatEvent | null = null;

    while (this.eventQueue.length > 0 && this.eventQueue[0]!.audioTime <= now + 0.008) {
      latestEvent = this.eventQueue.shift() ?? null;
    }

    if (latestEvent) {
      this.lastVisualSnapshot = {
        isPlaying: true,
        isCountIn: latestEvent.isCountIn,
        currentMeasure: latestEvent.measureNumber,
        currentBeat: latestEvent.beatIndex,
        currentSubdivision: latestEvent.subIndex,
        isAccent: latestEvent.isAccent,
        interruptedByBrowser: this.interruptedByBrowser,
      };
    }

    return this.lastVisualSnapshot;
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  dispose(): void {
    this.stop();
    this.synthesizer.dispose();
  }

  private scheduleLoop(): void {
    if (!this.isPlaying || !this.ctx) return;

    if (this.ctx.state === 'suspended') {
      this.interruptedByBrowser = true;
      return;
    }

    const now = this.ctx.currentTime;
    // Recover cleanly if main thread was paused/backgrounded
    if (this.nextNoteTime < now - 0.1) {
      this.nextNoteTime = now + 0.02;
    }

    while (this.nextNoteTime < now + SCHEDULE_AHEAD_SEC) {
      const hasMore = this.scheduleCurrentStep();
      if (!hasMore) {
        this.finishAfterLastNote();
        break;
      }
    }
  }

  private scheduleCurrentStep(): boolean {
    if (!this.ctx) return false;

    const sig = getTimeSignature(this.config.timeSignatureId);
    const accents = normalizeAccents(this.config.accents, sig);
    const subFactor = getSubdivisionFactor(this.config.subdivision);

    const isCountIn = this.countInRemaining > 0;
    const isSubdivision = this.currentSub > 0;
    const isBeatAccent = !isSubdivision && Boolean(accents[this.currentBeat]);

    const role: ClickRole = isSubdivision
      ? 'subdivision'
      : isBeatAccent
        ? 'accent'
        : 'normal';

    this.synthesizer.scheduleClick(
      this.ctx,
      this.nextNoteTime,
      this.config.soundType,
      role,
      this.config.volume,
    );

    const measureNumber = isCountIn
      ? this.config.countInMeasures - this.countInRemaining + 1
      : this.currentMeasure;

    this.eventQueue.push({
      audioTime: this.nextNoteTime,
      measureNumber,
      beatIndex: this.currentBeat,
      subIndex: this.currentSub,
      isAccent: isBeatAccent,
      isSubdivision,
      isCountIn,
    });

    const stepDuration = getStepDurationSeconds(
      this.config.bpm,
      sig,
      this.config.compoundGrouping,
    );
    const subStepDuration = stepDuration / subFactor;
    this.nextNoteTime += subStepDuration;

    // Advance musical position
    this.currentSub += 1;
    if (this.currentSub >= subFactor) {
      this.currentSub = 0;
      this.currentBeat += 1;

      if (this.currentBeat >= sig.numerator) {
        this.currentBeat = 0;
        if (isCountIn) {
          this.countInRemaining -= 1;
        } else {
          this.totalMeasuresScheduled += 1;
          if (
            this.config.fixedMeasures !== null &&
            this.totalMeasuresScheduled >= this.config.fixedMeasures
          ) {
            return false;
          }
          this.currentMeasure += 1;
        }
      }
    }

    return true;
  }

  private finishAfterLastNote(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }

    const delayMs = this.ctx
      ? Math.max(40, (this.nextNoteTime - this.ctx.currentTime) * 1000)
      : 50;

    this.completionTimerId = window.setTimeout(() => {
      this.stop();
      this.callbacks.onComplete?.();
    }, delayMs);
  }

  private attachLifecycleListeners(ctx: AudioContext): void {
    this.detachLifecycleListeners();

    this.contextStateListener = () => {
      if (this.isPlaying && ctx.state === 'suspended') {
        this.interruptedByBrowser = true;
        this.lastVisualSnapshot = {
          ...this.lastVisualSnapshot,
          interruptedByBrowser: true,
        };
        this.callbacks.onStateChange?.(this.lastVisualSnapshot);
      } else if (this.isPlaying && ctx.state === 'running') {
        this.interruptedByBrowser = false;
      }
    };
    ctx.addEventListener('statechange', this.contextStateListener);

    this.visibilityListener = () => {
      if (document.visibilityState === 'visible' && this.isPlaying && ctx.state === 'suspended') {
        void ctx.resume().then(() => {
          this.interruptedByBrowser = false;
        });
      }
    };
    document.addEventListener('visibilitychange', this.visibilityListener);
  }

  private detachLifecycleListeners(): void {
    if (this.ctx && this.contextStateListener) {
      this.ctx.removeEventListener('statechange', this.contextStateListener);
      this.contextStateListener = null;
    }
    if (this.visibilityListener) {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
  }
}
