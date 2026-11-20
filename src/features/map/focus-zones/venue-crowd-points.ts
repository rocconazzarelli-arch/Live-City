import type { ScoredPoint } from './crowd-grid';

/**
 * Turns venues with a crowd score (e.g. BestTime busyness) into points for the
 * focus-zone field. Venues are sparse and sit wherever the venue is, so each
 * one is spread as a small gaussian and nearby venues add up (see
 * gridFromScoredPoints, kind 'venue'): a street with several busy bars becomes
 * one island, a lone busy bar a small spot.
 */
export type VenueCrowdInput = {
  latitude: number;
  longitude: number;
  /** 0–100 busyness; null when the venue has no usable value. */
  crowdScore: number | null;
  /**
   * Relative size of the venue, 0–1 (e.g. from its yearly review rate).
   * Bigger venues spread their crowd further. Unknown = medium.
   */
  sizeWeight?: number | null;
};

/** Spread of a small venue's crowd, in meters. */
export const VENUE_RADIUS_MIN_METERS = 30;
/** Spread of a large venue's crowd, in meters. */
export const VENUE_RADIUS_MAX_METERS = 80;
const DEFAULT_SIZE_WEIGHT = 0.5;

export function venueCrowdPoints(venues: readonly VenueCrowdInput[]): ScoredPoint[] {
  const points: ScoredPoint[] = [];
  for (const venue of venues) {
    const score = venue.crowdScore;
    if (score === null || !Number.isFinite(score) || score <= 0) continue;
    if (!Number.isFinite(venue.latitude) || !Number.isFinite(venue.longitude)) continue;
    const size = typeof venue.sizeWeight === 'number' && Number.isFinite(venue.sizeWeight)
      ? Math.min(Math.max(venue.sizeWeight, 0), 1)
      : DEFAULT_SIZE_WEIGHT;
    points.push({
      latitude: venue.latitude,
      longitude: venue.longitude,
      score: Math.min(score, 100),
      radius: VENUE_RADIUS_MIN_METERS + size * (VENUE_RADIUS_MAX_METERS - VENUE_RADIUS_MIN_METERS),
      kind: 'venue',
    });
  }
  return points;
}
