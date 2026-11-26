export interface DipPoint {
  dipMm: number;
  volumeLiters: number;
}

/**
 * Calculates volume in litres from DIP in millimetres using piecewise linear interpolation
 * over the tank's non-linear calibration chart.
 */
export function calculateVolumeFromDip(
  dipMm: number,
  capacityLiters: number,
  calibrationChart?: DipPoint[] | null
): number {
  if (dipMm <= 0) return 0;

  // If no calibration chart or fewer than 2 points, use linear fallback with estimated 2000mm full height
  if (!calibrationChart || calibrationChart.length < 2) {
    const estimatedFullDipMm = 2000;
    const ratio = Math.min(dipMm / estimatedFullDipMm, 1.0);
    return Math.round(ratio * capacityLiters * 1000) / 1000;
  }

  // Sort points ascending by dipMm
  const sorted = [...calibrationChart].sort((a, b) => a.dipMm - b.dipMm);

  // Below or equal to minimum calibrated point
  if (dipMm <= sorted[0].dipMm) {
    if (sorted[0].dipMm === 0) return sorted[0].volumeLiters;
    const ratio = dipMm / sorted[0].dipMm;
    return Math.round(ratio * sorted[0].volumeLiters * 1000) / 1000;
  }

  // Above or equal to highest calibrated point
  if (dipMm >= sorted[sorted.length - 1].dipMm) {
    return Math.min(sorted[sorted.length - 1].volumeLiters, capacityLiters);
  }

  // Piecewise linear interpolation between points
  for (let i = 0; i < sorted.length - 1; i++) {
    const p1 = sorted[i];
    const p2 = sorted[i + 1];

    if (dipMm >= p1.dipMm && dipMm <= p2.dipMm) {
      const deltaMm = p2.dipMm - p1.dipMm;
      if (deltaMm === 0) return p1.volumeLiters;

      const fraction = (dipMm - p1.dipMm) / deltaMm;
      const interpolated = p1.volumeLiters + fraction * (p2.volumeLiters - p1.volumeLiters);
      return Math.round(Math.min(interpolated, capacityLiters) * 1000) / 1000;
    }
  }

  return Math.min(capacityLiters, sorted[sorted.length - 1].volumeLiters);
}
