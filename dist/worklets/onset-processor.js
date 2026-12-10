class OnsetDetectorProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.hopSamples = Math.max(256, Math.round(sampleRate * 0.0116)); // ~86 Hz hop
    this.sampleCount = 0;
    this.energyAcc = 0;
    this.lowEnergyAcc = 0;
    this.prevRms = 0;
    this.prevLowRms = 0;
    this.lpState = 0;
    this.lpAlpha = Math.min(0.95, (2 * Math.PI * 220) / (sampleRate + 2 * Math.PI * 220));
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    const numChannels = input.length;
    const ch0 = input[0];
    if (!ch0) return true;

    const len = ch0.length;
    for (let i = 0; i < len; i++) {
      let mono = ch0[i];
      if (numChannels > 1) {
        for (let c = 1; c < numChannels; c++) {
          mono += input[c][i] || 0;
        }
        mono /= numChannels;
      }

      this.energyAcc += mono * mono;
      // 1-pole low-pass (~220 Hz) isolates kick/bass pulse energy against vocal/room chatter
      this.lpState += this.lpAlpha * (mono - this.lpState);
      this.lowEnergyAcc += this.lpState * this.lpState;
      this.sampleCount += 1;

      if (this.sampleCount >= this.hopSamples) {
        const rms = Math.sqrt(this.energyAcc / this.sampleCount);
        const lowRms = Math.sqrt(this.lowEnergyAcc / this.sampleCount);

        const fullFlux = Math.max(0, rms - this.prevRms);
        const lowFlux = Math.max(0, lowRms - this.prevLowRms);
        // Weight low-end rhythmic transients strongly while retaining full-band attacks
        const flux = 0.65 * lowFlux + 0.35 * fullFlux;

        this.prevRms = rms;
        this.prevLowRms = lowRms;

        this.port.postMessage({
          type: 'frame',
          rms,
          flux,
          timeSec: currentTime,
        });

        this.sampleCount = 0;
        this.energyAcc = 0;
        this.lowEnergyAcc = 0;
      }
    }

    return true;
  }
}

registerProcessor('onset-detector-processor', OnsetDetectorProcessor);
