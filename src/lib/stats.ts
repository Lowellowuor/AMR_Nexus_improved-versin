export interface WilsonIntervalResult {
  rate: number; // percentage 0..100
  low: number; // percentage 0..100
  high: number; // percentage 0..100
  n: number;
}

/**
 * Computes a 95% Wilson score confidence interval for a binomial proportion.
 */
export function wilsonInterval(positives: number, total: number, z = 1.959964): WilsonIntervalResult {
  if (!Number.isFinite(total) || total <= 0) {
    return { rate: 0, low: 0, high: 0, n: 0 };
  }

  const clampedPositives = Math.max(0, Math.min(positives, total));
  const p = clampedPositives / total;
  const z2 = z * z;
  const denominator = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denominator;
  const halfWidth =
    (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denominator;

  return {
    rate: p * 100,
    low: Math.max(0, (center - halfWidth) * 100),
    high: Math.min(100, (center + halfWidth) * 100),
    n: total,
  };
}

export function formatPercent(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return 'N/A';
  return `${value.toFixed(decimals)}%`;
}
