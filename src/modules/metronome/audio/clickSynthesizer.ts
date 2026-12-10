import type { MetronomeSoundType } from '../types/metronome';

export type ClickRole = 'accent' | 'normal' | 'subdivision';

export interface ScheduledNodeHandle {
  stop: (when?: number) => void;
  disconnect: () => void;
}

/**
 * Generates local Web Audio click sounds with zero remote assets and tracks
 * scheduled nodes so active voices can be cancelled immediately on stop.
 */
export class ClickSynthesizer {
  private masterGain: GainNode | null = null;
  private activeNodes = new Set<AudioScheduledSourceNode>();
  private noiseBuffer: AudioBuffer | null = null;

  private ensureMasterGain(ctx: AudioContext, volume: number): GainNode {
    if (!this.masterGain || this.masterGain.context !== ctx) {
      this.masterGain = ctx.createGain();
      this.masterGain.connect(ctx.destination);
    }
    this.masterGain.gain.setValueAtTime(
      Math.max(0, Math.min(1, volume)),
      ctx.currentTime,
    );
    return this.masterGain;
  }

  setVolume(ctx: AudioContext, volume: number): void {
    const gain = this.ensureMasterGain(ctx, volume);
    gain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), ctx.currentTime, 0.015);
  }

  scheduleClick(
    ctx: AudioContext,
    when: number,
    soundType: MetronomeSoundType,
    role: ClickRole,
    volume: number,
  ): void {
    const master = this.ensureMasterGain(ctx, volume);
    const level = role === 'accent' ? 1.0 : role === 'normal' ? 0.68 : 0.36;

    switch (soundType) {
      case 'high-click':
        this.triggerTone(ctx, master, when, 'sine', role === 'accent' ? 1760 : role === 'normal' ? 1240 : 920, 0.032, level);
        break;
      case 'low-click':
        this.triggerTone(ctx, master, when, 'triangle', role === 'accent' ? 920 : role === 'normal' ? 660 : 480, 0.04, level);
        break;
      case 'woodblock':
        this.triggerWoodblock(ctx, master, when, role, level);
        break;
      case 'electronic':
        this.triggerTone(ctx, master, when, 'square', role === 'accent' ? 1568 : role === 'normal' ? 988 : 740, 0.028, level * 0.55);
        break;
      case 'soft-perc':
        this.triggerSoftPerc(ctx, master, when, role, level);
        break;
    }
  }

  private triggerTone(
    ctx: AudioContext,
    dest: AudioNode,
    when: number,
    type: OscillatorType,
    freq: number,
    duration: number,
    level: number,
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    osc.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.65), when + duration);

    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(level, when + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    osc.connect(env);
    env.connect(dest);

    this.trackSource(osc, env);
    osc.start(when);
    osc.stop(when + duration + 0.005);
  }

  private triggerWoodblock(
    ctx: AudioContext,
    dest: AudioNode,
    when: number,
    role: ClickRole,
    level: number,
  ): void {
    const baseFreq = role === 'accent' ? 1050 : role === 'normal' ? 820 : 640;
    const duration = 0.055;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const env = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(baseFreq, when);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(baseFreq * 1.48, when);

    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(level * 0.85, when + 0.0015);
    env.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    osc1.connect(env);
    osc2.connect(env);
    env.connect(dest);

    this.trackSource(osc1, env);
    this.trackSource(osc2);

    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + duration + 0.005);
    osc2.stop(when + duration + 0.005);
  }

  private triggerSoftPerc(
    ctx: AudioContext,
    dest: AudioNode,
    when: number,
    role: ClickRole,
    level: number,
  ): void {
    const freq = role === 'accent' ? 520 : role === 'normal' ? 380 : 290;
    this.triggerTone(ctx, dest, when, 'sine', freq, 0.045, level * 0.8);

    if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      if (!this.noiseBuffer || this.noiseBuffer.sampleRate !== ctx.sampleRate) {
        const len = Math.max(64, Math.floor(ctx.sampleRate * 0.03));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.3));
        }
        this.noiseBuffer = buf;
      }

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(role === 'accent' ? 2400 : 1600, when);
      filter.Q.setValueAtTime(2.0, when);

      const env = ctx.createGain();
      env.gain.setValueAtTime(level * 0.32, when);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 0.025);

      src.connect(filter);
      filter.connect(env);
      env.connect(dest);

      this.trackSource(src, env);
      src.start(when);
      src.stop(when + 0.028);
    }
  }

  private trackSource(source: AudioScheduledSourceNode, extraNode?: AudioNode): void {
    this.activeNodes.add(source);
    source.onended = () => {
      this.activeNodes.delete(source);
      try {
        source.disconnect();
        extraNode?.disconnect();
      } catch {
        // Ignore already-disconnected nodes.
      }
    };
  }

  cancelAll(): void {
    for (const node of this.activeNodes) {
      try {
        node.stop();
      } catch {
        // Ignore if already stopped.
      }
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
    this.activeNodes.clear();
  }

  dispose(): void {
    this.cancelAll();
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
      this.masterGain = null;
    }
  }
}
