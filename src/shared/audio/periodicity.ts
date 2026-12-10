/**
 * Computes energy-normalized zero-mean autocorrelation over [1..maxLag].
 * Dividing by overlapping window energy prevents longer lags from decaying linearly.
 */
export function computeNormalizedAutocorrelation(
  envelope: Float32Array,
  maxLag: number,
  minOverlap = 12,
): Float32Array {
  const n = envelope.length;
  const acf = new Float32Array(maxLag + 1);
  if (n < minOverlap + 4) return acf;

  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += envelope[i]!;
  }
  const mean = sum / n;

  const zeroMean = new Float32Array(n);
  const prefixSq = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const v = envelope[i]! - mean;
    zeroMean[i] = v;
    prefixSq[i + 1] = prefixSq[i]! + v * v;
  }

  for (let lag = 1; lag <= maxLag; lag++) {
    const overlap = n - lag;
    if (overlap < minOverlap) break;

    let dot = 0;
    for (let i = 0; i < overlap; i++) {
      dot += zeroMean[i]! * zeroMean[i + lag]!;
    }
    const normA = prefixSq[overlap]!;
    const normB = prefixSq[n]! - prefixSq[lag]!;
    const denom = Math.sqrt(normA * normB);
    acf[lag] = denom > 1e-9 ? Math.max(0, dot / denom) : 0;
  }

  return acf;
}

export function sampleCurveLinear(curve: Float32Array, index: number): number {
  if (index < 1 || index >= curve.length - 1) return 0;
  const lo = Math.floor(index);
  const frac = index - lo;
  return curve[lo]! * (1 - frac) + curve[lo + 1]! * frac;
}

export function isOctaveRelatedBpm(a: number, b: number): boolean {
  const ratio = a / Math.max(1e-6, b);
  return (
    Math.abs(ratio - 1) < 0.055 ||
    Math.abs(ratio - 2) < 0.07 ||
    Math.abs(ratio - 0.5) < 0.04
  );
}
