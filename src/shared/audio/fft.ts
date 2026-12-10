/**
 * In-place radix-2 Cooley-Tukey FFT for real-valued windowed audio frames.
 * Length `n` must be a power of 2.
 */
export function computeMagnitudeSpectrum(
  frame: Float32Array,
  realOut: Float32Array,
  imagOut: Float32Array,
  magOut: Float32Array,
): void {
  const n = frame.length;
  for (let i = 0; i < n; i++) {
    realOut[i] = frame[i]!;
    imagOut[i] = 0;
  }

  // Bit-reversal permutation
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;

    if (i < j) {
      const tr = realOut[i]!;
      realOut[i] = realOut[j]!;
      realOut[j] = tr;
    }
  }

  // Butterfly stages
  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angleStep = (-2 * Math.PI) / len;
    const wStepR = Math.cos(angleStep);
    const wStepI = Math.sin(angleStep);

    for (let start = 0; start < n; start += len) {
      let wR = 1;
      let wI = 0;
      for (let k = 0; k < halfLen; k++) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + halfLen;

        const oddR = realOut[oddIdx]!;
        const oddI = imagOut[oddIdx]!;

        const tR = wR * oddR - wI * oddI;
        const tI = wR * oddI + wI * oddR;

        realOut[oddIdx] = realOut[evenIdx]! - tR;
        imagOut[oddIdx] = imagOut[evenIdx]! - tI;
        realOut[evenIdx] = realOut[evenIdx]! + tR;
        imagOut[evenIdx] = imagOut[evenIdx]! + tI;

        const nextWR = wR * wStepR - wI * wStepI;
        wI = wR * wStepI + wI * wStepR;
        wR = nextWR;
      }
    }
  }

  const bins = (n >> 1) + 1;
  for (let i = 0; i < bins; i++) {
    const r = realOut[i]!;
    const im = imagOut[i]!;
    magOut[i] = Math.hypot(r, im);
  }
}

export function createHannWindow(size: number): Float32Array {
  const win = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return win;
}
