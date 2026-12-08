export type SpotSummary = {
  rating: number;
  cei: number | null;
  responses: number;
  enrolled: number;
  evaluation?: string;
};

export const SPOT_RATING_MAX = 5;
export const SPOT_CEI_MAX = 7;

export type SpotAggregate = {
  rating: number;
  cei: number | null;
  responses: number;
  sections: number;
};

// UNT's SPOT report publishes only per-section medians, so this is a response-weighted average of medians.
export function aggregateSpot(items: Array<{ spot?: SpotSummary | null }>): SpotAggregate | null {
  let responses = 0;
  let ratingTotal = 0;
  let ceiResponses = 0;
  let ceiTotal = 0;
  let sections = 0;
  const counted = new Set<string>();

  for (const { spot } of items) {
    if (!spot || !(spot.responses > 0) || !Number.isFinite(spot.rating)) continue;
    if (spot.evaluation) {
      if (counted.has(spot.evaluation)) continue;
      counted.add(spot.evaluation);
    }
    sections++;
    responses += spot.responses;
    ratingTotal += spot.rating * spot.responses;
    if (spot.cei !== null && Number.isFinite(spot.cei)) {
      ceiResponses += spot.responses;
      ceiTotal += spot.cei * spot.responses;
    }
  }

  if (responses === 0) return null;
  return {
    rating: Math.round((ratingTotal / responses) * 10) / 10,
    cei: ceiResponses > 0 ? Math.round((ceiTotal / ceiResponses) * 10) / 10 : null,
    responses,
    sections,
  };
}

export function spotDescription(spot: { rating: number; cei: number | null; responses: number }) {
  const parts = [
    `Student Perceptions of Teaching (SPOT) overall rating ${spot.rating.toFixed(1)} out of ${SPOT_RATING_MAX}`,
    `${spot.responses.toLocaleString()} response${spot.responses !== 1 ? "s" : ""}`,
  ];
  if (spot.cei !== null) {
    parts.push(`challenge and engagement ${spot.cei.toFixed(1)} out of ${SPOT_CEI_MAX}`);
  }
  return parts.join(", ");
}
