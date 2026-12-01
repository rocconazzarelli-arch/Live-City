import { distanceMeters, type ScoredPoint } from './crowd-grid';
import type { FocusDetail } from './focus-zones';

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

/**
 * Venues closer than this are one spot: a corner with three bars is counted
 * once (with the busiest of them), not three times. Venue values are relative
 * to each venue's own peak, so adding them up within the same spot would
 * reward where many venues are mapped rather than where people are.
 */
export const VENUE_MERGE_DISTANCE_METERS = 40;

/** Merges venue points chained within VENUE_MERGE_DISTANCE_METERS of each other. */
export function mergeCloseVenuePoints(
  points: readonly ScoredPoint[],
  mergeDistanceMeters = VENUE_MERGE_DISTANCE_METERS,
): ScoredPoint[] {
  const merged: ScoredPoint[] = [];
  const used = new Set<number>();
  points.forEach((point, start) => {
    if (used.has(start)) return;
    used.add(start);
    const group = [point];
    for (let cursor = 0; cursor < group.length; cursor += 1) {
      points.forEach((other, index) => {
        if (used.has(index)) return;
        const member = group[cursor];
        if (distanceMeters(member.latitude, member.longitude, other.latitude, other.longitude) <= mergeDistanceMeters) {
          used.add(index);
          group.push(other);
        }
      });
    }
    merged.push({
      latitude: group.reduce((sum, member) => sum + member.latitude, 0) / group.length,
      longitude: group.reduce((sum, member) => sum + member.longitude, 0) / group.length,
      score: Math.max(...group.map((member) => member.score)),
      radius: Math.max(...group.map((member) => member.radius)),
      kind: 'venue',
    });
  });
  return merged;
}

/**
 * Venue spots are narrow (~55 m): the default smoothing, tuned for wide
 * density fields, flattens a lone busy bar below the zone threshold. Venue
 * fields are smoothed half as much.
 */
export const VENUE_FIELD_SMOOTHING_FACTOR = 0.5;

export function venueFocusDetail(detail: FocusDetail): FocusDetail {
  return { ...detail, fieldSmoothingMeters: detail.fieldSmoothingMeters * VENUE_FIELD_SMOOTHING_FACTOR };
}

/**
 * A venue reading stops feeding the map this long after it was computed:
 * readings come once an hour, so an older value means the venue was not read
 * again (typically it closed) and should not keep a zone alive.
 */
export const VENUE_VALUE_MAX_AGE_MINUTES = 75;

export type VenueValueState = {
  crowdDataState: 'fresh' | 'stale' | 'fallback' | 'unavailable';
  crowdIsFallback: boolean;
  crowdUpdatedAt: string | null;
};

/** Only observed values (no forecasts or fallbacks), and only recent ones. */
export function isVenueValueCurrent(venue: VenueValueState, nowMs: number): boolean {
  if (venue.crowdIsFallback) return false;
  if (venue.crowdDataState !== 'fresh' && venue.crowdDataState !== 'stale') return false;
  if (!venue.crowdUpdatedAt) return false;
  const updatedAt = Date.parse(venue.crowdUpdatedAt);
  return Number.isFinite(updatedAt) && nowMs - updatedAt <= VENUE_VALUE_MAX_AGE_MINUTES * 60 * 1000;
}
