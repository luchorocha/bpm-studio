class OnsetDetectorProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.hopSamples = Math.max(256, Math.round(sampleRate * 0.0116)); // ~86 Hz hop
    this.sampleCount = 0;
    this.energyAcc = 0;
    this.lowEnergyAcc = 0;
    this.midEnergyAcc = 0;
    this.highEnergyAcc = 0;
    this.prevBandLevels = [0, 0, 0];
    this.lowState = 0;
    this.midState = 0;
    this.lowAlpha = Math.min(0.95, (2 * Math.PI * 180) / (sampleRate + 2 * Math.PI * 180));
    this.midAlpha = Math.min(0.95, (2 * Math.PI * 1050) / (sampleRate + 2 * Math.PI * 1050));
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
      // Three broad bands retain kick, body, and attack transients without an FFT.
      this.lowState += this.lowAlpha * (mono - this.lowState);
      this.midState += this.midAlpha * (mono - this.midState);
      const low = this.lowState;
      const mid = this.midState - low;
      const high = mono - this.midState;
      this.lowEnergyAcc += low * low;
      this.midEnergyAcc += mid * mid;
      this.highEnergyAcc += high * high;
      this.sampleCount += 1;

      if (this.sampleCount >= this.hopSamples) {
        const rms = Math.sqrt(this.energyAcc / this.sampleCount);
        const bandRms = [
          Math.sqrt(this.lowEnergyAcc / this.sampleCount),
          Math.sqrt(this.midEnergyAcc / this.sampleCount),
          Math.sqrt(this.highEnergyAcc / this.sampleCount),
        ];
        const weights = [0.46, 0.34, 0.2];
        let flux = 0;
        for (let band = 0; band < bandRms.length; band++) {
          // Log compression keeps loud music from masking softer, regular attacks.
          const level = Math.log1p(bandRms[band] * 32);
          flux += weights[band] * Math.max(0, level - this.prevBandLevels[band]);
          this.prevBandLevels[band] = level;
        }

        this.port.postMessage({
          type: 'frame',
          rms,
          flux,
          timeSec: currentTime,
        });

        this.sampleCount = 0;
        this.energyAcc = 0;
        this.lowEnergyAcc = 0;
        this.midEnergyAcc = 0;
        this.highEnergyAcc = 0;
      }
    }

    return true;
  }
}

registerProcessor('onset-detector-processor', OnsetDetectorProcessor);
